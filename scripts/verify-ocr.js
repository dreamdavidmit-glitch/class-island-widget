const path = require("node:path");
const { createWorker, OEM } = require("tesseract.js");

(async () => {
  const root = path.resolve(__dirname, "..");
  const worker = await createWorker(["eng", "chi_sim"], OEM.LSTM_ONLY, {
    langPath: path.join(root, "assets", "ocr"),
    gzip: true,
    cacheMethod: "none"
  });
  const result = await worker.recognize(path.join(root, "assets", "app-icon.png"));
  if (!result?.data || typeof result.data.text !== "string") throw new Error("OCR 没有返回文字结果对象。 ");
  await worker.terminate();
  console.log("Offline OCR engine and bundled language models loaded successfully.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
