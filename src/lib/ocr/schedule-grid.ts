/**
 * Reads a timetable screenshot laid out as a grid (weekdays × lesson numbers, coloured
 * cards, double lessons spanning two columns) for free in the browser: one OCR pass finds
 * the weekday labels and lesson numbers, the card colours give the cells, then each card
 * is read on its own. Returns text for the week parser, or null if it is not a grid.
 * The image never leaves the device.
 */
import { at, type Axis, completeTimes, findDayAxis, findPeriodAxis, gridToText, headerTimes, isBlank, readCard, segmentRow, type Box, type GridLesson, type Rgb } from "@/lib/schedule/grid";
import { openOcrWorker } from "./local-ocr";

type Line = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number }; words: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }[] };
type Page = { blocks: { paragraphs: { lines: Line[] }[] }[] | null };

const lines = (p: Page): Line[] => (p.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((pa) => pa.lines));

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Grayscale with a 2–98 % contrast stretch: dark cards (purple, red) become readable. */
function stretch(src: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, scale: number) {
  const c = canvasOf(sw * scale, sh * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = y;
    hist[y]++;
  }
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.02) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.02) { hi = v; break; } }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / span));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function medianColor(data: ImageData, pts: [number, number][]): Rgb {
  const px = pts
    .map(([x, y]) => {
      const i = (Math.round(y) * data.width + Math.round(x)) * 4;
      return [data.data[i], data.data[i + 1], data.data[i + 2]] as Rgb;
    })
    .filter((c) => c[0] !== undefined);
  if (!px.length) return [255, 255, 255];
  const med = (k: 0 | 1 | 2) => px.map((c) => c[k]).sort((a, b) => a - b)[Math.floor(px.length / 2)];
  return [med(0), med(1), med(2)];
}

const grid = (x0: number, x1: number, y0: number, y1: number, nx: number, ny: number): [number, number][] =>
  Array.from({ length: nx * ny }, (_, k) => [x0 + ((x1 - x0) * (k % nx)) / Math.max(1, nx - 1), y0 + ((y1 - y0) * Math.floor(k / nx)) / Math.max(1, ny - 1)]);

/** Fallback: evenly spaced vertical grid lines in the header band give the lesson columns. */
function columnsFromLines(px: ImageData, top: number, band: number, days: Axis, W: number): Axis | null {
  const y0 = Math.round(top + band * 0.15), y1 = Math.round(top + band * 0.85);
  const dark: number[] = [];
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = y0; y < y1; y++) {
      const i = (y * px.width + x) * 4;
      if (px.data[i] + px.data[i + 1] + px.data[i + 2] < 3 * 190) n++;
    }
    dark.push(n / Math.max(1, y1 - y0));
  }
  const xs: number[] = [];
  for (let x = 1; x < W - 1; x++) if (dark[x] > 0.8 && dark[x] >= dark[x - 1] && dark[x] >= dark[x + 1] && (!xs.length || x - xs.at(-1)! > 8)) xs.push(x);
  // The first column holds the weekday labels; lesson columns follow it.
  const labelRight = xs.find((x) => x > at(days, days.first) * 0 + 1 && x > W * 0.03) ?? 0;
  const bounds = xs.filter((x) => x >= labelRight);
  if (bounds.length < 3) return null;
  const gaps = bounds.slice(1).map((x, i) => x - bounds[i]).sort((a, b) => a - b);
  const step = gaps[Math.floor(gaps.length / 2)];
  const count = Math.round((bounds.at(-1)! - bounds[0]) / step);
  if (count < 2 || count > 12) return null;
  return { start: bounds[0] - step / 2, step, first: 1, last: count };
}

export async function readScheduleGrid(file: Blob, onProgress?: (share: number) => void): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long < 2000 ? Math.min(3, 2000 / long) : Math.min(1, 3200 / long);
  const color = canvasOf(bitmap.width * scale, bitmap.height * scale);
  const cctx = color.getContext("2d", { willReadFrequently: true })!;
  cctx.imageSmoothingQuality = "high";
  cctx.drawImage(bitmap, 0, 0, color.width, color.height);
  bitmap.close();
  const W = color.width, H = color.height;
  const pixels = cctx.getImageData(0, 0, W, H);

  const { PSM } = await import("tesseract.js");
  const worker = await openOcrWorker(["rus", "eng", "kaz"]);
  const latin = await openOcrWorker(["eng"]);
  const cyrillic = await openOcrWorker(["rus", "kaz"]);
  try {
    onProgress?.(0.1);
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const first = (await worker.recognize(stretch(color, 0, 0, W, H, 1), {}, { blocks: true })).data as unknown as Page;
    const words: Box[] = lines(first).flatMap((l) => l.words.map((w) => ({ text: w.text, ...w.bbox })));
    const days = findDayAxis(words, W);
    let periods = days && findPeriodAxis(words, days);
    if (days && !periods) {
      // The header numbers are small: read the header band on its own, enlarged.
      const top = Math.max(0, at(days, days.first) - days.step * 1.3);
      const band = Math.max(1, at(days, days.first) - days.step / 2 - top);
      const sc = Math.max(1, Math.min(4, 220 / band));
      const head = (await worker.recognize(stretch(color, 0, top, W, band, sc), {}, { blocks: true })).data as unknown as Page;
      const hw: Box[] = lines(head).flatMap((l) => l.words.map((w) => ({ text: w.text, x0: w.bbox.x0 / sc, x1: w.bbox.x1 / sc, y0: w.bbox.y0 / sc + top, y1: w.bbox.y1 / sc + top })));
      periods = findPeriodAxis(hw, days) ?? columnsFromLines(pixels, top, band, days, W);
    }
    if (!days || !periods) return null;
    const rh = days.step, cw = periods.step;
    const dayList = Array.from({ length: days.last - days.first + 1 }, (_, k) => days.first + k).filter((d) => at(days, d) - rh / 2 < H && d <= 6);
    const cols = Array.from({ length: periods.last }, (_, k) => k + 1).filter((n) => at(periods, n) - cw / 2 < W);

    // Card colours per cell and border lines between neighbours.
    type Card = { day: number; from: number; to: number };
    const colorOf = (d: number, n: number) => {
      const x = at(periods, n), y = at(days, d);
      return medianColor(pixels, grid(x - cw * 0.4, x + cw * 0.4, y - rh * 0.4, y + rh * 0.4, 9, 7));
    };
    const cards: Card[] = [];
    let colored = 0;
    for (const d of dayList) {
      const colors = cols.map((n) => colorOf(d, n));
      colored += colors.filter((c) => !isBlank(c)).length;
      const borders = cols.slice(0, -1).map((n, i) => {
        const bx = at(periods, n) + cw / 2, y = at(days, d);
        for (let dx = -3; dx <= 3; dx++) {
          const strip = medianColor(pixels, grid(bx + dx, bx + dx, y - rh * 0.35, y + rh * 0.35, 1, 15));
          const far = (c: Rgb) => Math.hypot(strip[0] - c[0], strip[1] - c[1], strip[2] - c[2]) > 30;
          if (far(colors[i]) && far(colors[i + 1])) return true;
        }
        return false;
      });
      for (const s of segmentRow(colors, borders)) cards.push({ day: d, from: cols[s.from], to: cols[s.to] });
    }
    // A black-and-white grid: read every cell on its own.
    if (colored < 3) {
      cards.length = 0;
      for (const d of dayList) for (const n of cols) cards.push({ day: d, from: n, to: n });
    }

    // Lesson times: the small line right above the first row, read digits-only and enlarged.
    await Promise.all([latin, cyrillic].map((w) => w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })));
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: "0123456789:.-– " });
    const rowTop = at(days, days.first) - rh / 2;
    const times = new Map<number, [string, string] | null>();
    for (const n of cols) {
      const x0 = Math.max(0, at(periods, n) - cw / 2 + 2), y0 = Math.max(0, rowTop - rh * 0.2);
      const h = Math.max(1, rowTop - y0 - 2);
      const sc = Math.max(1, Math.min(6, 120 / h));
      const { data } = await worker.recognize(stretch(color, x0, y0, Math.min(cw - 4, W - x0), h, sc));
      times.set(n, headerTimes(data.text ?? ""));
    }

    const filled = completeTimes(times, cols);
    const lessons: GridLesson[] = [];
    let done = 0;
    for (const c of cards) {
      const x0 = Math.max(0, at(periods, c.from) - cw / 2 + 3), x1 = Math.min(W, at(periods, c.to) + cw / 2 - 3);
      const y0 = Math.max(0, at(days, c.day) - rh / 2 + 3), y1 = Math.min(H, at(days, c.day) + rh / 2 - 3);
      const ch = y1 - y0;
      const sc = Math.max(1, Math.min(4, 260 / ch));
      // Timetables are in English or in Russian/Kazakh; mixed models swap look-alike letters
      // ("Geo" → "Сео"), so each card is read by both and the more confident reading wins.
      const crop = stretch(color, x0, y0, x1 - x0, ch, sc);
      const [a, b] = await Promise.all([latin.recognize(crop, {}, { blocks: true }), cyrillic.recognize(crop, {}, { blocks: true })]);
      const page = (a.data.confidence >= b.data.confidence ? a.data : b.data) as unknown as Page;
      const card = readCard(lines(page).map((l) => ({ text: l.text, y: (l.bbox.y0 + l.bbox.y1) / 2 / (ch * sc) })));
      if (card.subject.replace(/[^\p{L}]/gu, "").length >= 2) {
        for (let p = c.from; p <= c.to; p++) lessons.push({ weekday: c.day, period: p, subject: card.subject, room: card.room, times: filled.get(p) ?? null });
      }
      onProgress?.(0.2 + (0.8 * ++done) / cards.length);
    }
    return lessons.length ? gridToText(lessons) : null;
  } finally {
    await Promise.all([worker.terminate(), latin.terminate(), cyrillic.terminate()]);
  }
}
