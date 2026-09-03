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
    await assertPngOrJpeg(imagePath);
    this.busy = true;
    try {
      const worker = await this.getWorker();
      this.onProgress({ status: "recognizing", progress: 0 });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: "1"
      });
      const result = await worker.recognize(imagePath, { rotateAuto: true }, { text: true, blocks: true });
      const words = flattenWords(result.data.blocks);
      const parsed = parseScheduleFromOcr({ words, text: result.data.text, periods });
      this.onProgress({ status: "done", progress: 1 });
      return {
        ...parsed,
        rawText: result.data.text,
        wordCount: words.length
      };
    } finally {
      this.busy = false;
    }
  }

  async getWorker() {
    if (this.worker) return this.worker;
    const langPath = app.isPackaged
      ? path.join(process.resourcesPath, "ocr")
      : path.join(app.getAppPath(), "assets", "ocr");
    this.worker = await createWorker(["eng", "chi_sim"], OEM.LSTM_ONLY, {
      langPath,
      gzip: true,
      cacheMethod: "none",
      logger: (message) => this.onProgress({ status: message.status, progress: message.progress || 0 })
    });
    return this.worker;
  }

  async terminate() {
    if (this.worker) await this.worker.terminate();
    this.worker = null;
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
