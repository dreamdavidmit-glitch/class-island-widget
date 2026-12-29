const els = Object.fromEntries(
  Array.from(document.querySelectorAll("[id]"), (element) => [element.id, element])
);
const views = document.querySelectorAll("[data-view]");
const ACCENTS = ["blue", "violet", "teal", "amber", "rose"];
const SOUND_FILES = {
  "class-chime": "class-chime.wav",
  glass: "glass.wav",
  marimba: "marimba.wav",
  aurora: "aurora.wav"
};
const MINUTE = 60_000;

if (window.classIsland.paddedWidget) document.body.classList.add("padded-window");

let appData = null;
let visualMode = "idle";
let hovered = false;
let alertState = null;
let hoverTimer = null;
let renderTimer = null;
let currentSound = "class-chime";
const pendingAlerts = [];

function parseOnDate(date, time) {
  const [hour, minute] = time.split(":").map(Number);
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// One pass over the weekly schedule. Compute future dates by calendar day,
// not 24-hour increments, so a daylight-saving boundary keeps local times.
function findSchedule(now) {
  let current = null;
  let next = null;
  let previousEnd = null;
  for (const course of appData.courses) {
    let offset = (course.dayOfWeek - now.getDay() + 7) % 7;
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    let start = parseOnDate(date, course.startTime);
    if (offset === 0 && start <= now) {
      const end = parseOnDate(date, course.endTime);
      if (now < end && (!current || start < current.start)) current = { course, start, end, offset };
      if (end <= now && (!previousEnd || end > previousEnd)) previousEnd = end;
      offset = 7;
      date.setDate(date.getDate() + offset);
      start = parseOnDate(date, course.startTime);
    }
    if (!next || start < next.start) next = { course, start, offset };
  }
  const inBreak = !current && previousEnd && next?.offset === 0 && next.start - previousEnd <= 60 * MINUTE;
  return { current, next, previousEnd, mode: current ? "class" : inBreak ? "break" : "idle" };
}

function formatRemaining(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${minutes}:${rest}` : `${minutes}:${rest}`;
}

function dayLabel({ offset, start }) {
  if (offset === 0) return "今天";
  if (offset === 1) return "明天";
  return `${offset === 7 ? "下" : ""}周${"日一二三四五六"[start.getDay()]}`;
}

function changeMode(mode) {
  if (visualMode === mode) return;
  visualMode = mode;
  els.widget.dataset.mode = mode;
  for (const view of views) view.inert = view.dataset.view !== mode;
  window.classIsland.setWidgetMode(mode).catch(console.error);
}

function applyAppearance() {
  const settings = appData.settings || {};
  const value = Number(settings.islandOpacity);
  const opacity = Number.isFinite(value) ? Math.min(1, Math.max(0.7, value)) : 0.94;
  document.documentElement.style.setProperty("--island-alpha", opacity.toFixed(2));
  document.documentElement.dataset.accent = ACCENTS.includes(settings.accent) ? settings.accent : "blue";
  if (settings.soundEnabled === false) els.alertSound.pause();
  const sound = Object.hasOwn(SOUND_FILES, settings.alertSound) ? settings.alertSound : "class-chime";
  if (sound !== currentSound) {
    currentSound = sound;
    els.alertSound.src = `../../assets/sounds/${SOUND_FILES[sound]}`;
  }
}

function setText(element, value, tooltip = false) {
  if (element.textContent !== value) element.textContent = value;
  if (tooltip && element.title !== value) element.title = value;
}

function setProgress(fill, elapsed, duration) {
  const progress = Math.max(0, Math.min(100, (elapsed / Math.max(1, duration)) * 100));
  const width = `${progress.toFixed(1)}%`;
  if (fill.style.width === width) return;
  fill.style.width = width;
  fill.parentElement.setAttribute("aria-valuenow", String(Math.round(progress)));
}

function renderPeek(now, current, next) {
  const item = current || next;
  const { course } = item;
  const clock = `${course.startTime}–${course.endTime}`;
  const room = course.room || "地点未填写";
  const lead = current ? `上课中 · 剩余 ${formatRemaining(current.end - now)}`
    : next.offset === 0 ? `下一节 · 还有 ${formatRemaining(next.start - now)}` : `下一节 · ${dayLabel(next)}`;
  setText(els.peekEyebrow, lead);
  setText(els.peekCourse, course.name, true);
  setText(els.peekMeta, `${clock} · ${room}`, true);
  let detail = course.teacher || "";
  if (current && next) {
    const when = next.offset === 0 ? "" : `${dayLabel(next)} `;
    detail = `下一节 · ${when}${next.course.startTime} ${next.course.name}${next.course.room ? ` · ${next.course.room}` : ""}`;
  } else {
    const note = appData.notes?.find((entry) =>
      entry.courseId === course.id && entry.targetDate === dateKey(item.start) && !entry.deliveredAt);
    if (note) detail = `备注 · ${note.content}`;
  }
  setText(els.peekDetail, detail, true);
}

function render({ collapse = false } = {}) {
  if (!appData) return;
  clearTimeout(renderTimer);
  const now = new Date();
  const { current, next, previousEnd, mode } = findSchedule(now);
  if (!alertState && (collapse || visualMode !== "peek")) changeMode(mode);
  if (!next) {
    setText(els.miniTitle, "Class Island");
    setText(els.miniTime, "待设置");
    setText(els.peekEyebrow, "开始使用");
    setText(els.peekCourse, "还没有课程", true);
    setText(els.peekMeta, "打开课表管理，导入图片或直接添加。", true);
    setText(els.peekDetail, "", true);
    els.widget.dataset.tone = "done";
    return;
  }

  if (visualMode === "peek") renderPeek(now, current, next);
  const { course, start } = current || next;
  const room = course.room || "地点未填写";
  const minutes = Math.ceil((start - now) / MINUTE);
  const tone = current ? "current" : minutes <= 5 ? "urgent" : minutes <= 10 ? "soon" : "calm";
  if (els.widget.dataset.tone !== tone) els.widget.dataset.tone = tone;

  if (current) {
    setText(els.activeCourse, course.name, true);
    setText(els.classDigits, formatRemaining(current.end - now));
    setProgress(els.classTrackFill, now - start, current.end - start);
    setText(els.classRoom, room, true);
    setText(els.classClock, `${course.startTime} — ${course.endTime}`);
  } else if (mode === "break") {
    setText(els.breakCourse, course.name, true);
    setText(els.breakMeta, `${course.startTime} · ${room}`, true);
    setText(els.breakTeacher, course.teacher || "", true);
    setText(els.breakCountdown, formatRemaining(start - now));
    setProgress(els.breakTrackFill, now - previousEnd, start - previousEnd);
  } else {
    setText(els.miniTitle, course.name, true);
    setText(els.miniTime, next.offset ? `${dayLabel(next)} ${course.startTime}` : course.startTime);
  }

  // No work while hidden or during an alert. Idle times only change by minute.
  if (!document.hidden && !alertState) {
    const period = visualMode === "idle" ? MINUTE : 1000;
    renderTimer = setTimeout(render, period - (now.getTime() % period) + 10);
  }
}

// Hover pauses only the dismissal ring. The class still starts on wall time,
// so update the label at the next minute boundary even while the ring is held.
function updateAlertLead() {
  if (!alertState) return;
  clearTimeout(alertState.leadTimer);
  const left = alertState.startsAt - Date.now();
  const minutes = Math.max(0, Math.ceil(left / MINUTE));
  setText(els.alertEyebrow, minutes ? `${minutes} 分钟后上课` : "现在上课");
  if (left > 0) alertState.leadTimer = setTimeout(updateAlertLead, (left % MINUTE || MINUTE) + 10);
}

function setAlertPaused(paused) {
  if (!alertState || alertState.paused === paused) return;
  alertState.paused = paused;
  els.widget.toggleAttribute("data-paused", paused);
  if (paused) {
    clearTimeout(alertState.timer);
    alertState.remaining = Math.max(0, alertState.endsAt - performance.now());
    alertState.ring.pause();
  } else {
    alertState.endsAt = performance.now() + alertState.remaining;
    alertState.timer = setTimeout(finishAlert, alertState.remaining);
    alertState.ring.play();
  }
}

function finishAlert() {
  if (!alertState) return;
  clearTimeout(alertState.timer);
  clearTimeout(alertState.leadTimer);
  alertState.ring.cancel();
  els.alertSound.pause();
  els.widget.removeAttribute("data-paused");
  alertState = null;
  // Never leave alert mode in the middle of a batch: a hidden-start window
  // returns to the tray as soon as the last reminder is acknowledged.
  if (pendingAlerts.length) showNextAlert();
  else render({ collapse: true });
}

function showNextAlert() {
  if (!appData || alertState || !pendingAlerts.length) return;
  clearTimeout(hoverTimer);
  clearTimeout(renderTimer);
  const payload = pendingAlerts.shift();
  const duration = Math.max(1000, Number(payload.durationMs) || 10_000);
  const course = payload.course || {};
  const notes = Array.isArray(payload.notes) ? payload.notes.map((note) => note.content).filter(Boolean) : [];
  setText(els.alertCourse, course.name || "课程提醒", true);
  const clock = course.endTime ? `${course.startTime}–${course.endTime}` : course.startTime || "--:--";
  setText(els.alertMeta, [clock, course.room, course.teacher].filter(Boolean).join(" · "), true);
  setText(els.alertNote, notes.length ? `备注 · ${notes.join("；")}` : "", true);
  changeMode("alert");
  const ring = els.alertRingFill.animate(
    [{ strokeDashoffset: "0" }, { strokeDashoffset: String(2 * Math.PI * 24) }],
    { duration, fill: "forwards" }
  );
  alertState = {
    paused: false, remaining: duration, endsAt: performance.now() + duration,
    timer: setTimeout(finishAlert, duration), ring, startsAt: payload.startsAt, leadTimer: null
  };
  updateAlertLead();
  if (hovered) setAlertPaused(true);
  if (appData.settings?.soundEnabled !== false) {
    els.alertSound.currentTime = 0;
    els.alertSound.play().catch((error) => {
      if (error.name !== "AbortError") console.warn(`提示音播放失败：${error.message}`);
    });
  }
}

function handleHover(next) {
  hovered = Boolean(next);
  clearTimeout(hoverTimer);
  if (alertState) {
    setAlertPaused(hovered);
  } else if (hovered && visualMode !== "peek") {
    hoverTimer = setTimeout(() => {
      if (!appData || !hovered || alertState) return;
      changeMode("peek");
      render();
    }, 110);
  } else if (!hovered && visualMode === "peek") {
    hoverTimer = setTimeout(() => {
      if (!hovered && !alertState) render({ collapse: true });
    }, 220);
  }
}

function openSchedule() {
  window.classIsland.openManager("schedule").catch(console.error);
  if (alertState) finishAlert();
}

els.island.addEventListener("dblclick", (event) => {
  if (!event.target.closest("button")) openSchedule();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target === els.island) openSchedule();
  if (event.key !== "Escape") return;
  clearTimeout(hoverTimer);
  if (alertState) finishAlert();
  else render({ collapse: true });
});
els.manageBtn.addEventListener("click", openSchedule);
els.alertOpenBtn.addEventListener("click", openSchedule);
els.dismissBtn.addEventListener("click", finishAlert);
els.noteBtn.addEventListener("click", () => window.classIsland.openManager("notes").catch(console.error));
els.hideBtn.addEventListener("click", () => {
  handleHover(false);
  window.classIsland.hideWidget().catch(console.error);
});

function receiveData(data) {
  appData = data;
  applyAppearance();
  showNextAlert();
  render();
}

window.classIsland.onWidgetAlert((payload) => {
  // Capture the fallback start at arrival, not after a previous alert has closed.
  const start = payload.start == null ? NaN : new Date(payload.start).getTime();
  const startsAt = Number.isFinite(start) ? start : Date.now() + Math.max(0, Number(payload.minutes) || 0) * MINUTE;
  pendingAlerts.push({ ...payload, startsAt });
  showNextAlert();
});
window.classIsland.onWidgetHover?.(handleHover);
window.classIsland.onDataChanged(receiveData);
window.classIsland.getData().then((data) => {
  // A fresh data:changed event may already have arrived during startup.
  if (!appData) receiveData(data);
}).catch(console.error);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) handleHover(false);
  else updateAlertLead();
  render();
});
