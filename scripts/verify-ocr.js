const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const packaged = process.argv.includes("--packaged");
const resources = path.join(root, "dist", "win-unpacked", "resources");
const modules = path.join(packaged ? path.join(resources, "app.asar.unpacked") : root, "node_modules");
const { createWorker, OEM, PSM } = require(path.join(modules, "tesseract.js"));

// A failed worker startup can leave an unresolved promise and no useful output.
const timeout = setTimeout(() => {
  console.error("Offline OCR did not finish within 90 seconds.");
  process.exit(1);
}, 90_000);

(async () => {
  const worker = await createWorker(["eng", "chi_sim"], OEM.LSTM_ONLY, {
    langPath: path.join(packaged ? resources : path.join(root, "assets"), "ocr"),
    gzip: true,
    cacheMethod: "none"
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(
      path.join(__dirname, "fixtures", "ocr-sample.png"),
      { rotateAuto: true },
      { text: true, blocks: true }
    );
    const text = data.text.normalize("NFKC").replace(/\s+/g, "");
    for (const token of ["Monday", "09:15", "星期一", "数学"]) {
      assert(text.includes(token), `Missing OCR token "${token}": ${JSON.stringify(data.text)}`);
    }
    assert(data.confidence > 0 && data.blocks?.length, "Missing OCR confidence or word layout");
    console.log(`Offline OCR (${packaged ? "packaged" : "source"}): ${JSON.stringify(data.text)}, confidence ${data.confidence}`);
  } finally {
    await worker.terminate();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => clearTimeout(timeout));
