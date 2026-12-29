const path = require("node:path");
const fs = require("node:fs/promises");
const { app } = require("electron");
const { createWorker, OEM, PSM } = require("tesseract.js");
const { parseScheduleFromOcr } = require("../shared/schedule-parser");

class OcrService {
  constructor(onProgress = () => {}) {
    this.onProgress = onProgress;
    this.worker = null;
    this.busy = false;
  }

  async recognize(imagePath, periods) {
    if (this.busy) throw new Error("正在识别另一张课表，请稍候。");
    this.busy = true;
    clearTimeout(this.idleTimer);
    try {
      await assertPngOrJpeg(imagePath);
      const worker = await this.getWorker();
      this.onProgress({ status: "recognizing", progress: 0 });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: "1"
      });
      const result = await withDeadline(
        worker.recognize(imagePath, { rotateAuto: true }, { text: true, blocks: true }),
        "图片识别超时，请裁剪课表后重试。"
      );
      const words = flattenWords(result.data.blocks);
      const parsed = parseScheduleFromOcr({ words, text: result.data.text, periods });
      this.onProgress({ status: "done", progress: 1 });
      return {
        ...parsed,
        rawText: result.data.text,
        wordCount: words.length
      };
    } catch (error) {
      await this.terminate().catch(console.error);
      throw error instanceof Error ? error : new Error(String(error));
    } finally {
      this.busy = false;
      // Release the language models once the import session is over.
      if (this.worker) {
        this.idleTimer = setTimeout(() => this.terminate().catch(console.error), 60_000);
        this.idleTimer.unref();
      }
    }
  }

  async getWorker() {
    if (this.worker) return this.worker;
    const langPath = app.isPackaged
      ? path.join(process.resourcesPath, "ocr")
      : path.join(app.getAppPath(), "assets", "ocr");
    const languages = ["eng", "chi_sim"];
    for (const lang of languages) {
      const model = await fs.stat(path.join(langPath, lang + ".traineddata.gz"));
      if (!model.isFile() || !model.size) throw new Error("缺少离线识别模型：" + lang);
    }
    const creating = createWorker(languages, OEM.LSTM_ONLY, {
      langPath,
      ...(app.isPackaged ? {
        workerPath: path.join(process.resourcesPath, "app.asar.unpacked", "node_modules",
          "tesseract.js", "src", "worker-script", "node", "index.js")
      } : {}),
      gzip: true,
      cacheMethod: "none",
      // Avoid Tesseract rethrowing a rejected job in its event handler.
      errorHandler: (error) => console.warn("OCR 识别失败", String(error)),
      logger: (message) => this.onProgress({ status: message.status, progress: message.progress || 0 })
    });
    try {
      this.worker = await withDeadline(creating, "离线识别模型初始化超时。");
    } catch (error) {
      creating.then((worker) => worker.terminate()).catch(() => {});
      throw error;
    }
    return this.worker;
  }

  async terminate() {
    clearTimeout(this.idleTimer);
    const worker = this.worker;
    this.worker = null;
    if (worker) await worker.terminate();
  }
}

async function withDeadline(job, message) {
  let timer;
  try {
    return await Promise.race([job, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), 90_000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function flattenWords(blocks) {
  const words = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (Array.isArray(node.words)) node.words.forEach((word) => words.push(word));
    for (const key of ["blocks", "paragraphs", "lines"]) {
      if (Array.isArray(node[key])) node[key].forEach(visit);
    }
  };
  visit(blocks);
  const seen = new Set();
  return words.filter((word) => {
    const box = word.bbox || {};
    const key = `${word.text}:${box.x0}:${box.y0}:${box.x1}:${box.y1}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function assertPngOrJpeg(imagePath) {
  const extension = path.extname(imagePath).toLowerCase();
  if (![".png", ".jpg", ".jpeg"].includes(extension)) throw new Error("只支持 PNG、JPG 或 JPEG 课表图片。");
  const stats = await fs.stat(imagePath);
  if (!stats.isFile() || stats.size > 30 * 1024 * 1024) throw new Error("图片不存在或超过 30 MB。 ");
}

module.exports = { OcrService, flattenWords };
