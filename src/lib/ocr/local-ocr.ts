/**
 * Free OCR that runs entirely in the student's browser (Tesseract.js, served
 * from our own origin under /ocr). The image never leaves the device, nothing
 * is cached (cacheMethod "none") and the worker is closed right after reading.
 */
export type OcrLang = "rus" | "eng" | "kaz";

const MIN_LONG_SIDE = 2000;
const MAX_LONG_SIDE = 3200;

/** Upscales small screenshots and converts to grayscale: Tesseract reads small UI text much better. */
async function prepare(file: Blob): Promise<HTMLCanvasElement | Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long < MIN_LONG_SIDE ? Math.min(3, MIN_LONG_SIDE / long) : Math.min(1, MAX_LONG_SIDE / long);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = "grayscale(1) contrast(1.25)";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** A Tesseract worker served from our own origin; close it with terminate(). */
export async function openOcrWorker(langs: OcrLang[], logger?: (m: { status: string; progress: number }) => void) {
  const { createWorker, OEM } = await import("tesseract.js");
  return createWorker(langs, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/",
    langPath: "/ocr/lang",
    workerBlobURL: false,
    cacheMethod: "none",
    gzip: true,
    ...(logger ? { logger } : {}),
  });
}

export async function readImageText(file: Blob, langs: OcrLang[], onProgress?: (share: number) => void): Promise<string> {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const worker = await createWorker(langs, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/",
    langPath: "/ocr/lang",
    workerBlobURL: false,
    cacheMethod: "none",
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      // Loading the engine is the first ~30 %, reading the image the rest.
      if (!onProgress) return;
      if (m.status === "recognizing text") onProgress(0.3 + m.progress * 0.7);
      else if (m.status.startsWith("loading")) onProgress(Math.min(0.3, m.progress * 0.3));
    },
  });
  try {
    // One uniform block keeps a table row (subject · СОР · 17/20) on one line.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(await prepare(file));
    return data.text ?? "";
  } finally {
    await worker.terminate();
  }
}
