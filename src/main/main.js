const { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, screen, Tray } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { ScheduleStore } = require("./schedule-store");
const { ReminderService } = require("./reminder-service");
const { OcrService } = require("./ocr-service");

const APP_ICON = path.join(__dirname, "../../assets/app-icon.png");
const TRAY_ICON = path.join(__dirname, "../../assets/tray-icon.png");
const WIDGET_PADDING = 20;
const WIDGET_CONTENT = {
  idle: { width: 224, height: 44 },
  class: { width: 468, height: 78 },
  alert: { width: 544, height: 146 },
  peek: { width: 512, height: 128 }
};
const WIDGET_SIZES = Object.fromEntries(
  Object.entries(WIDGET_CONTENT).map(([mode, size]) => [
    mode,
    { width: size.width + WIDGET_PADDING * 2, height: size.height + WIDGET_PADDING * 2 }
  ])
);

let widgetWindow;
let managerWindow;
let tray;
let store;
let reminders;
let ocr;
let isQuitting = false;
let widgetMode = "idle";
let widgetResizeTimer = null;
let widgetTracker = null;
let widgetHovering = false;
let widgetIgnoringMouse = null;
let shortcutStatus = {};

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on("second-instance", () => showWidget());
  app.whenReady().then(startApp);
}

async function startApp() {
  app.setAppUserModelId("cn.classisland.schedule.widget");
  store = new ScheduleStore(app.getPath("userData"));
  await store.load();
  applySystemSettings(store.snapshot().settings);

  reminders = new ReminderService(store, { icon: APP_ICON });
  reminders.on("alert", showIslandAlert);
  ocr = new OcrService((progress) => sendToManager("ocr:progress", progress));
  store.on("changed", (data) => {
    applySystemSettings(data.settings);
    registerGlobalShortcuts(data.settings);
    sendToAll("data:changed", data);
    rebuildTrayMenu();
  });

  registerIpc();
  createWidgetWindow();
  createTray();
  registerGlobalShortcuts(store.snapshot().settings);
  reminders.start();
  if (process.argv.includes("--manager")) createManagerWindow("schedule");

  app.on("activate", showWidget);
}

function createWidgetWindow() {
  if (widgetWindow && !widgetWindow.isDestroyed()) return widgetWindow;
  const size = WIDGET_SIZES.idle;
  widgetWindow = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: size.width,
    minHeight: size.height,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: store.snapshot().settings.alwaysOnTop,
    skipTaskbar: true,
    show: false,
    backgroundColor: "#00000000",
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  widgetWindow.setHasShadow(false);
  widgetIgnoringMouse = null;
  widgetHovering = false;
  widgetWindow.once("ready-to-show", () => {
    placeWidget();
    widgetWindow.setIgnoreMouseEvents(true);
    if (!process.argv.includes("--hidden-start")) widgetWindow.showInactive();
  });
  widgetWindow.on("closed", () => {
    widgetWindow = null;
  });
  widgetWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  if (!widgetTracker) widgetTracker = setInterval(refreshWidgetHover, 60);
  return widgetWindow;
}

function refreshWidgetHover() {
  if (!widgetWindow || widgetWindow.isDestroyed()) return;
  const bounds = widgetWindow.getBounds();
  const size = WIDGET_SIZES[widgetMode] || WIDGET_SIZES.idle;
  const contentWidth = size.width - WIDGET_PADDING * 2;
  const contentHeight = size.height - WIDGET_PADDING * 2;
  let inside = false;
  if (widgetWindow.isVisible()) {
    const point = screen.getCursorScreenPoint();
    inside =
      Math.abs(point.x - (bounds.x + bounds.width / 2)) <= contentWidth / 2 &&
      Math.abs(point.y - (bounds.y + bounds.height / 2)) <= contentHeight / 2;
  }
  if (inside !== widgetHovering) {
    widgetHovering = inside;
    if (!widgetWindow.webContents.isDestroyed()) widgetWindow.webContents.send("widget:hover", widgetHovering);
  }
  const shouldIgnore = !inside;
  if (shouldIgnore !== widgetIgnoringMouse) {
    widgetIgnoringMouse = shouldIgnore;
    widgetWindow.setIgnoreMouseEvents(shouldIgnore);
  }
}

function createManagerWindow(section = "schedule") {
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.show();
    managerWindow.focus();
    sendToManager("manager:section", section);
    return managerWindow;
  }
  managerWindow = new BrowserWindow({
    width: 1080,
    height: 780,
    minWidth: 900,
    minHeight: 650,
    show: false,
    autoHideMenuBar: true,
    title: "Class Island · 课表管理",
    backgroundColor: "#0d0f14",
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  managerWindow.once("ready-to-show", () => {
    managerWindow.show();
    sendToManager("manager:section", section);
  });
  managerWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      managerWindow.hide();
    }
  });
  managerWindow.on("closed", () => {
    managerWindow = null;
  });
  managerWindow.loadFile(path.join(__dirname, "../manager/index.html"));
  return managerWindow;
}

function createTray() {
  const icon = nativeImage.createFromPath(TRAY_ICON);
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("Class Island · 课程提醒");
  tray.on("click", () => (widgetWindow?.isVisible() ? widgetWindow.hide() : showWidget()));
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const data = store.snapshot();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: widgetWindow?.isVisible() ? "隐藏课程胶囊" : "显示课程胶囊", click: () => (widgetWindow?.isVisible() ? widgetWindow.hide() : showWidget()) },
      { label: "管理课表与导入图片...", click: () => createManagerWindow("schedule") },
      { label: "写明日课前备注...", click: () => createManagerWindow("notes") },
      { type: "separator" },
      {
        label: "始终置顶",
        type: "checkbox",
        checked: data.settings.alwaysOnTop,
        click: (item) => store.setSettings({ alwaysOnTop: item.checked })
      },
      {
        label: "开机启动",
        type: "checkbox",
        checked: data.settings.launchAtLogin,
        click: (item) => store.setSettings({ launchAtLogin: item.checked })
      },
      { label: "测试系统通知", click: () => reminders.showTest() },
      { type: "separator" },
      { label: "退出", click: quitApp }
    ])
  );
}

function registerIpc() {
  ipcMain.handle("data:get", () => store.snapshot());
  ipcMain.handle("schedule:save", (_event, courses) => store.replaceCourses(courses));
  ipcMain.handle("note:add", (_event, note) => store.addNote(note));
  ipcMain.handle("note:delete", (_event, id) => store.deleteNote(id));
  ipcMain.handle("settings:update", (_event, settings) => store.setSettings(settings));
  ipcMain.handle("manager:open", (_event, section) => {
    createManagerWindow(section || "schedule");
    return true;
  });
  ipcMain.handle("manager:close", () => managerWindow?.hide());
  ipcMain.handle("widget:hide", () => widgetWindow?.hide());
  ipcMain.handle("widget:mode", (_event, mode) => setWidgetMode(mode));
  ipcMain.handle("notification:test", () => reminders.showTest());
  ipcMain.handle("shortcuts:status", () => shortcutStatus);
  ipcMain.handle("image:choose", chooseImage);
  ipcMain.handle("ocr:recognize", async (_event, imagePath) => ocr.recognize(imagePath, store.snapshot().periods));
}

async function chooseImage() {
  const owner = managerWindow && !managerWindow.isDestroyed() ? managerWindow : undefined;
  const result = await dialog.showOpenDialog(owner, {
    title: "选择课表图片",
    properties: ["openFile"],
    filters: [{ name: "课表图片", extensions: ["png", "jpg", "jpeg"] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const extension = path.extname(filePath).toLowerCase();
  const mime = extension === ".png" ? "image/png" : "image/jpeg";
  const buffer = await fs.readFile(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    previewUrl: `data:${mime};base64,${buffer.toString("base64")}`,
    fileUrl: pathToFileURL(filePath).href
  };
}

function applySystemSettings(settings) {
  if (widgetWindow && !widgetWindow.isDestroyed()) widgetWindow.setAlwaysOnTop(settings.alwaysOnTop);
  app.setLoginItemSettings({
    openAtLogin: settings.launchAtLogin,
    path: process.execPath,
    args: ["--hidden-start"]
  });
}

function registerGlobalShortcuts(settings) {
  globalShortcut.unregisterAll();
  const configured = settings.shortcuts || {};
  const definitions = {
    toggleWidget: {
      accelerator: configured.toggleWidget,
      action: () => (widgetWindow?.isVisible() ? widgetWindow.hide() : showWidget())
    },
    openSchedule: {
      accelerator: configured.openSchedule,
      action: () => createManagerWindow("schedule")
    },
    addNote: {
      accelerator: configured.addNote,
      action: () => createManagerWindow("notes")
    }
  };
  shortcutStatus = {};
  for (const [key, definition] of Object.entries(definitions)) {
    let registered = false;
    try {
      registered = Boolean(definition.accelerator) && globalShortcut.register(definition.accelerator, definition.action);
    } catch (error) {
      console.warn(`注册快捷键失败 ${definition.accelerator}: ${error.message}`);
    }
    shortcutStatus[key] = { accelerator: definition.accelerator, registered };
  }
  sendToManager("shortcuts:status", shortcutStatus);
  return shortcutStatus;
}

function setWidgetMode(mode) {
  const window = widgetWindow;
  if (!window || window.isDestroyed()) return false;
  const next = Object.hasOwn(WIDGET_SIZES, mode) ? mode : "idle";
  if (next === widgetMode && !widgetResizeTimer) return widgetMode;
  clearTimeout(widgetResizeTimer);
  const bounds = window.getBounds();
  const size = WIDGET_SIZES[next];
  const applySize = () => {
    if (!widgetWindow || widgetWindow.isDestroyed()) return;
    const latest = widgetWindow.getBounds();
    widgetWindow.setMinimumSize(1, 1);
    widgetWindow.setBounds({
      x: latest.x + Math.round((latest.width - size.width) / 2),
      y: latest.y,
      width: size.width,
      height: size.height
    }, true);
    widgetWindow.setMinimumSize(size.width, size.height);
    widgetResizeTimer = null;
  };
  widgetMode = next;
  const shrinking = size.width < bounds.width || size.height < bounds.height;
  if (shrinking) widgetResizeTimer = setTimeout(applySize, 300);
  else applySize();
  return widgetMode;
}

function placeWidget() {
  if (!widgetWindow || widgetWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const size = WIDGET_SIZES[widgetMode] || WIDGET_SIZES.idle;
  widgetWindow.setBounds({
    x: display.workArea.x + Math.round((display.workArea.width - size.width) / 2),
    // Keep the visible capsule flush with the top edge; the 20px padding
    // around the content simply extends above the work area.
    y: display.workArea.y - WIDGET_PADDING,
    width: size.width,
    height: size.height
  });
}

function showIslandAlert(payload) {
  const window = createWidgetWindow();
  setWidgetMode("alert");
  showWidget();
  const deliver = () => window.webContents.send("widget:alert", payload);
  if (window.webContents.isLoading()) window.webContents.once("did-finish-load", deliver);
  else deliver();
}

function showWidget() {
  const window = createWidgetWindow();
  if (!window.isVisible()) window.showInactive();
}

function sendToManager(channel, payload) {
  if (managerWindow && !managerWindow.isDestroyed()) managerWindow.webContents.send(channel, payload);
}

function sendToAll(channel, payload) {
  for (const window of [widgetWindow, managerWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

async function quitApp() {
  isQuitting = true;
  reminders?.stop();
  await ocr?.terminate().catch(() => {});
  app.quit();
}

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  if (widgetTracker) clearInterval(widgetTracker);
  widgetTracker = null;
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  // 课程提醒依赖托盘后台常驻；只有托盘“退出”才终止。
});
