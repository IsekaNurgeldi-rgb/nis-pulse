// Copies the free in-browser OCR engine (Tesseract.js) into public/ocr so it is
// served from our own origin: no CDN, nothing leaves the student's device.
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(process.cwd(), "public", "ocr");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "lang"), { recursive: true });

const files = [
  [join(pkgDir("tesseract.js"), "dist", "worker.min.js"), join(out, "worker.min.js")],
  // LSTM-only builds; the worker picks the fastest one this browser supports.
  ...["tesseract-core-lstm", "tesseract-core-simd-lstm", "tesseract-core-relaxedsimd-lstm"].map((n) => [join(pkgDir("tesseract.js-core"), `${n}.wasm.js`), join(out, `${n}.wasm.js`)]),
  ...["rus", "eng", "kaz"].map((l) => [join(pkgDir(`@tesseract.js-data/${l}`), "4.0.0_best_int", `${l}.traineddata.gz`), join(out, "lang", `${l}.traineddata.gz`)]),
];
for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`OCR asset missing: ${from}`);
  copyFileSync(from, to);
}
console.log(`[ocr] ${files.length} files → public/ocr`);
