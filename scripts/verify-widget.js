// node scripts/verify-widget.js [--force-device-scale-factor=1.5] [--capture-dir=...]
// No real profile, system notifications, shortcuts or login items.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { once } = require("node:events");
const { spawnSync } = require("node:child_process");
const { WIDGET_CONTENT, WIDGET_WINDOW, containsWidget, widgetBounds } = require("../src/main/widget-geometry");

// On Windows Chromium still holds files during app.quit; remove only the
// freshly-created temporary profile after the Electron child has exited.
if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "class-island-widget-qa-"));
  try {
    const env = { ...process.env, CLASS_ISLAND_QA_PROFILE: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    const args = process.argv.slice(2);
    const scale = args.find((arg) => arg.startsWith("--force-device-scale-factor="));
    if (scale) assert.ok(/^--force-device-scale-factor=[1-3](?:\.\d+)?$/.test(scale));
    const childArgs = [__filename, ...args.filter((arg) => arg !== scale)];
    if (scale) childArgs.unshift(scale);
    const result = spawnSync(require("electron"), childArgs, {
      env,
      stdio: "inherit", windowsHide: true, timeout: 60_000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return;
}

const { app, BrowserWindow, ipcMain } = require("electron");
if (!process.env.CLASS_ISLAND_QA_PROFILE) {
  console.error("Run this test with node scripts/verify-widget.js");
  app.exit(1);
  return;
}
const captureDir = process.argv.find((arg) => arg.startsWith("--capture-dir="))?.slice("--capture-dir=".length);
app.setPath("userData", process.env.CLASS_ISLAND_QA_PROFILE);
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("mute-audio");
const nativeScale = Number(app.commandLine.getSwitchValue("force-device-scale-factor"));
if (nativeScale) app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");

function checkGeometry() {
  const area = { x: -1600, y: -360, width: 1600, height: 900 };
  const bounds = widgetBounds(area);
  assert.deepEqual(bounds, { x: -1096, y: -384, width: 592, height: 194 });
  assert.deepEqual(widgetBounds(area, { x: -2100, y: 900 }), { ...bounds, x: -1624, y: 370 });
  assert.deepEqual(widgetBounds(area, { x: 800, y: -400 }), { ...bounds, x: -568, y: -384 });
  for (const [mode, { width, height }] of Object.entries(WIDGET_CONTENT)) {
    const hit = (x, y) => containsWidget(bounds, { x: -800 + x, y: area.y + y }, mode);
    assert.equal(hit(0, 0), true);
    assert.equal(hit(0, height), false);
    assert.equal(hit(-width / 2, 0), false);
    assert.equal(hit(-width / 2, height / 2), true);
    assert.equal(hit(width / 2 - 1, height - 1), false);
    assert.equal(hit(width / 2 + 1, height / 2), false);
  }
}

async function testWidget() {
  checkGeometry();
  const actions = [];
  const modes = [];
  const data = { courses: [], notes: [], settings: { soundEnabled: false, accent: "teal" } };
  ipcMain.handle("data:get", () => data);
  ipcMain.handle("widget:mode", (_, mode) => modes.push(mode));
  ipcMain.handle("manager:open", (_, section) => actions.push(section));
  ipcMain.handle("widget:hide", () => actions.push("hide"));
  const win = new BrowserWindow({
    ...WIDGET_WINDOW, frame: false, show: false, transparent: true, skipTaskbar: true,
    ...(nativeScale ? { opacity: 0, focusable: false } : {}),
    webPreferences: {
      preload: path.join(__dirname, "../src/main/preload.js"),
      sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
      partition: "widget-qa", offscreen: !nativeScale
    }
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  if (nativeScale) {
    // Off-screen surfaces are pinned to 1×. Exercise actual Chromium scaling
    // in a transparent, click-through window without taking desktop focus.
    win.setIgnoreMouseEvents(true);
    assert.equal(win.getOpacity(), 0, "test window must stay invisible");
    win.showInactive();
  }
  const read = (js) => wc.executeJavaScript(js);
  const text = (id) => read(`document.getElementById("${id}").textContent`);
  const hover = (value) => wc.send("widget:hover", value);
  const update = (courses, settings = data.settings) => wc.send("data:changed", { ...data, courses, settings });
  const alert = (course, minutes, notes = []) => wc.send("widget:alert", { course, minutes, notes, durationMs: 1200 });
  async function until(condition, message) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (await condition()) return;
      await wait(25);
    }
    throw new Error(`Timeout: ${message}`);
  }

  async function checkView(mode, captureName) {
    const { width, height, radius } = WIDGET_CONTENT[mode];
    await until(async () => modes.at(-1) === mode || (!modes.length && mode === "idle"), mode);
    await until(() => read(`(() => {
      const island = document.querySelector("#island");
      const rect = island.getBoundingClientRect();
      return document.querySelector("#widget").dataset.mode === "${mode}" &&
        Math.abs(rect.width - ${width}) < .1 && Math.abs(rect.height - ${height}) < .1 &&
        Math.abs(parseFloat(getComputedStyle(island).borderRadius) - ${radius}) < .1 &&
        getComputedStyle(document.querySelector('[data-view="${mode}"]')).opacity === "1";
    })()`), mode + " transition");
    const issues = await read(`(() => {
      const errors = [];
      const active = document.querySelectorAll("[data-view]:not([inert])");
      if (active.length !== 1 || active[0].dataset.view !== "${mode}") return ["wrong active view"];
      const frame = document.querySelector("#island").getBoundingClientRect();
      if (Math.abs(frame.top - 24) > 1 || Math.abs(frame.left + frame.width / 2 - innerWidth / 2) > 1) errors.push("window alignment");
      for (const element of active[0].querySelectorAll("strong, span, button, [role=progressbar]")) {
        const box = element.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        if (box.left < frame.left - 1 || box.top < frame.top - 1 || box.right > frame.right + 1 || box.bottom > frame.bottom + 1) {
          errors.push(element.id || element.className || element.tagName);
        }
      }
      return errors;
    })()`);
    assert.deepEqual(issues, [], mode + ": " + issues.join(", "));
    if (!captureName) return;
    const rect = { x: (WIDGET_WINDOW.width - width) / 2 - 24, y: 0, width: width + 48, height: height + 48 };
    await read(`Promise.all(document.querySelector("#island").getAnimations({subtree: true})
      .filter(animation => animation instanceof CSSTransition)
      .map(animation => animation.finished)).then(() => true)`);
    if (nativeScale) {
      await read("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
    } else {
      const painted = once(wc, "paint", { signal: AbortSignal.timeout(3000) });
      wc.invalidate();
      await painted;
    }
    const image = await wc.capturePage(rect);
    assert.ok(!image.isEmpty() && image.toBitmap().some((channel, i) => i % 4 !== 3 && channel > 120), "empty capture: " + mode);
    if (captureDir) {
      fs.mkdirSync(captureDir, { recursive: true });
      fs.writeFileSync(path.join(captureDir, captureName + ".png"), image.toPNG(), { flag: "wx" });
    }
  }

  await win.loadFile(path.join(__dirname, "../src/renderer/index.html"));
  await until(() => read("document.documentElement.dataset.accent === 'teal'"), "initial data");
  await read("document.fonts.ready.then(() => true)");
  if (nativeScale) assert.equal(await read("devicePixelRatio"), nativeScale);
  // Fix only the page's calendar. Real timers and animation clocks continue running.
  await read(`(() => {
    const Calendar = Date;
    const fixture = new Calendar(2026, 0, 6, 9, 5, 0);
    window.Date = class extends Calendar {
      constructor(...values) { super(...(values.length ? values : [fixture.getTime()])); }
    };
    window.playbackEvents = 0;
    document.querySelector("#alertSound").addEventListener("play", () => window.playbackEvents++);
  })()`);
  assert.equal(await text("miniTime"), "待设置");
  const first = { id: "a", dayOfWeek: 2, name: "Advanced English", teacher: "Matthew Linton", room: "Room 306", startTime: "08:20", endTime: "09:00" };
  const second = { id: "b", dayOfWeek: 2, name: "Pre-Calculus 11", teacher: "Kathy Li", room: "Room 114", startTime: "09:15", endTime: "10:20" };
  const long = "教学楼东区 · Laboratory 113 ".repeat(20);
  update([{ ...second, dayOfWeek: 3 }]);
  await until(async () => (await text("miniTime")) === "明天 09:15", "tomorrow");
  await checkView("idle", "idle");
  update([first]);
  await until(async () => (await text("miniTime")) === "下周二 08:20", "next week");

  const current = { ...first, endTime: "09:10" };
  update([second, current]);
  await checkView("class", "class-progress");
  assert.equal(await text("classRemaining"), "剩余 05:00");
  assert.equal(await read('document.querySelector(".class-track").getAttribute("aria-valuenow")'), "90");
  update([{ ...current, name: long, room: long }, second]);
  await until(async () => (await text("classRoom")) === long, "long room");
  await checkView("class");
  update([current, second]);
  hover(true);
  await checkView("peek", "peek");
  assert.ok((await text("peekDetail")).includes(second.name));
  await read('document.querySelector("#noteBtn").click(); document.querySelector("#noteBtn").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))');
  await until(() => actions.length > 0, "notes button");
  hover(false);
  await checkView("class");
  assert.deepEqual(actions, ["notes"]);

  update([first, second]);
  await checkView("break", "break");
  assert.equal(await text("breakCountdown"), "10:00");
  update([first, { ...second, name: long, room: long, teacher: long }]);
  await until(async () => (await text("breakCourse")) === long, "long course");
  await checkView("break");
  hover(true);
  await checkView("peek");
  hover(false);
  await checkView("break");

  update([first, second]);
  alert(second, 10, [{ content: "Bring the worksheet · 记得带练习册" }]);
  await checkView("alert", "alert-reminder");
  hover(true);
  await until(() => read('document.querySelector("#widget").hasAttribute("data-paused")'), "hover pause");
  assert.equal(await text("alertEyebrow"), "10 分钟后上课");
  assert.equal(await read("window.playbackEvents"), 0);
  await wait(100);
  const ring = () => read('getComputedStyle(document.querySelector("#alertRingFill")).strokeDashoffset');
  const pausedAt = await ring();
  await wait(1250);
  assert.equal(await ring(), pausedAt);
  await checkView("alert");
  hover(false);
  await until(async () => (await ring()) !== pausedAt, "ring resumes");
  await checkView("break");

  update([first, second], { soundEnabled: true, alertSound: "glass", accent: "violet", islandOpacity: 0.8 });
  alert({ ...second, name: long, room: long, teacher: long }, 0, [{ content: long }]);
  hover(true);
  await checkView("alert");
  await until(() => read('window.playbackEvents > 0 && document.querySelector("#alertSound").readyState >= 2'), "local chime playback");
  assert.equal(await text("alertEyebrow"), "现在上课");
  assert.ok(await read('document.querySelector("#alertSound").src.endsWith("/glass.wav")'));
  assert.equal(await read("document.documentElement.dataset.accent"), "violet");
  assert.equal(await read('document.documentElement.style.getPropertyValue("--island-alpha")'), "0.80");
  alert(first, 1);
  await read('document.querySelector("#dismissBtn").click()');
  await until(async () => (await text("alertCourse")) === first.name, "queued alert");
  assert.equal(await text("alertNote"), "");
  assert.equal(await text("alertEyebrow"), "1 分钟后上课");
  assert.deepEqual(modes.slice(-2), ["break", "alert"]);
  await read('document.querySelector("#alertOpenBtn").click()');
  hover(false);
  await checkView("break");
  assert.deepEqual(actions, ["notes", "schedule"]);
  hover(true);
  await checkView("peek");
  await read('document.querySelector("#hideBtn").click()');
  await checkView("break");
  assert.deepEqual(actions, ["notes", "schedule", "hide"]);
  console.log("Widget passed:", JSON.stringify({ electron: process.versions.electron, scale: await read("devicePixelRatio"), modes, actions }));
  win.destroy();
}

app.whenReady().then(testWidget).then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
