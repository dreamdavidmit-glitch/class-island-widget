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
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--showcase-mode=${name}`]
    }
  });
  await window.loadURL(pathToFileURL(path.join(root, file)).href);
  window.showInactive();
  await window.webContents.insertCSS("*, *::before, *::after { transition: none !important; animation-duration: 0s !important; }");
  if (name === "alert") {
    await window.webContents.executeJavaScript("window.classIsland.showcaseAlert(); document.querySelector('.class-view').remove(); document.querySelector('.idle-view').remove(); document.querySelector('.peek-view').remove(); document.querySelector('.alert-view').style.cssText='opacity:1!important;pointer-events:auto!important;transform:none!important'; document.querySelector('.island').style.cssText='width:544px!important;height:146px!important;border-radius:30px!important'");
  }
  await wait(name === "manager" ? 900 : 650);
  window.webContents.invalidate();
  await wait(120);
  const image = await window.webContents.capturePage();
  const outputName = name === "alert" ? "alert-reminder.png" : `${name}.png`;
  await fs.writeFile(path.join(outputDir, outputName), image.toPNG());
  window.destroy();
  await wait(120);
}

app.whenReady().then(async () => {
  await fs.mkdir(outputDir, { recursive: true });
  await capture("alert", "src/renderer/index.html", 592, 194, "#eef1f6");
  await capture("class-progress", "src/renderer/index.html", 516, 126, "#eef1f6");
  await capture("manager", "src/manager/index.html", 1080, 780, "#eef1f6");
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

