const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "assets", "ocr");
fs.mkdirSync(output, { recursive: true });

for (const language of ["chi_sim", "eng"]) {
  const packageName = `@tesseract.js-data/${language}`;
  const packageRoot = findPackageRoot(packageName);
  const files = walk(packageRoot);
  const preferred = files.find((file) => file.endsWith(`${language}.traineddata.gz`) && file.includes("best_int"))
    || files.find((file) => file.endsWith(`${language}.traineddata.gz`));
  if (!preferred) throw new Error(`没有在 ${packageName} 中找到 ${language}.traineddata.gz`);
  const target = path.join(output, `${language}.traineddata.gz`);
  fs.copyFileSync(preferred, target);
  console.log(`OCR model ready: ${path.relative(root, target)}`);
}

function findPackageRoot(packageName) {
  let current = path.dirname(require.resolve(packageName));
  while (current !== path.dirname(current)) {
    if (fs.existsSync(path.join(current, "package.json"))) return current;
    current = path.dirname(current);
  }
  throw new Error(`无法定位 ${packageName}`);
}

function walk(directory) {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...walk(fullPath));
    else result.push(fullPath);
  }
  return result;
}
