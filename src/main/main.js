const { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, powerMonitor, screen, Tray } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { APP_ID, createStartup, launchIntent } = require("./startup");
const { ScheduleStore } = require("./schedule-store");
const { ReminderService } = require("./reminder-service");
const { WIDGET_WINDOW, WIDGET_CONTENT, widgetBounds, containsWidget } = require("./widget-geometry");

const APP_ICON = path.join(__dirname, "../../assets/app-icon.png");
const TRAY_ICON = path.join(__dirname, "../../assets/tray-icon.png");
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MANAGER_BACKGROUND = { light: "#f6f8fc", dark: "#0c1624" };
const startup = createStartup(app);
const initialIntent = launchIntent(process.argv);

let startupStatus;
let selectedImage;
let managerSection = "today";
let keepWidgetVisible = !process.argv.includes("--hidden-start");
let widgetMoved = false;
let widgetReady = false;
let widgetLoaded = false;
let quitReady = false;
let widgetWindow;
let managerWindow;
let tray;
let store;
let reminders;
let ocr;
let isQuitting = false;
let widgetMode = "idle";

let widgetTracker = null;
let widgetHovering = false;
let widgetIgnoringMouse = null;
let shortcutStatus = {};

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

const hasLock = app.requestSingleInstanceLock({ intent: initialIntent });
if (!hasLock) {
  app.quit();
} else {
  // A second launch may arrive after Electron's "ready", but while the
  // asynchronous schedule load is still in progress.
  const started = app.whenReady().then(startApp).catch((error) => {
    dialog.showErrorBox("Class Island 启动失败", error.message);
    app.quit();
  });
  app.on("second-instance", async (_event, argv, _directory, additional) => {
    const intent = additional?.intent ?? launchIntent(argv);
    if (intent === "background") return;
    await started;
    if (isQuitting) return;
    if (intent === "manager") createManagerWindow("today");
    else showWidget();
  });
}

async function startApp() {
  if (process.platform === "win32") app.setAppUserModelId(APP_ID);
  store = new ScheduleStore(app.getPath("userData"));
  const { settings } = await store.load();
  if (isQuitting) return;
  startupStatus = startup.read(settings.launchAtLogin);
  applySystemSettings(settings);

  reminders = new ReminderService(store, { icon: APP_ICON });
  reminders.on("alert", showIslandAlert);
  let applied = settings;
  store.on("changed", (data) => {
    if (isQuitting) return;
    const next = data.settings;
    const previous = applied;
    applied = next;
    if (next.alwaysOnTop !== previous.alwaysOnTop || next.theme !== previous.theme) applySystemSettings(next);
    if (JSON.stringify(next.shortcuts) !== JSON.stringify(previous.shortcuts)) registerGlobalShortcuts(next);
    sendToAll("data:changed", withStartup(data));
    rebuildTrayMenu();
  });

  registerIpc();
  // A tray-only login needs no renderer. The first reminder or explicit
  // show request creates the widget and starts its normal lifecycle.
  if (keepWidgetVisible) createWidgetWindow();
  createTray();
  registerGlobalShortcuts(settings);
  reminders.start();
  if (initialIntent === "manager" || (store.isNew && initialIntent === "widget")) createManagerWindow("today");

  app.on("activate", showWidget);
  for (const event of ["display-added", "display-removed", "display-metrics-changed"]) {
    screen.on(event, placeWidget);
  }
  for (const event of ["resume", "unlock-screen"]) {
    powerMonitor.on(event, () => {
      if (isQuitting) return;
      placeWidget();
      reminders.checkNow(new Date(), { catchUp: true }).catch(console.error);
    });
  }
  nativeTheme.on("updated", () => {
    if (!isQuitting && applied.theme === "auto") applySystemSettings(applied);
  });
}

function protectWindow(window) {
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
}

function createWidgetWindow() {
  if (widgetWindow && !widgetWindow.isDestroyed()) return widgetWindow;
  const size = WIDGET_WINDOW;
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
      backgroundThrottling: true
    }
  });
  protectWindow(widgetWindow);
  widgetWindow.setHasShadow(false);
  widgetWindow.setIgnoreMouseEvents(true);
  widgetReady = false;
  widgetLoaded = false;
  widgetWindow.webContents.once("did-finish-load", () => { widgetLoaded = true; });
  widgetMode = "idle";
  widgetMoved = false;
  widgetIgnoringMouse = true;
  widgetHovering = false;
  widgetWindow.once("ready-to-show", () => {
    if (isQuitting || !widgetWindow) return;
    widgetReady = true;
    placeWidget();
    if (keepWidgetVisible || widgetMode === "alert") widgetWindow.showInactive();
  });
  widgetWindow.on("will-move", () => { widgetMoved = true; });
  widgetWindow.on("show", () => {
    if (!widgetTracker) widgetTracker = setInterval(refreshWidgetHover, 40);
    refreshWidgetHover();
    rebuildTrayMenu();
  });
  widgetWindow.on("hide", () => {
    stopWidgetTracker();
    refreshWidgetHover();
    rebuildTrayMenu();
  });
  widgetWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideWidget();
    }
  });
  widgetWindow.on("closed", () => {
    stopWidgetTracker();
    widgetWindow = null;
  });
  widgetWindow.loadFile(path.join(__dirname, "../renderer/index.html")).catch(showLoadFailure);
  return widgetWindow;
}

function stopWidgetTracker() {
  clearInterval(widgetTracker);
  widgetTracker = null;
}

function refreshWidgetHover() {
  if (!widgetWindow || widgetWindow.isDestroyed() || isQuitting) return;
  const inside = widgetWindow.isVisible()
    && containsWidget(widgetWindow.getBounds(), screen.getCursorScreenPoint(), widgetMode);
  if (inside !== widgetHovering) {
    widgetHovering = inside;
    if (!widgetWindow.webContents.isDestroyed()) widgetWindow.webContents.send("widget:hover", widgetHovering);
  }
  const shouldIgnore = !inside;
  if (widgetIgnoringMouse !== shouldIgnore) {
    widgetIgnoringMouse = shouldIgnore;
    widgetWindow.setIgnoreMouseEvents(shouldIgnore);
  }
}

function showLoadFailure(error) {
  if (!isQuitting) dialog.showErrorBox("Class Island 界面加载失败", error.message);
}

function managerOverlay(dark) {
  return {
    color: dark ? MANAGER_BACKGROUND.dark : MANAGER_BACKGROUND.light,
    symbolColor: dark ? "#f5f5f7" : "#1d1d1f",
    height: 40
  };
}

function createManagerWindow(section = "today") {
  if (isQuitting) return;
  managerSection = ["today", "schedule", "notes", "settings"].includes(section) ? section : "today";
  if (managerWindow && !managerWindow.isDestroyed()) {
    if (managerWindow.isMinimized()) managerWindow.restore();
    managerWindow.show();
    managerWindow.focus();
    sendToManager("manager:section", managerSection);
    return managerWindow;
  }
  const dark = resolveTheme(store.snapshot().settings.theme) === "dark";
  const { width, height } = screen.getPrimaryDisplay().workArea;
  managerWindow = new BrowserWindow({
    width: Math.min(width, 1080),
    height: Math.min(height, 780),
    minWidth: Math.min(width, 760),
    minHeight: Math.min(height, 520),
    show: false,
    autoHideMenuBar: true,
    title: "Class Island · 课表管理",
    titleBarStyle: "hidden",
    titleBarOverlay: managerOverlay(dark),
    backgroundColor: dark ? MANAGER_BACKGROUND.dark : MANAGER_BACKGROUND.light,
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  protectWindow(managerWindow);
  managerWindow.on("focus", () => {
    if (isQuitting) return;
    const data = store.snapshot();
    const actual = startup.read(data.settings.launchAtLogin);
    if (actual.state !== startupStatus.state || actual.message !== startupStatus.message) {
      startupStatus = actual;
      sendToManager("data:changed", withStartup(data));
      rebuildTrayMenu();
    }
  });
  let managerShown = false;
  const revealManager = () => {
    if (isQuitting || managerShown || !managerWindow || managerWindow.isDestroyed()) return;
    managerShown = true;
    managerWindow.show();
    managerWindow.focus();
    sendToManager("manager:section", managerSection);
  };
  managerWindow.once("ready-to-show", revealManager);
  managerWindow.webContents.once("did-finish-load", () => setTimeout(revealManager, 80));
  setTimeout(revealManager, 900);
  managerWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      managerWindow.hide();
    }
  });
  managerWindow.on("closed", () => {
    managerWindow = null;
  });
  managerWindow.loadFile(path.join(__dirname, "../manager/index.html")).catch(showLoadFailure);
  return managerWindow;
}

function createTray() {
  const icon = nativeImage.createFromPath(TRAY_ICON);
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("Class Island · 课程提醒");
  tray.on("click", toggleWidget);
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray || isQuitting) return;
  const data = store.snapshot();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "打开今日概览...", click: () => createManagerWindow("today") },
      { label: widgetWindow?.isVisible() ? "隐藏课程胶囊" : "显示课程胶囊", click: toggleWidget },
      { label: "将胶囊移回主屏", click: () => { widgetMoved = false; placeWidget(); showWidget(); } },
      { label: "管理课表与导入图片...", click: () => createManagerWindow("schedule") },
      { label: "写明日课前备注...", click: () => createManagerWindow("notes") },
      { type: "separator" },
      {
        label: "始终置顶",
        type: "checkbox",
        checked: data.settings.alwaysOnTop,
        click: (item) => saveTraySetting({ alwaysOnTop: item.checked })
      },
      {
        label: startupStatus.state === "disabled" ? "开机启动（已被 Windows 禁用）" : "开机启动",
        type: "checkbox",
        enabled: startupStatus.available,
        checked: startupStatus.enabled,
        click: (item) => saveTraySetting({ launchAtLogin: item.checked })
      },
      { label: "测试系统通知", click: () => reminders.showTest() },
      { type: "separator" },
      { label: "退出", click: () => app.quit() }
    ])
  );
}

function withStartup(data) {
  return { ...data, startup: startupStatus, recovered: Boolean(store.recovered) };
}

async function saveSettings(patch) {
  const changesLogin = Object.hasOwn(patch, "launchAtLogin");
  if (changesLogin) startupStatus = startup.set(patch.launchAtLogin);
  try {
    const before = shortcutStatus;
    const data = await store.setSettings(patch);
    // A conflict may have gone away since startup. An explicit save can
    // retry failed bindings without cycling all shortcuts on every note edit.
    if (!isQuitting && patch.shortcuts && before === shortcutStatus && Object.values(shortcutStatus).some((item) => !item.registered)) {
      registerGlobalShortcuts(data.settings);
    }
    return withStartup(data);
  } catch (error) {
    if (!changesLogin) throw error;
    rebuildTrayMenu();
    throw new Error("Windows 启动项已更新，但本地设置保存失败：" + error.message);
  }
}

async function saveTraySetting(patch) {
  try {
    await saveSettings(patch);
  } catch (error) {
    rebuildTrayMenu();
    dialog.showErrorBox("设置保存失败", error.message);
  }
}

function registerIpc() {
  // Never let a subframe, a navigated page or the floating widget modify
  // startup preferences or read a file on the user's behalf.
  function handle(channel, action, scope = "manager") {
    ipcMain.handle(channel, (event, ...args) => {
      const owner = event.sender === managerWindow?.webContents ? "manager"
        : event.sender === widgetWindow?.webContents ? "widget" : null;
      if (isQuitting || !owner || (scope !== "both" && owner !== scope) ||
          event.senderFrame !== event.sender.mainFrame) throw new Error("无效的窗口请求。");
      return action(...args);
    });
  }
  handle("data:get", () => withStartup(store.snapshot()), "both");
  handle("schedule:save", async (courses) => withStartup(await store.replaceCourses(courses)));
  handle("note:add", async (note) => withStartup(await store.addNote(note)));
  handle("note:delete", async (id) => withStartup(await store.deleteNote(id)));
  handle("settings:update", saveSettings);
  handle("manager:open", (section) => {
    createManagerWindow(section);
    return true;
  }, "both");
  handle("manager:close", () => managerWindow?.hide());
  handle("manager:maximize", () => {
    if (!managerWindow || managerWindow.isDestroyed()) return false;
    if (managerWindow.isMaximized()) managerWindow.unmaximize();
    else managerWindow.maximize();
    return managerWindow.isMaximized();
  });
  handle("widget:hide", hideWidget, "widget");
  handle("widget:mode", setWidgetMode, "widget");
  handle("notification:test", () => reminders.showTest());
  handle("shortcuts:status", () => shortcutStatus);
  handle("image:choose", chooseImage);
  handle("ocr:recognize", (imagePath) => {
    if (!selectedImage || imagePath !== selectedImage) throw new Error("请先通过文件选择器打开课表图片。");
    if (!ocr) {
      const { OcrService } = require("./ocr-service");
      ocr = new OcrService((progress) => sendToManager("ocr:progress", progress));
    }
    return ocr.recognize(imagePath, store.snapshot().periods);
  });
}

async function chooseImage() {
  const result = await dialog.showOpenDialog(managerWindow, {
    title: "选择课表图片",
    properties: ["openFile"],
    filters: [{ name: "课表图片", extensions: ["png", "jpg", "jpeg"] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const extension = path.extname(filePath).toLowerCase();
  if (![".png", ".jpg", ".jpeg"].includes(extension)) throw new Error("请选择 PNG 或 JPEG 图片。");
  const stats = await fs.stat(filePath);
  if (!stats.isFile() || !stats.size || stats.size > MAX_IMAGE_BYTES) {
    throw new Error("图片文件为空或超过 30 MB。");
  }
  const buffer = await fs.readFile(filePath);
  const png = extension === ".png";
  const magic = Buffer.from(png ? "89504e470d0a1a0a" : "ffd8ff", "hex");
  if (!buffer.subarray(0, magic.length).equals(magic)) throw new Error("图片格式与扩展名不符。");
  selectedImage = filePath;
  return {
    path: filePath,
    name: path.basename(filePath),
    previewUrl: "data:" + (png ? "image/png" : "image/jpeg") + ";base64," + buffer.toString("base64")
  };
}

function applySystemSettings(settings) {
  if (widgetWindow && !widgetWindow.isDestroyed()) widgetWindow.setAlwaysOnTop(settings.alwaysOnTop);
  const themeSource = settings.theme === "dark" || settings.theme === "light" ? settings.theme : "system";
  if (nativeTheme.themeSource !== themeSource) nativeTheme.themeSource = themeSource;
  const dark = resolveTheme(settings.theme) === "dark";
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.setBackgroundColor(dark ? MANAGER_BACKGROUND.dark : MANAGER_BACKGROUND.light);
    if (typeof managerWindow.setTitleBarOverlay === "function") {
      managerWindow.setTitleBarOverlay(managerOverlay(dark));
    }
  }
}

function resolveTheme(theme) {
  if (theme === "dark" || theme === "light") return theme;
  return nativeTheme.shouldUseDarkColors ? "dark" : "light";
}

function registerGlobalShortcuts(settings) {
  globalShortcut.unregisterAll();
  const configured = settings.shortcuts || {};
  const definitions = {
    toggleWidget: {
      accelerator: configured.toggleWidget,
      action: toggleWidget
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
  if (!widgetWindow || widgetWindow.isDestroyed()) return false;
  const wasAlert = widgetMode === "alert";
  widgetMode = Object.hasOwn(WIDGET_CONTENT, mode) ? mode : "idle";
  if (wasAlert && widgetMode !== "alert" && !keepWidgetVisible) widgetWindow.hide();
  return widgetMode;
}

function placeWidget() {
  if (!widgetWindow || widgetWindow.isDestroyed() || isQuitting) return;
  const previous = widgetMoved ? widgetWindow.getBounds() : undefined;
  const display = previous ? screen.getDisplayMatching(previous) : screen.getPrimaryDisplay();
  widgetWindow.setBounds(widgetBounds(display.workArea, previous));
}

function showIslandAlert(payload) {
  if (isQuitting) return;
  const window = createWidgetWindow();
  const deliver = () => {
    if (isQuitting || window.isDestroyed()) return;
    setWidgetMode("alert");
    window.webContents.send("widget:alert", payload);
    if (widgetReady && !window.isVisible()) window.showInactive();
  };
  // On a cold launch loadFile may not have started navigating yet.
  if (!widgetLoaded || window.webContents.isLoading()) window.webContents.once("did-finish-load", deliver);
  else deliver();
}

function showWidget() {
  if (isQuitting) return;
  keepWidgetVisible = true;
  const window = createWidgetWindow();
  if (widgetReady && !window.isVisible()) window.showInactive();
}

function hideWidget() {
  keepWidgetVisible = false;
  widgetWindow?.hide();
}

function toggleWidget() {
  if (widgetWindow?.isVisible()) hideWidget();
  else showWidget();
}

function sendToManager(channel, payload) {
  if (managerWindow && !managerWindow.isDestroyed()) managerWindow.webContents.send(channel, payload);
}

function sendToAll(channel, payload) {
  for (const window of [widgetWindow, managerWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

async function stopOcr() {
  if (!ocr) return;
  let timer;
  try {
    await Promise.race([
      ocr.terminate(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("OCR 结束超时。")), 2000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

app.on("before-quit", (event) => {
  if (!hasLock || quitReady) return;
  event.preventDefault();
  if (isQuitting) return;
  isQuitting = true;
  reminders?.stop();
  stopWidgetTracker();
  if (app.isReady()) globalShortcut.unregisterAll();
  // Don't time out the user's pending schedule write if a worker is stuck.
  Promise.allSettled([store?.saveChain, stopOcr()]).then((results) => {
    for (const result of results) if (result.status === "rejected") console.warn(result.reason);
    quitReady = true;
    tray?.destroy();
    app.quit();
  });
});

app.on("window-all-closed", () => {
  // 课程提醒依赖托盘后台常驻。
});
