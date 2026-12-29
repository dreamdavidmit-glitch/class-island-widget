const { app, BrowserWindow } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const outputDir = path.join(root, "docs", "images");
const preload = path.join(__dirname, "showcase-preload.js");

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

app.on("window-all-closed", () => {});

async function capture(name, file, width, height, backgroundColor) {
  const window = new BrowserWindow({
    width,
    height,
    show: false,
    skipTaskbar: true,
    frame: false,
    resizable: false,
    backgroundColor,
    webPreferences: {
      preload,
      offscreen: true,
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--showcase-mode=${name}`]
    }
  });
  await window.loadURL(pathToFileURL(path.join(root, file)).href);

  await window.webContents.insertCSS("*, *::before, *::after { transition: none !important; animation-duration: 0s !important; }");
  if (name === "manager") {
    await window.webContents.executeJavaScript("switchSection('schedule')");
  }
  await wait(name === "manager" || name === "today" ? 900 : 650);
  window.webContents.invalidate();
  await wait(120);
  const image = await window.webContents.capturePage();
  if (image.isEmpty()) throw new Error("Empty capture: " + name);
  if (name === "alert" || name === "class-progress") {
    const mode = await window.webContents.executeJavaScript("document.querySelector('#widget').dataset.mode");
    if (mode !== (name === "alert" ? "alert" : "class")) throw new Error("Unexpected mode: " + mode);
  }
  const outputName = name === "alert" ? "alert-reminder.png" : name === "today" ? "today.png" : `${name}.png`;
  await fs.writeFile(path.join(outputDir, outputName), image.toPNG());
  window.destroy();
  await wait(120);
}

app.whenReady().then(async () => {
  await fs.mkdir(outputDir, { recursive: true });
  await capture("alert", "src/renderer/index.html", 592, 194, "#eef1f6");
  await capture("class-progress", "src/renderer/index.html", 516, 126, "#eef1f6");
  await capture("today", "src/manager/index.html", 1080, 780, "#eef1f6");
  await capture("manager", "src/manager/index.html", 1080, 780, "#eef1f6");
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
