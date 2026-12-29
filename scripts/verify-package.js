const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const asar = require("@electron/asar");
const manifest = require("../package.json");
const lock = require("../package-lock.json");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, manifest.build.directories.output);
const unpacked = path.join(dist, "win-unpacked");
const resources = path.join(unpacked, "resources");
const archive = path.join(resources, "app.asar");
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const extract = (file) => asar.extractFile(archive, path.normalize(file));

function requireFile(file) {
  const stat = fs.statSync(file);
  assert(stat.isFile() && stat.size > 0, `Empty or missing file: ${file}`);
  return stat;
}

function verifyExecutable(file, app) {
  const stat = requireFile(file);
  const fd = fs.openSync(file, "r");
  const header = Buffer.alloc(4096);
  try {
    assert.equal(fs.readSync(fd, header), header.length, `Truncated PE: ${file}`);
  } finally {
    fs.closeSync(fd);
  }
  assert.equal(header.readUInt16LE(0), 0x5a4d, `Missing MZ header: ${file}`);
  const pe = header.readUInt32LE(0x3c);
  assert.equal(header.readUInt32LE(pe), 0x4550, `Missing PE header: ${file}`);
  // The NSIS launchers may themselves be 32-bit; the actual application must be x64.
  const machine = header.readUInt16LE(pe + 4);
  assert(machine === 0x8664 || (!app && machine === 0x14c), `Wrong architecture: ${file}`);
  assert(stat.size > 1024 * 1024, `Missing application payload: ${file}`);
  console.log(`${path.basename(file)}: ${stat.size} bytes, machine 0x${machine.toString(16)}`);
}

function verifyContents() {
  verifyExecutable(path.join(unpacked, `${manifest.build.productName}.exe`), true);
  for (const locale of manifest.build.electronLanguages) requireFile(path.join(unpacked, "locales", `${locale}.pak`));
  for (const file of ["LICENSE.electron.txt", "LICENSES.chromium.html"]) requireFile(path.join(unpacked, file));
  const packed = JSON.parse(extract("package.json"));
  assert.equal(packed.name, manifest.name);
  assert.equal(packed.version, manifest.version);
  assert.equal(packed.main, manifest.main);
  assert.deepEqual(packed.dependencies, manifest.dependencies);
  const files = asar.listPackage(archive).map((file) => file.replaceAll("\\", "/"));
  assert(!files.some((file) => /\.traineddata|\/@tesseract\.js-data\/|\/electron-builder\//.test(file)),
    "Development packages or duplicate training data in the application archive");

  // Compare actual packaged bytes, not just the paths declared in package.json.
  const source = path.join(root, "src");
  for (const entry of fs.readdirSync(source, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const rel = path.relative(root, file);
    assert.equal(sha256(extract(rel)), sha256(fs.readFileSync(file)), `Stale packaged file: ${rel}`);
  }
  for (const asset of ["app-icon.png", "tray-icon.png", "fonts/NotoSansSC-VF.ttf",
    ...fs.readdirSync(path.join(root, "assets", "sounds")).filter((name) => name.endsWith(".wav")).map((name) => `sounds/${name}`)]) {
    assert(extract(`assets/${asset}`).length > 0, `Empty packaged asset: ${asset}`);
  }
  for (const { from, to } of manifest.build.extraResources.filter(({ to }) => to.startsWith("licenses/"))) {
    const license = path.join(resources, to);
    requireFile(license);
    assert.equal(sha256(fs.readFileSync(license)), sha256(fs.readFileSync(path.join(root, from))), `Wrong license: ${to}`);
  }
  for (const language of ["chi_sim", "eng"]) {
    const model = `${language}.traineddata.gz`;
    const original = path.join(root, "node_modules", "@tesseract.js-data", language, "4.0.0_best_int", model);
    const bundled = path.join(resources, "ocr", model);
    assert.equal(sha256(fs.readFileSync(bundled)), sha256(fs.readFileSync(original)), `Wrong OCR model: ${model}`);
  }
  for (const [name, dependency] of Object.entries(lock.packages)) {
    if (!name || dependency.dev || dependency.optional) continue;
    const file = path.join(`${archive}.unpacked`, name, "package.json");
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).version, dependency.version, `Missing runtime dependency: ${name}`);
  }
  execFileSync(process.execPath, [path.join(__dirname, "verify-ocr.js"), "--packaged"], { stdio: "inherit" });
  console.log(`Verified packaged sources, assets, licenses and runtime dependencies for ${packed.name} ${packed.version}.`);
}

function verifyInstallers() {
  const names = [manifest.build.portable.artifactName, manifest.build.nsis.artifactName];
  const digests = names.map((name) => {
    const file = path.join(dist, name);
    verifyExecutable(file, false);
    assert(fs.statSync(file).mtimeMs >= fs.statSync(archive).mtimeMs, `Stale artifact: ${name}`);
    return sha256(fs.readFileSync(file));
  });
  assert.notEqual(digests[0], digests[1], "Portable and installer artifacts are identical");
  const expected = names.map((name, index) => `${digests[index]}  ${name}\n`).join("");
  const sums = path.join(dist, "SHA256SUMS.txt");
  if (process.argv.includes("--write-sums")) {
    const temp = `${sums}.${process.pid}.tmp`;
    fs.writeFileSync(temp, expected, { flag: "wx" });
    fs.renameSync(temp, sums);
  }
  assert.equal(fs.readFileSync(sums, "utf8").replaceAll("\r\n", "\n"), expected, "SHA-256 mismatch");
  console.log(expected.trimEnd());
}

verifyContents();
if (!process.argv.includes("--dir")) verifyInstallers();
