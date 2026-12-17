const els = Object.fromEntries(
  [
    "widget", "island", "miniTitle", "miniTime", "activeCourse", "classRemaining",
    "classTrackFill", "classRoom", "classClock", "breakCourse", "breakMeta", "breakCountdown", "breakTrackFill",
    "alertEyebrow", "alertCourse", "alertMeta", "alertNote", "alertRingFill", "alertOpenBtn",
    "peekEyebrow", "peekCourse", "peekMeta", "noteBtn", "manageBtn", "hideBtn", "alertSound"
  ].map((id) => [id, document.querySelector(`#${id}`)])
);

const RING_CIRCUMFERENCE = 2 * Math.PI * 24;
const ACCENTS = ["blue", "violet", "teal", "amber", "rose"];
const SOUND_FILES = {
  "class-chime": "class-chime.wav",
  glass: "glass.wav",
  marimba: "marimba.wav",
  aurora: "aurora.wav"
};

if (window.classIsland.paddedWidget) document.body.classList.add("padded-window");

let appData = null;
let visualMode = "idle";
let hovered = false;
let alertState = null;
let hoverIntentTimer = null;
let collapseTimer = null;
let currentSound = "class-chime";

function parseOnDate(date, time) {
  const [hour, minute] = String(time).split(":").map(Number);
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function findOccurrence(now) {
  if (!appData?.courses?.length) return null;
  let current = null;
  const future = [];
  for (let offset = 0; offset < 8; offset += 1) {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    for (const course of appData.courses.filter((item) => item.dayOfWeek === date.getDay())) {
      const start = parseOnDate(date, course.startTime);
      const end = parseOnDate(date, course.endTime);
      const occurrence = { course, start, end, dateKey: dateKey(date), offset };
      if (offset === 0 && now >= start && now < end) current = occurrence;
      if (start > now) future.push(occurrence);
    }
    if (current) return { ...current, state: "current" };
  }
  future.sort((a, b) => a.start - b.start);
  return future[0] ? { ...future[0], state: "upcoming" } : null;
}

function findBreak(now) {
  if (!appData?.courses?.length) return null;
  const today = appData.courses.filter((course) => course.dayOfWeek === now.getDay());
  let prev = null;
  let next = null;
  for (const course of today) {
    const start = parseOnDate(now, course.startTime);
    const end = parseOnDate(now, course.endTime);
    if (end <= now && (!prev || end > prev.end)) prev = { course, start, end };
    if (start > now && (!next || start < next.start)) next = { course, start, end };
  }
  if (!prev || !next) return null;
  // Only show the break countdown between nearby classes (short break, not lunch or evening).
  if (next.start - prev.end > 60 * 60_000) return null;
  return { prev, next };
}

function formatRemaining(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function dayLabel(offset) {
  if (offset === 0) return "今天";
  if (offset === 1) return "明天";
  return `${offset} 天后`;
}

function baseMode(now = new Date()) {
  const occurrence = findOccurrence(now);
  if (occurrence?.state === "current") return "class";
  if (findBreak(now)) return "break";
  return "idle";
}

function changeMode(mode) {
  if (visualMode === mode) return;
  visualMode = mode;
  els.widget.dataset.mode = mode;
  window.classIsland.setWidgetMode(mode).catch(console.error);
}

function applyAppearance() {
  const settings = appData?.settings || {};
  const value = Number(settings.islandOpacity);
  const opacity = Number.isFinite(value) ? Math.min(1, Math.max(0.7, value)) : 0.94;
  document.documentElement.style.setProperty("--island-alpha", opacity.toFixed(2));
  const accent = ACCENTS.includes(settings.accent) ? settings.accent : "blue";
  if (document.documentElement.dataset.accent !== accent) document.documentElement.dataset.accent = accent;
  const sound = Object.hasOwn(SOUND_FILES, settings.alertSound) ? settings.alertSound : "class-chime";
  if (sound !== currentSound) {
    currentSound = sound;
    els.alertSound.src = `../../assets/sounds/${SOUND_FILES[sound]}`;
  }
}

function setText(element, value) {
  if (element && element.textContent !== value) element.textContent = value;
}

function setTone(value) {
  if (els.widget.dataset.tone !== value) els.widget.dataset.tone = value;
}

function render() {
  if (!appData) return;
  const now = new Date();
  const occurrence = findOccurrence(now);
  const alertActive = Boolean(alertState);
  const restoreMode = (target) => {
    if (!alertActive && visualMode !== "peek" && visualMode !== target) changeMode(target);
  };

  if (!occurrence) {
    setText(els.miniTitle, appData.courses.length ? "本周课程完成" : "Class Island");
    setText(els.miniTime, appData.courses.length ? "DONE" : "待设置");
    setText(els.peekEyebrow, "READY · 课程提醒");
    setText(els.peekCourse, appData.courses.length ? "本周课程已结束" : "还没有导入课表");
    setText(els.peekMeta, "双击灵动岛打开课表管理");
    setTone("done");
    restoreMode("idle");
    return;
  }

  const { course, start, end, state, offset } = occurrence;
  const room = course.room || "地点未填写";
  setText(els.miniTitle, course.name);
  setText(els.miniTime, state === "current" ? "上课中" : course.startTime);
  setText(els.peekEyebrow, state === "current" ? "NOW · 正在上课" : "NEXT · 下一节");
  setText(els.peekCourse, course.name);
  setText(els.peekMeta, `${dayLabel(offset)} ${course.startTime}–${course.endTime} · ${room}`);

  if (state === "current") {
    const total = Math.max(1, end - start);
    const progress = Math.min(100, Math.max(0, ((now - start) / total) * 100));
    setText(els.activeCourse, course.name);
    setText(els.classRemaining, `剩余 ${formatRemaining(end - now)}`);
    const width = `${progress.toFixed(1)}%`;
    if (els.classTrackFill.style.width !== width) els.classTrackFill.style.width = width;
    setText(els.classRoom, room);
    setText(els.classClock, `${course.startTime} — ${course.endTime}`);
    setTone("current");
    restoreMode("class");
    return;
  }

  const breakInfo = findBreak(now);
  if (breakInfo) {
    const nextCourse = breakInfo.next.course;
    const nextRoom = nextCourse.room || "地点未填写";
    const span = Math.max(1, breakInfo.next.start - breakInfo.prev.end);
    const progress = Math.min(100, Math.max(0, ((now - breakInfo.prev.end) / span) * 100));
    setText(els.breakCourse, nextCourse.name);
    setText(els.breakMeta, `${nextCourse.startTime} · ${nextRoom}`);
    setText(els.breakCountdown, formatRemaining(breakInfo.next.start - now));
    const width = `${progress.toFixed(1)}%`;
    if (els.breakTrackFill.style.width !== width) els.breakTrackFill.style.width = width;
    setTone("calm");
    restoreMode("break");
    return;
  }

  const minutes = Math.ceil((start - now) / 60_000);
  setTone(minutes <= 5 ? "urgent" : minutes <= 10 ? "soon" : "calm");
  restoreMode("idle");
}

function playAlertSound() {
  els.alertSound.currentTime = 0;
  els.alertSound.play().catch((error) => console.warn(`提示音播放失败：${error.message}`));
}

function renderAlertRing() {
  if (!alertState) return;
  const remaining = alertState.paused ? alertState.remainingMs : Math.max(0, alertState.endsAt - Date.now());
  const fraction = Math.min(1, Math.max(0, remaining / alertState.durationMs));
  els.alertRingFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
}

function alertTick() {
  if (!alertState) return;
  renderAlertRing();
  alertState.raf = requestAnimationFrame(alertTick);
}

function clearAlert() {
  if (!alertState) return;
  clearTimeout(alertState.timer);
  if (alertState.raf) cancelAnimationFrame(alertState.raf);
  alertState = null;
}

function finishAlert() {
  if (!alertState) return;
  clearAlert();
  els.alertRingFill.style.strokeDashoffset = "0";
  changeMode(baseMode());
  render();
}

function scheduleAlertEnd(delay) {
  if (!alertState) return;
  clearTimeout(alertState.timer);
  alertState.remainingMs = Math.max(0, delay);
  if (!alertState.paused) alertState.endsAt = Date.now() + delay;
  alertState.timer = setTimeout(finishAlert, Math.max(0, delay));
}

function pauseAlert() {
  if (!alertState || alertState.paused) return;
  alertState.remainingMs = Math.max(0, alertState.endsAt - Date.now());
  alertState.paused = true;
  clearTimeout(alertState.timer);
  alertState.timer = null;
}

function resumeAlert() {
  if (!alertState || !alertState.paused) return;
  alertState.paused = false;
  alertState.endsAt = Date.now() + alertState.remainingMs;
  alertState.timer = setTimeout(finishAlert, alertState.remainingMs);
}

function showAlert(payload) {
  clearAlert();
  const duration = Math.max(1000, Number(payload.durationMs) || 10_000);
  const course = payload.course || {};
  const notes = Array.isArray(payload.notes) ? payload.notes : [];
  els.alertEyebrow.textContent = `${payload.minutes} MINUTES · 课前提醒`;
  els.alertCourse.textContent = course.name || "课程提醒";
  els.alertMeta.textContent = `${course.startTime || "--:--"}${course.room ? ` · ${course.room}` : ""}`;
  els.alertNote.textContent = notes.length ? `备注：${notes.map((note) => note.content).join("；")}` : "准备好课本，按时到达教室";
  alertState = {
    durationMs: duration,
    remainingMs: duration,
    endsAt: Date.now() + duration,
    paused: false,
    timer: null,
    raf: null
  };
  els.alertRingFill.style.strokeDashoffset = "0";
  changeMode("alert");
  renderAlertRing();
  alertState.raf = requestAnimationFrame(alertTick);
  scheduleAlertEnd(duration);
  if (hovered) pauseAlert();
  playAlertSound();
}

function handleHover(next) {
  hovered = Boolean(next);
  clearTimeout(hoverIntentTimer);
  clearTimeout(collapseTimer);
  hoverIntentTimer = null;
  collapseTimer = null;
  if (alertState) {
    if (hovered) pauseAlert();
    else resumeAlert();
    return;
  }
  const peekable = visualMode === "idle" || visualMode === "class" || visualMode === "break";
  if (hovered) {
    if (peekable) {
      hoverIntentTimer = setTimeout(() => {
        hoverIntentTimer = null;
        if (hovered && !alertState && (visualMode === "idle" || visualMode === "class" || visualMode === "break")) {
          changeMode("peek");
        }
      }, 110);
    }
  } else if (visualMode === "peek") {
    collapseTimer = setTimeout(() => {
      collapseTimer = null;
      if (!hovered && !alertState && visualMode === "peek") changeMode(baseMode());
    }, 220);
  }
}

els.island.addEventListener("dblclick", () => window.classIsland.openManager("schedule"));
els.manageBtn.addEventListener("click", () => window.classIsland.openManager("schedule"));
els.alertOpenBtn.addEventListener("click", () => {
  window.classIsland.openManager("schedule");
  if (alertState) finishAlert();
});
els.noteBtn.addEventListener("click", () => window.classIsland.openManager("notes"));
els.hideBtn.addEventListener("click", () => window.classIsland.hideWidget());

window.classIsland.onWidgetAlert(showAlert);
window.classIsland.onWidgetHover?.(handleHover);
window.classIsland.onDataChanged((data) => {
  appData = data;
  applyAppearance();
  render();
});
window.classIsland.getData().then((data) => {
  appData = data;
  applyAppearance();
  render();
});
setInterval(render, 1000);
