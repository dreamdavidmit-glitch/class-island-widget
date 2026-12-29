// Run with node scripts/verify-manager.js. Load the real renderer and preload;
// only the main-process services (including OCR) and native dialogs are fakes.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "class-island-manager-qa-"));
  try {
    const env = { ...process.env, CLASS_ISLAND_MANAGER_QA: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawnSync(require("electron"), [__filename], {
      env, stdio: "inherit", windowsHide: true, timeout: 90_000
    });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  } finally {
    // Chromium can hold file handles until Electron exits on Windows.
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return;
}

const { app, BrowserWindow, ipcMain } = require("electron");
if (!process.env.CLASS_ISLAND_MANAGER_QA) {
  console.error("Run this test with node scripts/verify-manager.js");
  app.exit(1);
  return;
}
app.setPath("userData", process.env.CLASS_ISLAND_MANAGER_QA);
// Pin device pixels to CSS pixels, independent of Windows display scaling.
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.commandLine.appendSwitch("mute-audio");
// Use Electron's software offscreen renderer on every host, including
// Windows services with no desktop GPU. This only affects the test process.
app.disableHardwareAcceleration();

// capturePage() can race a compositor resize (UnknownVizError). Ask for a
// fresh, full repaint and verify the resulting pixels at the requested size.
function nextFrame(wc, width, height) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      wc.off("paint", onPaint);
      reject(new Error("No complete offscreen frame for " + width + "x" + height));
    }, 8000);
    function onPaint(_event, _dirty, image) {
      const size = image.getSize();
      if (size.width !== width || size.height !== height) return;
      clearTimeout(timer);
      wc.off("paint", onPaint);
      resolve(image);
    }
    wc.on("paint", onPaint);
    wc.invalidate();
  });
}

async function testManager() {
  const english = {
    id: "english", name: "English", dayOfWeek: 1, startTime: "08:00", endTime: "09:00",
    room: "306", teacher: "Lin", color: "#30d158"
  };
  const data = {
    courses: [
      english,
      { ...english, id: "math", name: "数学", dayOfWeek: 2 },
      { ...english, id: "art", name: "美术", dayOfWeek: 2, startTime: "10:00", endTime: "11:00" }
    ],
    notes: [{ id: "note", courseId: "art", targetDate: "2026-01-06", content: "带画笔" }],
    settings: {
      theme: "light", accent: "blue", soundEnabled: true, reminderPlan: "10,5",
      shortcuts: { toggleWidget: "Ctrl+Alt+I", openSchedule: "Ctrl+Alt+S", addNote: "Ctrl+Alt+N" }
    },
    startup: { available: false, enabled: false, message: "QA" }
  };
  const errors = [], settingsWrites = [], courseWrites = [], recognitions = [];
  let notifications = 0;
  ipcMain.handle("data:get", () => data);
  ipcMain.handle("shortcuts:status", () => ({ toggleWidget: { registered: true } }));
  ipcMain.handle("notification:test", () => { notifications++; });
  ipcMain.handle("settings:update", (_, settings) => {
    settingsWrites.push(settings);
    data.settings = { ...data.settings, ...settings };
    return data;
  });
  ipcMain.handle("schedule:save", (_, courses) => {
    courseWrites.push(courses);
    data.courses = courses;
    return data;
  });
  ipcMain.handle("image:choose", () => ({
    name: "fixture.png", path: "memory:fixture",
    previewUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
  }));
  ipcMain.handle("ocr:recognize", (_, imagePath) => {
    recognitions.push(imagePath);
    return {
      courses: ["ocr-1", "ocr-2"].map(id => ({ ...english, id, color: "#ff9f0a" })),
      rawText: "English x2", warnings: ["检查重复候选"]
    };
  });

  const win = new BrowserWindow({
    width: 1080, height: 780, frame: false, show: false, skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "../src/main/preload.js"),
      offscreen: true, partition: "manager-qa", backgroundThrottling: false,
      sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  const wc = win.webContents;
  wc.on("console-message", (event) => {
    if (event.level === "error") errors.push(event.message);
  });
  wc.on("preload-error", (_event, _path, error) => errors.push(error.message));
  const read = code => wc.executeJavaScript(code);
  const click = selector => read(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const nav = section => click(`.nav-button[data-section="${section}"]`);
  async function until(code) {
    const deadline = Date.now() + 5000;
    do {
      if (await read(code)) return;
      await wait(25);
    } while (Date.now() < deadline);
    const viewport = await read("[innerWidth, innerHeight, devicePixelRatio]");
    throw new Error(`Timeout: ${code}; viewport=${viewport}; renderer errors: ${errors.join("; ")}`);
  }

  await win.loadFile(path.join(__dirname, "../src/manager/index.html"));
  await until('document.querySelectorAll("#courseRows tr").length === 3');
  await read("document.fonts.ready.then(() => true)");
  // Keep real animation and IPC timers. The fixture calendar is Tuesday 09:30.
  await read(`(() => {
    const Calendar = Date;
    let fixed = new Calendar(2026, 0, 6, 9, 30).getTime();
    window.qaSetTime = (d, h, m) => { fixed = new Calendar(2026, 0, d, h, m).getTime(); };
    window.Date = class extends Calendar {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    };
    window.prompts = [];
    window.confirm = message => { prompts.push(message); return true; };
    window.qaErrors = [];
    window.addEventListener("unhandledrejection", event => qaErrors.push(String(event.reason)));
    window.addEventListener("error", event => qaErrors.push(event.message));
  })()`);
  assert.deepEqual(await read("Object.keys(els).filter(key => !els[key])"), []);
  const backgrounds = new Set();
  const painted = new Set();
  let layouts = 0;
  for (const theme of ["light", "dark"]) {
    data.settings.theme = theme;
    wc.send("data:changed", data);
    await until(`document.documentElement.dataset.theme === "${theme}" &&
      document.querySelector("#heroTitle").textContent === "美术"`);
    backgrounds.add(await read("getComputedStyle(document.body).backgroundColor"));
    for (const [width, height] of [[760, 520], [920, 650], [1055, 700], [1056, 780], [1440, 900]]) {
      win.setContentSize(width, height);
      await until(`innerWidth === ${width} && innerHeight === ${height}`);
      for (const section of ["today", "schedule", "notes", "settings"]) {
        await nav(section);
        const layout = await read(`(async () => {
          const active = document.querySelector(".section.active");
          await Promise.all(active.getAnimations().map(a => a.finished));
          const root = document.documentElement;
          const table = document.querySelector("#listView");
          return {
            visible: [...document.querySelectorAll(".section")].filter(e => e.offsetHeight > 0).map(e => e.id),
            current: [...document.querySelectorAll('.nav-button[aria-current="page"]')].map(e => e.dataset.section),
            overflow: Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth,
            tableOverflow: table.scrollWidth - table.clientWidth
          };
        })()`);
        assert.deepEqual(layout, {
          visible: [section + "Section"], current: [section], overflow: 0, tableOverflow: 0
        }, `${theme} ${width}×${height} ${section}: ${JSON.stringify(layout)}`);
        layouts++;
      }
      const shot = await nextFrame(wc, width, height);
      assert.ok(!shot.isEmpty() && shot.toBitmap().some((v, i) => i % 4 !== 3 && v > 120), theme + " paint");
      const pixels = shot.toBitmap();
      assert.equal(pixels.length, width * height * 4);
      let low = 255, high = 0, samples = 0;
      for (let i = 0; i < pixels.length; i += 4 * 17) {
        if (!pixels[i + 3]) continue;
        low = Math.min(low, pixels[i + 1]);
        high = Math.max(high, pixels[i + 1]);
        samples++;
      }
      assert.ok(samples > 100 && high - low > 60, theme + " blank frame at " + width + "x" + height);
      painted.add(require("node:crypto").createHash("sha256").update(pixels).digest("hex"));
      console.log("Painted", theme, width + "x" + height, samples, "visible samples");
    }
  }
  assert.equal(painted.size, 10, "every theme and viewport must yield a distinct frame");
  assert.equal(backgrounds.size, 2, "theme must change the actual background");

  await nav("today");
  const chart = "#weekChart button";
  assert.deepEqual(await read(`[...document.querySelectorAll("${chart}")].map(b =>
    [b.dataset.weekday, b.ariaLabel, b.ariaPressed, parseFloat(getComputedStyle(b.firstChild, "::after").height)])`),
    ["一", "二", "三", "四", "五", "六", "日"].map((day, i) => {
      const count = [1, 2, 0, 0, 0, 0, 0][i];
      return [String((i + 1) % 7), `周${day} · ${count} 节`, String(i === 1), count * 30];
    }));
  assert.equal(await read('document.querySelector("#weekProgressLabel").textContent'), "已上 2 / 3 节");
  assert.match(await read('document.querySelector("#todayList").textContent'), /带画笔/);
  await click(chart + '[data-weekday="0"]');
  assert.equal(await read('!document.querySelector("#todayEmpty").hidden && document.querySelector("#todayCount").textContent'), "0 节");
  await read(`document.querySelector('#weekChart [data-weekday="1"]').focus(); document.activeElement.click()`);
  assert.deepEqual(await read(`[document.activeElement.dataset.weekday, document.activeElement.ariaPressed,
    document.querySelector("#timelineTitle").textContent, document.querySelector(".today-body strong").textContent]`),
    ["1", "true", "周一课程", "English"]);
  await read(`document.querySelector('#todayList [role="button"][tabindex="0"]')
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`);
  await until('document.body.dataset.section === "schedule" && document.querySelector("#courseRows .row-flash")?.dataset.courseId === "english"');
  assert.equal(await read(`[...document.querySelectorAll("#courseRows :is(input, select, button)")].every(e => e.ariaLabel)`), true);
  await click("#viewGridBtn");
  assert.equal(await read('document.querySelector("#viewGridBtn").ariaSelected === "true" && document.querySelectorAll(".week-block").length'), 3);
  await click("#addCourseBtn");
  await until('document.activeElement === document.querySelector("#courseRows tr:last-child input")');
  assert.equal(await read('document.querySelector("#viewListBtn").ariaSelected'), "true");
  await click("#saveCoursesBtn");
  assert.match(await read('document.querySelector("#toast").textContent'), /课程名称/);
  await click("#resetCourses");
  const rowIds = () => read('[...document.querySelectorAll("#courseRows tr")].map(row => row.dataset.courseId)');
  const savedIds = data.courses.map(c => c.id);
  assert.deepEqual(await rowIds(), savedIds);
  assert.equal(await read('document.querySelector("#saveState").textContent'), "已保存");

  await click("#importDetails summary");
  await click("#chooseImageBtn");
  await until('!document.querySelector("#recognizeBtn").disabled && document.querySelector("#imagePreview").naturalWidth > 0');
  await click("#recognizeBtn");
  await until('document.querySelector("#rawText").textContent === "English x2"');
  assert.deepEqual(recognitions, ["memory:fixture"]);
  assert.deepEqual(await rowIds(), ["english", "ocr-2"], "reuse a saved ID at most once");
  assert.equal(await read('document.querySelector("#conflictBox").hidden'), false);
  assert.deepEqual(courseWrites, [], "invalid edits and OCR must never auto-save");

  await nav("settings");
  await click('#themeSeg [data-theme="light"]');
  await click("#soundEnabled");
  await read(`(() => {
    const plan = document.querySelector("#reminderPlan");
    plan.value = "0";
    for (const name of ["input", "change"]) plan.dispatchEvent(new Event(name, { bubbles: true }));
  })()`);
  await click("#testNotificationBtn");
  assert.match(await read('document.querySelector("#toast").textContent'), /请先保存/);
  assert.equal(notifications, 0);
  assert.equal(await read('document.querySelector("#saveState[role=status]").textContent'), "课表和设置未保存");
  wc.send("data:changed", { ...data, startup: { ...data.startup, message: "同步完成" } });
  await until('document.querySelector("#startupHint").textContent === "同步完成"');
  assert.deepEqual(await rowIds(), ["english", "ocr-2"]);
  assert.deepEqual(await read(`[document.querySelector("#soundEnabled").checked,
    document.querySelector("#reminderPlan").value, document.querySelector(".preview-eyebrow").textContent,
    document.querySelector('#themeSeg [aria-checked="true"]').dataset.theme]`), [false, "0", "现在上课", "light"]);
  await click("#saveSettingsBtn");
  await until('!document.querySelector("#saveSettingsBtn").disabled && document.querySelector("#saveState").textContent === "课表未保存"');
  assert.equal(settingsWrites.length, 1);
  assert.equal(settingsWrites[0].soundEnabled, false);
  assert.equal(settingsWrites[0].reminderPlan, "0");
  assert.ok(!Object.hasOwn(settingsWrites[0], "launchAtLogin"));
  await click("#testNotificationBtn");
  await until('document.querySelector("#toast").textContent.includes("已发送静音")');
  assert.equal(notifications, 1);
  await nav("schedule");
  await click("#resetCourses");
  assert.deepEqual(await rowIds(), savedIds);
  assert.equal(await read("prompts.length"), 3);
  assert.equal(await read('document.querySelector("#saveState").textContent'), "已保存");
  // Exercise the production UI through fresh IPC data. Check outcomes together
  // so a regression in one page doesn't hide evidence from the other pages.
  const inPage = (fn, ...args) => read("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const deleted = [];
  ipcMain.handle("note:delete", (_, id) => {
    deleted.push(id);
    data.notes = data.notes.filter(note => note.id !== id);
    return data;
  });
  data.courses.push(
    { ...english, id: "chem", name: "化学", dayOfWeek: 4 },
    { ...english, id: "music", name: "音乐", dayOfWeek: 4, startTime: "13:00", endTime: "14:00" },
    ...["物理", "生物"].map((name, i) => ({
      ...english, id: "clash-" + i, name, dayOfWeek: 0, startTime: "09:30", endTime: "10:30"
    }))
  );
  data.notes.push(
    { ...data.notes[0], id: "canvas", content: "带画布" },
    { ...data.notes[0], id: "expired", targetDate: "2025-12-30", content: "过期作业" }
  );
  await read("qaSetTime(6, 8, 30)");
  wc.send("data:changed", data);
  await until('document.querySelectorAll("#courseRows tr").length === 7 && els.heroTitle.textContent === "数学"');
  await nav("today");
  const status = await inPage(() => [...els.todayList.querySelectorAll(".today-item")].map(row => [
    row.querySelector(".today-body strong").textContent, row.querySelector(".today-tag").textContent
  ]));
  const stat = await read("els.statNotes.textContent");
  await click(chart + '[data-weekday="4"]');
  await click("#heroNoteBtn");
  const binding = () => read("[els.noteDate.value, els.noteCourse.value, els.noteContent.value]");
  const fromThursday = await binding();
  const notes = await inPage(() => {
    const expired = document.querySelector("#expiredNoteList");
    return {
      count: els.noteCount.textContent,
      active: [...els.noteList.querySelectorAll(".note-body span")].map(e => e.textContent).sort(),
      inactive: expired?.textContent.includes("过期作业") ?? false
    };
  });

  // Give the draft an explicit date and a non-default course. Picking a
  // different weekday must not silently reassign this unsent text.
  await click('#noteDateQuicks [data-days="2"]');
  await inPage(() => {
    els.noteCourse.value = "music";
    els.noteCourse.dispatchEvent(new Event("change", { bubbles: true }));
    els.noteContent.value = "带乐谱";
    els.noteContent.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const draft = await binding();
  await nav("today");
  await click(chart + '[data-weekday="0"]');
  await click("#heroNoteBtn");
  const preserved = await binding();
  const canDelete = await inPage(() => {
    const button = document.querySelector("#expiredNoteList .note-delete");
    if (!button) return false;
    const details = button.closest("details");
    if (details && !details.open) details.querySelector("summary").click();
    if (!button.getClientRects().length || button.disabled) return false;
    button.click();
    return true;
  });
  if (canDelete) await until('!document.querySelector("#expiredNoteList .note-delete")');
  const remaining = await read('[els.noteCount.textContent, els.statNotes.textContent, els.noteCourse.value, els.noteContent.value]');

  await nav("schedule");
  await click("#viewGridBtn");
  await read('Promise.all(els.scheduleSection.getAnimations().map(a => a.finished)).then(() => true)');
  const hitTargets = await inPage(() => {
    const blocks = [...document.querySelectorAll(".week-block")].filter(b => ["物理", "生物"].includes(b.querySelector("strong").textContent));
    blocks[0]?.scrollIntoView({ block: "center", behavior: "instant" });
    return blocks.map(block => {
      const r = block.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return [block.querySelector("strong").textContent, r.width > 0 && r.height > 0 && hit?.closest(".week-block") === block];
    }).sort();
  });

  // Compare rendered pixels to actual day headings and hour ticks, not to
  // CSS variables or the renderer's date helpers. Do not leave the grid:
  // navigating would force a redraw and mask a stale midnight view.
  const clocks = [];
  async function checkClock(day, hour, minute, column) {
    await inPage((d, h, m) => qaSetTime(d, h, m), day, hour, minute);
    const hhmm = [hour, minute].map(x => String(x).padStart(2, "0")).join(":");
    await until("els.heroClock.textContent === " + JSON.stringify(hhmm));
    clocks.push(await inPage((idx, h, m) => {
      const days = [...document.querySelectorAll(".week-day")];
      const bounds = days[idx].getBoundingClientRect();
      const ticks = [...document.querySelectorAll(".week-axis span")];
      const tick = ticks.find(e => parseInt(e.textContent, 10) === h);
      const interval = ticks[1].offsetTop - ticks[0].offsetTop;
      const y = tick.parentElement.getBoundingClientRect().top + tick.offsetTop + interval * m / 60;
      const matches = (selector, line) => {
        const nodes = document.querySelectorAll(selector);
        if (nodes.length !== 1 || !nodes[0].checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const rect = nodes[0].getBoundingClientRect();
        const inColumn = rect.width > 0 && rect.left >= bounds.left - 3 && rect.right <= bounds.right + 3 &&
          Math.abs((rect.left + rect.right) / 2 - (bounds.left + bounds.right) / 2) <= 4;
        return inColumn && (line ? Math.abs(rect.top - y) <= 3 : rect.height >= interval);
      };
      return {
        monday: days[0].querySelector("small").textContent,
        today: days.filter(d => d.classList.contains("today")).map(d => d.querySelector("small").textContent),
        highlight: matches(".week-today-col", false), now: matches(".week-now-line", true)
      };
    }, column, hour, minute));
  }
  await checkClock(6, 8, 30, 1);
  await checkClock(6, 8, 45, 1);
  await checkClock(11, 9, 15, 6);
  await checkClock(12, 10, 30, 0);

  assert.deepEqual({ status, stat, notes, canDelete, deleted, remaining, fromThursday, draft, preserved, hitTargets, clocks }, {
    status: [["数学", "上课中"], ["美术", "下一节"]],
    stat: "2",
    notes: { count: "2 条", active: ["带画布", "带画笔"].sort(), inactive: true },
    canDelete: true, deleted: ["expired"], remaining: ["2 条", "2", "music", "带乐谱"],
    fromThursday: ["2026-01-08", "chem", ""],
    draft: ["2026-01-08", "music", "带乐谱"], preserved: ["2026-01-08", "music", "带乐谱"],
    hitTargets: [["物理", true], ["生物", true]].sort(),
    clocks: [[5, 6], [5, 6], [5, 11], [12, 12]].map(([monday, today]) => ({
      monday: "1/" + monday, today: ["1/" + today], highlight: true, now: true
    }))
  });
  assert.deepEqual([...errors, ...await read("qaErrors")], []);
  console.log("Manager passed:", JSON.stringify({
    electron: process.versions.electron, layouts, themes: backgrounds.size,
    chart: 7, mockOcr: recognitions.length, settingsWrites: settingsWrites.length, notifications
  }));
  win.destroy();
}

app.whenReady().then(testManager).then(() => app.exit(0)).catch(error => {
  console.error(error);
  app.exit(1);
});
