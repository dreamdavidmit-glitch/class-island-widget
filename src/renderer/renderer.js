const els = Object.fromEntries(
  [
    "widget", "island", "statusDot", "miniTitle", "miniTime", "activeCourse", "classRemaining",
    "classTrackFill", "classRoom", "classClock", "alertEyebrow", "alertCourse", "alertMeta", "alertLifeFill",
    "alertNote", "alertOpenBtn", "peekEyebrow", "peekCourse", "peekMeta", "noteBtn", "manageBtn",
    "hideBtn", "alertSound"
  ].map((id) => [id, document.querySelector(`#${id}`)])
);

let appData = null;
let visualMode = "idle";
let alertUntil = 0;
let alertTimer = null;
let hoverTimer = null;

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
  return findOccurrence(now)?.state === "current" ? "class" : "idle";
}

function changeMode(mode) {
  if (visualMode === mode) return;
  visualMode = mode;
  els.widget.dataset.mode = mode;
  window.classIsland.setWidgetMode(mode).catch(console.error);
}

function render() {
  if (!appData) return;
  const now = new Date();
  const occurrence = findOccurrence(now);
  const alertActive = Date.now() < alertUntil;
  if (!occurrence) {
    els.miniTitle.textContent = appData.courses.length ? "本周课程完成" : "Class Island";
    els.miniTime.textContent = appData.courses.length ? "DONE" : "待设置";
    els.peekEyebrow.textContent = "READY · 课程提醒";
    els.peekCourse.textContent = appData.courses.length ? "本周课程已结束" : "还没有导入课表";
    els.peekMeta.textContent = "双击灵动岛打开课表管理";
    els.widget.dataset.tone = "done";
    if (!alertActive && visualMode === "class") changeMode("idle");
    return;
  }

  const { course, start, end, state, offset } = occurrence;
  const room = course.room || "地点未填写";
  els.miniTitle.textContent = course.name;
  els.miniTime.textContent = state === "current" ? "上课中" : course.startTime;
  els.peekEyebrow.textContent = state === "current" ? "NOW · 正在上课" : "NEXT · 下一节";
  els.peekCourse.textContent = course.name;
  els.peekMeta.textContent = `${dayLabel(offset)} ${course.startTime}–${course.endTime} · ${room}`;
  if (state === "current") {
    const total = Math.max(1, end - start);
    const progress = Math.min(100, Math.max(0, ((now - start) / total) * 100));
    els.activeCourse.textContent = course.name;
    els.classRemaining.textContent = `剩余 ${formatRemaining(end - now)}`;
    els.classTrackFill.style.width = `${progress}%`;
    els.classRoom.textContent = room;
    els.classClock.textContent = `${course.startTime} — ${course.endTime}`;
    els.widget.dataset.tone = "current";
    if (!alertActive && visualMode !== "class") changeMode("class");
  } else {
    const minutes = Math.ceil((start - now) / 60_000);
    els.widget.dataset.tone = minutes <= 5 ? "urgent" : minutes <= 10 ? "soon" : "calm";
    if (!alertActive && visualMode === "class") changeMode("idle");
  }
}

function playAlertSound() {
  els.alertSound.currentTime = 0;
  els.alertSound.play().catch((error) => console.warn(`提示音播放失败：${error.message}`));
}

function showAlert(payload) {
  clearTimeout(alertTimer);
  const duration = Number(payload.durationMs) || 10_000;
  const course = payload.course || {};
  const notes = Array.isArray(payload.notes) ? payload.notes : [];
  els.alertEyebrow.textContent = `${payload.minutes} MINUTES · 课前提醒`;
  els.alertCourse.textContent = course.name || "课程提醒";
  els.alertMeta.textContent = `${course.startTime || "--:--"}${course.room ? ` · ${course.room}` : ""}`;
  els.alertNote.textContent = notes.length ? `备注：${notes.map((note) => note.content).join("；")}` : "准备好课本，按时到达教室";
  alertUntil = Date.now() + duration;
  els.alertLifeFill.style.animation = "none";
  void els.alertLifeFill.offsetWidth;
  els.alertLifeFill.style.animation = "";
  changeMode("alert");
  playAlertSound();
  alertTimer = setTimeout(() => {
    alertUntil = 0;
    changeMode(baseMode());
    render();
  }, duration);
}

els.island.addEventListener("mouseenter", () => {
  clearTimeout(hoverTimer);
  if (Date.now() >= alertUntil && baseMode() === "idle") changeMode("peek");
});
els.island.addEventListener("mouseleave", () => {
  if (Date.now() < alertUntil) return;
  hoverTimer = setTimeout(() => changeMode(baseMode()), 180);
});
els.island.addEventListener("dblclick", () => window.classIsland.openManager("schedule"));
els.manageBtn.addEventListener("click", () => window.classIsland.openManager("schedule"));
els.alertOpenBtn.addEventListener("click", () => window.classIsland.openManager("schedule"));
els.noteBtn.addEventListener("click", () => window.classIsland.openManager("notes"));
els.hideBtn.addEventListener("click", () => window.classIsland.hideWidget());

window.classIsland.onWidgetAlert(showAlert);
window.classIsland.onDataChanged((data) => { appData = data; render(); });
window.classIsland.getData().then((data) => { appData = data; render(); });
setInterval(render, 1000);
