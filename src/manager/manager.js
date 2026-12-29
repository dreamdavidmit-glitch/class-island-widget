const DAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const DAY_COLUMNS = [1, 2, 3, 4, 5, 6, 0];
const HOUR_HEIGHT = 52;
const COURSE_PALETTE = ["#0a84ff", "#30d158", "#ff9f0a", "#ff375f", "#bf5af2", "#5ac8fa", "#ffd60a"];
const SOUND_FILES = {
  "class-chime": "class-chime.wav",
  glass: "glass.wav",
  marimba: "marimba.wav",
  aurora: "aurora.wav"
};
const SOUND_LABELS = { "class-chime": "经典提示音", glass: "玻璃提示音", marimba: "木琴提示音", aurora: "极光提示音" };
const THEMES = ["light", "dark", "auto"];
const ACCENTS = ["blue", "violet", "teal", "amber", "rose"];
const SECTION_META = {
  today: {
    title: "今日概览",
    subtitle: ""
  },
  schedule: {
    title: "每周课表",
    subtitle: "列表编辑或周视图预览"
  },
  notes: {
    title: "课前备注",
    subtitle: "把要带的东西和待办事项记在具体课程上。"
  },
  settings: {
    title: "提醒设置",
    subtitle: "外观、声音、登录启动和快捷键"
  }
};
const FIELD_LABELS = {
  dayOfWeek: "星期",
  name: "课程名称",
  startTime: "开始时间",
  endTime: "结束时间",
  room: "教室",
  teacher: "教师"
};
const FIELD_PLACEHOLDERS = {
  name: "课程名称",
  room: "如 Room 306",
  teacher: "教师"
};

const els = Object.fromEntries(
  [
    "startupHint", "soundEnabled", "reminderPlan", "nextLabel", "importDetails", "resetCourses", "conflictBox",
    "pageTitle", "pageSubtitle", "todayChip", "nextClassName", "nextClassMeta", "nextCountdown",
    "saveState", "todaySection", "scheduleSection", "notesSection", "settingsSection", "chooseImageBtn", "imagePreview",
    "weekChart", "deskNoteTitle", "deskNoteBody", "timelineTitle", "openTimetable", "startManualBtn", "emptyHeading",
    "windowDrag", "todayHero", "heroKicker", "heroTitle", "heroMeta", "heroCountLabel", "heroCount",
    "heroProgressFill", "heroClock", "heroPrimaryBtn", "heroNoteBtn",
    "todayCount", "todaySummary", "todayList", "todayEmpty", "todayEmptyHint",
    "statCourses", "statHours", "statNotes", "weekProgressLabel", "weekProgressFill",
    "quickImportBtn", "quickNoteBtn", "quickTestBtn", "noteDateQuicks",
    "dropIcon", "imageName", "recognizeBtn", "progressText", "progressFill", "courseCount", "courseRows", "emptyCourses",
    "viewSeg", "viewListBtn", "viewGridBtn", "scheduleSummary", "listView", "weekView", "weekBoard", "weekEmpty",
    "warningBox", "addCourseBtn", "saveCoursesBtn", "rawDetails", "rawText", "noteDate", "noteCourse", "noteContent",
    "addNoteBtn", "noteCount", "noteList", "expiredNotes", "expiredNoteList", "expiredCount", "alwaysOnTop", "launchAtLogin", "alertSeconds", "alertSecondsValue",
    "islandOpacity", "islandOpacityValue", "themeSeg", "accentSwatches", "soundPicker",
    "previewIsland", "previewMeta",
    "testNotificationBtn", "saveSettingsBtn", "toggleWidgetShortcut", "openScheduleShortcut", "addNoteShortcut",
    "shortcutStatus", "toast"
  ].map((id) => [id, document.querySelector(`#${id}`)])
);

let appData = null;
let draftCourses = [];
let selectedImage = null;
let scheduleDirty = false;
let settingsDirty = false;
let settingsRevision = 0;
let addingNote = false;
let startupChanged = false;
let initialSection = "today";
let scheduleRevision = 0;
let toastTimer = null;
let shortcutDraft = {};
let recordingShortcut = null;
let currentView = "list";
let settingsDraft = { theme: "light", accent: "blue", alertSound: "class-chime" };
let previewAudio = null;
let todaySignature = "";
let selectedWeekday = null;

const shortcutButtons = {
  toggleWidget: els.toggleWidgetShortcut,
  openSchedule: els.openScheduleShortcut,
  addNote: els.addNoteShortcut
};

function randomId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function tomorrowKey() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return localKey(date);
}

function localKey(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toMinutes(time) {
  const [hours, minutes] = String(time || "").split(":").map(Number);
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0);
}

function setText(element, value) {
  if (element && element.textContent !== value) element.textContent = value;
}

function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, "0");
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

function friendlyRemaining(ms) {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
  }
  return `${minutes} 分钟`;
}

function showToast(message) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("show");
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2400);
}

function setDirty(value) {
  scheduleDirty = Boolean(value);
  scheduleRevision++;
  els.resetCourses.hidden = !scheduleDirty;
  updateScheduleSummary();
  refreshSaveState();
}

function refreshSaveState() {
  const dirty = scheduleDirty || settingsDirty;
  els.saveState.textContent = dirty ? (scheduleDirty && settingsDirty ? "课表和设置未保存" : scheduleDirty ? "课表未保存" : "设置未保存") : "已保存";
  els.saveState.classList.toggle("dirty", dirty);
}

function switchSection(section) {
  const safe = Object.hasOwn(SECTION_META, section) ? section : "today";
  initialSection = safe;
  document.body.dataset.section = safe;
  if (safe === "today") selectedWeekday = null;
  window.scrollTo(0, 0);
  document.querySelectorAll(".nav-button").forEach((button) => {
    const active = button.dataset.section === safe;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll(".section").forEach((item) => item.classList.remove("active"));
  document.querySelector(`#${safe}Section`).classList.add("active");
  els.pageTitle.textContent = SECTION_META[safe].title;
  els.pageSubtitle.textContent = SECTION_META[safe].subtitle;
  if (safe === "today") renderToday();
  if (safe === "notes") {
    renderNoteCourseOptions();
    renderNotes();
  }
  if (safe === "schedule" && currentView === "grid") renderWeekGrid();
}

function renderTodayChip() {
  const now = new Date();
  setText(els.heroClock, String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0"));
  const label = `${now.getMonth() + 1}月${now.getDate()}日 · ${DAY_NAMES[now.getDay()]}`;
  setText(els.todayChip, label);
}

function parseOnDate(date, time) {
  const [hour, minute] = String(time || "").split(":").map(Number);
  const result = new Date(date);
  result.setHours(Number.isFinite(hour) ? hour : 0, Number.isFinite(minute) ? minute : 0, 0, 0);
  return result;
}

function findNextCourse(now = new Date()) {
  if (!appData?.courses?.length) return null;
  for (let offset = 0; offset < 8; offset += 1) {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    const dayCourses = appData.courses
      .filter((course) => course.dayOfWeek === date.getDay())
      .map((course) => ({
        course,
        start: parseOnDate(date, course.startTime),
        end: parseOnDate(date, course.endTime)
      }))
      .sort((a, b) => a.start - b.start);
    for (const item of dayCourses) {
      if (offset === 0 && now >= item.start && now < item.end) return { ...item, offset, current: true };
      if (item.start > now) return { ...item, offset, current: false };
    }
  }
  return null;
}

function renderNextClass() {
  const now = new Date();
  const next = findNextCourse(now);
  setText(els.nextLabel, next?.current ? "当前课程" : "下一节课");
  if (!next) {
    const hasCourses = Boolean(appData?.courses?.length);
    els.nextClassName.textContent = hasCourses ? "本周课程已结束" : "还没有课程";
    els.nextClassMeta.textContent = hasCourses ? "新的一周会自动继续提醒" : "导入课表后自动显示";
    setText(els.nextCountdown, hasCourses ? "本周结束" : "待导入");
    return;
  }
  const { course, offset, current, start, end } = next;
  const day = offset === 0 ? "今天" : offset === 1 ? "明天" : `${offset} 天后`;
  const room = course.room || "地点未填写";
  setText(els.nextClassName, course.name || "未命名课程");
  setText(els.nextClassMeta, current
    ? `${course.endTime} 下课 · ${room}`
    : `${day} ${course.startTime} · ${room}`);
  if (current) setText(els.nextCountdown, `剩余 ${formatCountdown(end - now)}`);
  else if (offset === 0) setText(els.nextCountdown, `还有 ${friendlyRemaining(start - now)}`);
  else if (offset === 1) setText(els.nextCountdown, "明天");
  else setText(els.nextCountdown, `${offset} 天后`);
}

function findTodayBreak(now = new Date()) {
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
  if (next.start - prev.end > 60 * 60_000) return null;
  return { prev, next };
}

function jumpToCourse(courseId) {
  switchSection("schedule");
  setScheduleView("list");
  requestAnimationFrame(() => {
    const row = [...els.courseRows.children].find((item) => item.dataset.courseId === courseId);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    row.classList.add("row-flash");
    setTimeout(() => row.classList.remove("row-flash"), 1500);
  });
}

function renderToday() {
  if (!els.heroTitle || !appData) return;
  const now = new Date();
  const courses = appData.courses || [];
  const next = findNextCourse(now);
  const breakInfo = findTodayBreak(now);
  let kicker = "下一节";
  let title = "从第一节课开始";
  let meta = "导入课表截图，或手动添加第一节课。";
  let countLabel = "开始使用";
  let count = "";
  let progress = 0;
  let primaryAction = "import";

  if (!courses.length) {
    kicker = "欢迎使用 Class Island";
  } else if (next?.current) {
    const { course, start, end } = next;
    kicker = "上课中";
    title = course.name || "未命名课程";
    meta = `${course.startTime}–${course.endTime} · ${course.room || "地点未填写"}${course.teacher ? ` · ${course.teacher}` : ""}`;
    countLabel = "后下课";
    count = formatCountdown(end - now);
    progress = Math.min(100, Math.max(0, ((now - start) / Math.max(1, end - start)) * 100));
    primaryAction = "schedule";
  } else if (breakInfo) {
    const { course } = breakInfo.next;
    kicker = "课间休息";
    title = course.name || "下一节课";
    meta = `下一节 ${course.startTime} 开始 · ${course.room || "地点未填写"}${course.teacher ? ` · ${course.teacher}` : ""}`;
    countLabel = "后上课";
    count = formatCountdown(breakInfo.next.start - now);
    progress = Math.min(100, Math.max(0, ((now - breakInfo.prev.end) / Math.max(1, breakInfo.next.start - breakInfo.prev.end)) * 100));
    primaryAction = "schedule";
  } else if (next) {
    const { course, start, offset } = next;
    kicker = offset === 0 ? "下一节 · 今天" : offset === 1 ? "下一节 · 明天" : `下一节 · ${offset} 天后`;
    title = course.name || "未命名课程";
    meta = `${DAY_NAMES[start.getDay()]} ${course.startTime}–${course.endTime} · ${course.room || "地点未填写"}${course.teacher ? ` · ${course.teacher}` : ""}`;
    if (offset === 0) {
      countLabel = "后上课";
      count = formatCountdown(start - now);
    } else {
      countLabel = "开始";
      count = course.startTime;
    }
    primaryAction = "schedule";
  } else {
    kicker = "本周课程结束";
    title = "今天没有课了";
    meta = "新的一周会自动继续提醒，好好休息。";
    countLabel = "今日课程";
    count = "0 节";
    primaryAction = "schedule";
  }

  setText(els.heroKicker, kicker);
  els.heroNoteBtn.hidden = !courses.length;
  els.todaySection.classList.toggle("first-use", !courses.length);
  els.heroTitle.title = title;
  els.heroMeta.title = meta;
  setText(els.heroTitle, title);
  setText(els.heroMeta, meta);
  setText(els.heroCountLabel, countLabel);
  setText(els.heroCount, count);
  const width = `${progress.toFixed(1)}%`;
  if (els.heroProgressFill.style.width !== width) els.heroProgressFill.style.width = width;
  setText(els.heroPrimaryBtn, primaryAction === "import" ? "导入课表" : "查看课表");
  els.heroPrimaryBtn.dataset.action = primaryAction;
  els.todayHero.dataset.state = next?.current ? "current" : breakInfo ? "break" : courses.length && !next ? "done" : courses.length ? "upcoming" : "empty";

  const viewDay = selectedWeekday ?? now.getDay();
  const selectedDate = startOfWeek(now);
  selectedDate.setDate(selectedDate.getDate() + DAY_COLUMNS.indexOf(viewDay));
  const isToday = viewDay === now.getDay();
  const todayCourses = courses
    .filter((course) => course.dayOfWeek === viewDay)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const todayKey = localKey(selectedDate);
  const { active: pendingNotes, byId } = groupNotes();
  const stateCodes = todayCourses
    .map((course) => {
      const start = parseOnDate(selectedDate, course.startTime);
      const end = parseOnDate(selectedDate, course.endTime);
      return now >= end ? "d" : now >= start ? "c" : "u";
    })
    .join("");
  const signature = [
    todayKey, localKey(now), now.getHours(), now.getMinutes(),
    JSON.stringify(todayCourses),
    stateCodes,
    pendingNotes.map((note) => `${note.courseId}:${note.targetDate}:${note.content}`).join("|"),
    JSON.stringify(courses)
  ].join("#");
  if (signature === todaySignature) return;
  todaySignature = signature;

  setText(els.timelineTitle, isToday ? "今日课程" : DAY_NAMES[viewDay] + "课程");
  setText(els.emptyHeading, courses.length ? (isToday ? "今天没有课" : "这天没有课") : "准备好你的第一周");
  setText(els.todayCount, `${todayCourses.length} 节`);
  const todayMinutes = todayCourses.reduce(
    (sum, course) => sum + Math.max(0, toMinutes(course.endTime) - toMinutes(course.startTime)),
    0
  );
  setText(
    els.todaySummary,
    todayCourses.length ? `共 ${Math.round((todayMinutes / 60) * 10) / 10} 小时` : ""
  );
  els.todayList.replaceChildren();
  els.todayEmpty.hidden = todayCourses.length > 0;
  if (!todayCourses.length) {
    setText(els.todayEmptyHint, courses.length ? "点击右侧的日期，查看本周其他课程" : "无需账号，导入和识别都在本机完成。");
  } else {
    const upcomingId = isToday ? todayCourses.find(c => parseOnDate(now, c.startTime) > now)?.id : null;
    for (const course of todayCourses) {
      const start = parseOnDate(selectedDate, course.startTime);
      const end = parseOnDate(selectedDate, course.endTime);
      let state = "upcoming";
      let tag = "待上课";
      if (now >= end) {
        state = "done";
        tag = "已结束";
      } else if (now >= start) {
        state = "current";
        tag = "上课中";
      } else if (upcomingId && course.id === upcomingId) {
        state = "next";
        tag = "下一节";
      }
      const row = document.createElement("div");
      row.className = "today-row";
      const item = document.createElement("div");
      row.append(item);
      item.className = `today-item state-${state}`;
      item.setAttribute("role", "button");
      item.tabIndex = 0;
      const courseColor = /^#[0-9a-fA-F]{6}$/.test(course.color || "") ? course.color : "#0a84ff";
      item.style.setProperty("--course-color", courseColor);
      const rail = document.createElement("span");
      rail.className = "today-rail";
      const time = document.createElement("span");
      time.className = "today-time";
      const startLabel = document.createElement("strong");
      startLabel.textContent = course.startTime;
      const endLabel = document.createElement("small");
      endLabel.textContent = course.endTime;
      time.append(startLabel, endLabel);
      const body = document.createElement("span");
      body.className = "today-body";
      const name = document.createElement("strong");
      name.textContent = course.name || "未命名课程";
      const sub = document.createElement("small");
      sub.textContent = `${course.room || "地点未填写"}${course.teacher ? ` · ${course.teacher}` : ""}`;
      body.append(name, sub);
      const notes = pendingNotes.filter(note => note.courseId === course.id && note.targetDate === todayKey);
      if (notes.length) {
        const contents = notes.map(note => note.content).join("；");
        item.title = contents;
        item.setAttribute("aria-label", `${course.startTime} ${course.name} · ${tag} · 备注：${contents}`);
        const noteLine = document.createElement("span");
        noteLine.className = "today-note";
        noteLine.textContent = "备注：" + contents;
        body.append(noteLine);
        const show = document.createElement("button");
        show.type = "button";
        show.className = "open-notes";
        show.title = contents;
        show.setAttribute("aria-label", `查看 ${course.name} 的 ${notes.length} 条备注`);
        show.innerHTML = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2.5h12a1 1 0 0 1 1 1V13l-4.5 4.5H4a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z"/><path d="M12 17v-4.5h4.5M6.5 6.5h7m-7 3.2h4"/></svg>';
        if (notes.length > 1) show.append(String(notes.length));
        show.addEventListener("click", () => openCourseNotes(todayKey, course.id));
        row.append(show);
      }
      const badge = document.createElement("span");
      badge.className = "today-tag";
      badge.textContent = tag;
      item.append(time, rail, body, badge);
      item.addEventListener("click", () => jumpToCourse(course.id));
      item.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          jumpToCourse(course.id);
        }
      });
      els.todayList.append(row);
    }
  }

  const totalMinutes = courses.reduce(
    (sum, course) => sum + Math.max(0, toMinutes(course.endTime) - toMinutes(course.startTime)),
    0
  );
  setText(els.statCourses, String(courses.length));
  setText(els.statHours, String(Math.round((totalMinutes / 60) * 10) / 10));
  setText(els.statNotes, String(pendingNotes.length));

  const note = pendingNotes[0];
  const linked = note && byId.get(note.courseId);
  setText(els.deskNoteTitle, linked ? (note.targetDate === localKey(now) ? "今天" : note.targetDate.slice(5)) +
    " · " + linked.name : "写一条备注");
  setText(els.deskNoteBody, note?.content || "要带的课本、作业或实验器材");
  const monday = startOfWeek(now);
  const counts = DAY_COLUMNS.map((day) => courses.filter((c) => c.dayOfWeek === day).length);
  const maxCount = Math.max(1, ...counts);
  const focusedDay = document.activeElement?.dataset?.weekday;
  els.weekChart.replaceChildren();
  let weekTotal = 0;
  let weekDone = 0;
  for (let index = 0; index < 7; index += 1) {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const day = date.getDay();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chart-day";
    button.dataset.weekday = day;
    button.setAttribute("aria-pressed", String(day === viewDay));
    button.title = DAY_NAMES[day] + " · " + counts[index] + " 节";
    button.setAttribute("aria-label", button.title);
    const bar = document.createElement("i");
    bar.style.setProperty("--level", (counts[index] * 100 / maxCount) + "%");
    button.append(bar, DAY_NAMES[day].slice(1));
    button.addEventListener("click", () => {
      selectedWeekday = day === now.getDay() ? null : day;
      renderToday();
    });
    els.weekChart.append(button);
    if (String(day) === focusedDay) button.focus({ preventScroll: true });
    const finished = courses.filter((course) => course.dayOfWeek === day && parseOnDate(date, course.endTime) <= now).length;
    weekTotal += counts[index];
    weekDone += finished;
    button.title += "（已上 " + finished + " 节）";
    bar.style.setProperty("--finished", (counts[index] ? 100 * finished / counts[index] : 0) + "%");
  }
  setText(els.weekProgressLabel, `已上 ${weekDone} / ${weekTotal} 节`);
  els.weekProgressFill.style.width = `${weekTotal ? Math.round((weekDone / weekTotal) * 100) : 0}%`;
}

/* ---------- theme / appearance ---------- */

function resolvedTheme(theme) {
  if (theme === "dark" || theme === "light") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemePreview(theme, accent) {
  document.documentElement.dataset.theme = resolvedTheme(theme);
  document.documentElement.dataset.accent = ACCENTS.includes(accent) ? accent : "blue";
}

function updatePreview() {
  if (!els.previewIsland) return;
  const opacity = Math.min(100, Math.max(70, Number(els.islandOpacity.value) || 94)) / 100;
  els.previewIsland.style.setProperty("--preview-alpha", opacity.toFixed(2));
  const seconds = els.alertSeconds.value || "10";
  const lead = Number(els.reminderPlan.value.split(",")[0]);
  setText(els.previewIsland.querySelector(".preview-eyebrow"), lead ? lead + " 分钟后上课" : "现在上课");
  els.previewMeta.textContent = `停留 ${seconds} 秒 · 悬停暂停`;
}

function syncSettingsControls() {
  document.querySelectorAll("#themeSeg .seg-btn").forEach((button) => {
    const active = button.dataset.theme === settingsDraft.theme;
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", String(active));
  });
  document.querySelectorAll("#accentSwatches .swatch").forEach((button) => {
    const active = button.dataset.accent === settingsDraft.accent;
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", String(active));
  });
  document.querySelectorAll("#soundPicker .sound-pill").forEach((button) => {
    const active = button.dataset.sound === settingsDraft.alertSound;
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", String(active));
  });
  updatePreview();
}

function playPreviewSound(sound) {
  const file = SOUND_FILES[sound];
  if (!file) return;
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
  previewAudio = new Audio(`../../assets/sounds/${file}`);
  previewAudio.volume = 0.9;
  previewAudio.play().catch((error) => console.warn("试听失败", error));
}

/* ---------- schedule list ---------- */

function makeInput(value, type = "text") {
  const input = document.createElement("input");
  input.type = type;
  input.value = value || "";
  return input;
}

function updateScheduleSummary() {
  const minutes = draftCourses.reduce(
    (sum, course) => sum + Math.max(0, toMinutes(course.endTime) - toMinutes(course.startTime)),
    0
  );
  const hours = Math.round((minutes / 60) * 10) / 10;
  els.scheduleSummary.textContent = draftCourses.length
    ? `共 ${draftCourses.length} 节 · 每周 ${hours} 小时`
    : "共 0 节";
  const sorted = draftCourses.filter((c) => c.endTime > c.startTime)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
  const clash = sorted.findIndex((c, i) => i && c.dayOfWeek === sorted[i - 1].dayOfWeek &&
    c.startTime < sorted[i - 1].endTime);
  els.conflictBox.hidden = clash < 0;
  if (clash >= 0) {
    const a = sorted[clash - 1], b = sorted[clash];
    els.conflictBox.textContent = DAY_NAMES[b.dayOfWeek] + " " + b.startTime + " 时间重叠：" +
      (a.name || "未命名课程") + " 与 " + (b.name || "未命名课程") + "。请核对后保存。";
  }
}

function renderCourses() {
  els.courseRows.replaceChildren();
  els.emptyCourses.hidden = draftCourses.length > 0;
  els.courseCount.textContent = `${draftCourses.length} 节`;
  draftCourses.forEach((course, index) => {
    const row = document.createElement("tr");
    row.dataset.courseId = course.id;
    const daySelect = document.createElement("select");
    DAY_NAMES.forEach((name, day) => {
      const option = document.createElement("option");
      option.value = String(day);
      option.textContent = name;
      option.selected = day === Number(course.dayOfWeek);
      daySelect.append(option);
    });
    const dayCell = document.createElement("td");
    const dayInner = document.createElement("div");
    dayInner.className = "day-cell-inner";
    const colorDot = document.createElement("button");
    colorDot.type = "button";
    colorDot.className = "color-dot";
    colorDot.title = "切换课程颜色";
    colorDot.setAttribute("aria-label", `切换第 ${index + 1} 行课程颜色`);
    colorDot.style.setProperty("--dot", course.color || "#0a84ff");
    colorDot.addEventListener("click", () => {
      const current = String(draftCourses[index].color || "").toLowerCase();
      const at = COURSE_PALETTE.findIndex((color) => color.toLowerCase() === current);
      const nextColor = COURSE_PALETTE[(at + 1 + COURSE_PALETTE.length) % COURSE_PALETTE.length];
      draftCourses[index].color = nextColor;
      colorDot.style.setProperty("--dot", nextColor);
      setDirty(true);
      if (currentView === "grid") renderWeekGrid();
    });
    daySelect.setAttribute("aria-label", `星期 第 ${index + 1} 行`);
    daySelect.addEventListener("input", () => {
      draftCourses[index].dayOfWeek = Number(daySelect.value);
      setDirty(true);
      if (currentView === "grid") renderWeekGrid();
    });
    dayInner.append(colorDot, daySelect);
    dayCell.append(dayInner);
    row.append(dayCell);
    appendCell(row, makeInput(course.name), String, "name", index);
    appendCell(row, makeInput(course.startTime, "time"), String, "startTime", index);
    appendCell(row, makeInput(course.endTime, "time"), String, "endTime", index);
    appendCell(row, makeInput(course.room), String, "room", index);
    appendCell(row, makeInput(course.teacher), String, "teacher", index);
    const actionCell = document.createElement("td");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-row";
    remove.textContent = "×";
    remove.title = "删除课程";
    remove.setAttribute("aria-label", "删除第 " + (index + 1) + " 行课程");
    remove.addEventListener("click", () => {
      draftCourses.splice(index, 1);
      setDirty(true);
      renderCourses();
    });
    actionCell.append(remove);
    row.append(actionCell);
    els.courseRows.append(row);
  });
  updateScheduleSummary();
  if (currentView === "grid") renderWeekGrid();
}

function appendCell(row, control, transform, field, index) {
  const cell = document.createElement("td");
  control.title = control.value;
  control.setAttribute("aria-label", `${FIELD_LABELS[field] || field} 第 ${index + 1} 行`);
  if (control.tagName === "INPUT" && FIELD_PLACEHOLDERS[field]) control.placeholder = FIELD_PLACEHOLDERS[field];
  control.addEventListener("input", () => {
    control.title = control.value;
    draftCourses[index][field] = transform(control.value);
    setDirty(true);
    if (currentView === "grid") renderWeekGrid();
  });
  cell.append(control);
  row.append(cell);
}

function addCourse() {
  setScheduleView("list");
  draftCourses.push({
    id: randomId("course"), dayOfWeek: draftCourses.at(-1)?.dayOfWeek ?? new Date().getDay(), name: "", startTime: "08:00", endTime: "08:45", room: "", teacher: "", color: "#0a84ff", source: "manual"
  });
  setDirty(true);
  renderCourses();
  requestAnimationFrame(() => els.courseRows.lastElementChild?.querySelectorAll("input")[0]?.focus());
}

function validateCourses() {
  for (const [index, course] of draftCourses.entries()) {
    if (!course.name.trim()) return `第 ${index + 1} 行还没有课程名称。`;
    if (!/^\d{2}:\d{2}$/.test(course.startTime) || !/^\d{2}:\d{2}$/.test(course.endTime)) return `第 ${index + 1} 行时间格式不正确。`;
    if (course.endTime <= course.startTime) return `第 ${index + 1} 行结束时间必须晚于开始时间。`;
  }
  return null;
}

async function saveCourses() {
  const error = validateCourses();
  if (error) return showToast(error);
  if (!draftCourses.length && appData.courses.length && !confirm("保存后将清空正式课表，确定继续？")) return;
  const revision = scheduleRevision;
  els.saveCoursesBtn.disabled = true;
  try {
    appData = await window.classIsland.saveCourses(draftCourses);
  } finally {
    els.saveCoursesBtn.disabled = false;
  }
  if (scheduleRevision !== revision) return showToast("已保存上一版，请保存刚刚的新修改。");
  els.warningBox.hidden = true;
  els.importDetails.open = !appData.courses.length;
  draftCourses = appData.courses.map((course) => ({ ...course }));
  setDirty(false);
  renderCourses();
  renderNotes();
  renderNextClass();
  showToast("正式课表已保存，悬浮组件已同步。");
}

/* ---------- timetable views ---------- */

function setScheduleView(view) {
  currentView = view === "grid" ? "grid" : "list";
  els.listView.hidden = currentView !== "list";
  els.weekView.hidden = currentView !== "grid";
  els.viewListBtn.classList.toggle("active", currentView === "list");
  els.viewGridBtn.classList.toggle("active", currentView === "grid");
  els.viewListBtn.setAttribute("aria-selected", String(currentView === "list"));
  els.viewGridBtn.setAttribute("aria-selected", String(currentView === "grid"));
  if (currentView === "grid") renderWeekGrid();
}

function startOfWeek(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function focusCourseRow(courseId) {
  setScheduleView("list");
  requestAnimationFrame(() => {
    const index = draftCourses.findIndex((course) => course.id === courseId);
    const row = els.courseRows.children[index];
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    row.classList.add("row-flash");
    setTimeout(() => row.classList.remove("row-flash"), 1500);
  });
}

// Share a column only if the painted rectangles do not intersect. A five-minute
// lesson still needs a usable hit area. Separate clusters reclaim the full width.
function weekLayout(courses, startHour, height) {
  const slots = new Map();
  for (const day of DAY_COLUMNS) {
    const rows = courses.filter(course => Number(course.dayOfWeek) === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || b.endTime.localeCompare(a.endTime));
    let ends = [];
    let cluster = [];
    for (const course of rows) {
      const start = toMinutes(course.startTime);
      const top = Math.min(height - 26, (start / 60 - startHour) * HOUR_HEIGHT + 2);
      const size = Math.min(height - top, Math.max(26, (toMinutes(course.endTime) - start) * HOUR_HEIGHT / 60 - 4));
      if (ends.every(end => end <= top)) {
        ends = [];
        cluster = [];
      }
      const free = ends.findIndex(end => end <= top);
      const lane = free < 0 ? ends.length : free;
      ends[lane] = top + size;
      const slot = { top, size, lane, count: ends.length };
      slots.set(course, slot);
      cluster.push(slot);
      if (free < 0) for (const member of cluster) member.count = ends.length;
    }
  }
  return slots;
}

function updateWeekClock(now) {
  const board = els.weekBoard;
  if (board.hidden) return;
  const stamp = localKey(now) + ":" + now.getHours() + ":" + now.getMinutes();
  if (stamp === board.dataset.stamp) return;
  board.dataset.stamp = stamp;
  const { firstHour, lastHour } = board.dataset;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const offset = (minutes / 60 - Number(firstHour)) * HOUR_HEIGHT;
  const visible = offset >= 0 && minutes < Number(lastHour) * 60;
  const line = board.querySelector(".week-now-line");
  line.hidden = !visible;
  const label = board.querySelector(".week-now-label");
  label.hidden = !visible;
  line.style.top = label.style.top = offset + "px";
  label.textContent = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  for (const tick of board.querySelectorAll(".week-axis [data-hour]")) {
    tick.style.visibility = visible && Math.abs(Number(tick.dataset.hour) * 60 - minutes) < 18 ? "hidden" : "";
  }
  for (const block of board.querySelectorAll(".week-block")) {
    const current = Number(block.dataset.day) === now.getDay() &&
      Number(block.dataset.from) <= minutes && minutes < Number(block.dataset.until);
    if (current) {
      const from = Number(block.dataset.from);
      const until = Number(block.dataset.until);
      block.style.setProperty("--elapsed", (minutes - from) * 100 / (until - from) + "%");
      block.setAttribute("aria-current", "time");
    } else {
      block.removeAttribute("aria-current");
      block.style.removeProperty("--elapsed");
    }
  }
}

function renderWeekGrid() {
  const { scrollLeft, scrollTop } = els.weekView;
  const previous = document.activeElement?.dataset?.gridCourse;
  const now = new Date();
  els.weekBoard.dataset.date = localKey(now);
  delete els.weekBoard.dataset.stamp;
  els.weekBoard.replaceChildren();
  const courses = draftCourses.filter(
    (course) =>
      course.name &&
      /^\d{2}:\d{2}$/.test(course.startTime) &&
      /^\d{2}:\d{2}$/.test(course.endTime) &&
      toMinutes(course.endTime) > toMinutes(course.startTime)
  );
  els.weekEmpty.hidden = courses.length > 0;
  els.weekBoard.hidden = courses.length === 0;
  if (!courses.length) return;

  const starts = courses.map((course) => toMinutes(course.startTime));
  const ends = courses.map((course) => toMinutes(course.endTime));
  const startHour = Math.max(0, Math.min(8, Math.floor(Math.min(...starts) / 60)));
  const endHour = Math.min(24, Math.max(startHour + 6, Math.ceil(Math.max(...ends) / 60)));
  const height = (endHour - startHour) * HOUR_HEIGHT;
  const monday = startOfWeek(now);
  const todayKey = localKey(now);
  const slots = weekLayout(courses, startHour, height);
  const lanes = Math.max(1, ...Array.from(slots.values(), slot => slot.count));
  els.weekBoard.style.minWidth = Math.max(660, 52 + 7 * 48 * lanes) + "px";
  els.weekBoard.dataset.firstHour = startHour;
  els.weekBoard.dataset.lastHour = endHour;

  const head = document.createElement("div");
  head.className = "week-head";
  const corner = document.createElement("span");
  corner.className = "week-corner";
  corner.textContent = "时间";
  head.append(corner);
  DAY_COLUMNS.forEach((dayOfWeek, column) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + column);
    const cell = document.createElement("span");
    cell.className = "week-day";
    if (localKey(date) === todayKey) cell.classList.add("today");
    const name = document.createElement("strong");
    name.textContent = DAY_NAMES[dayOfWeek];
    const dayNumber = document.createElement("small");
    dayNumber.textContent = `${date.getMonth() + 1}/${date.getDate()}`;
    cell.append(name, dayNumber);
    head.append(cell);
  });

  const chart = document.createElement("div");
  chart.className = "week-chart";
  chart.style.height = `${height}px`;
  chart.style.setProperty("--hour-height", `${HOUR_HEIGHT}px`);

  const axis = document.createElement("div");
  axis.className = "week-axis";
  for (let hour = startHour; hour <= endHour; hour += 1) {
    const tick = document.createElement("span");
    tick.textContent = `${String(hour).padStart(2, "0")}:00`;
    tick.dataset.hour = hour;
    tick.style.top = `${(hour - startHour) * HOUR_HEIGHT}px`;
    axis.append(tick);
  }

  const layer = document.createElement("div");
  layer.className = "week-layer";
  const marker = document.createElement("div");
  marker.className = "week-today-col";
  marker.style.left = DAY_COLUMNS.indexOf(now.getDay()) * 100 / 7 + "%";
  marker.style.width = 100 / 7 + "%";
  const line = document.createElement("div");
  line.className = "week-now-line";
  marker.append(line);
  layer.append(marker);
  const label = document.createElement("time");
  label.className = "week-now-label";
  axis.append(label);
  courses.forEach((course) => {
    const column = DAY_COLUMNS.indexOf(Number(course.dayOfWeek));
    if (column < 0) return;
    const startMinutes = toMinutes(course.startTime);
    const endMinutes = toMinutes(course.endTime);
    const block = document.createElement("button");
    block.type = "button";
    block.className = "week-block";
    const { top, size, lane, count } = slots.get(course);
    block.classList.toggle("two-lines", size >= 46);
    block.classList.toggle("compact", size < 38);
    block.classList.toggle("split", count > 1);
    block.dataset.gridCourse = course.id;
    block.dataset.day = course.dayOfWeek;
    block.dataset.from = startMinutes;
    block.dataset.until = endMinutes;
    const color = /^#[0-9a-fA-F]{6}$/.test(course.color || "") ? course.color : "#0a84ff";
    block.style.setProperty("--course-color", color);
    block.style.left = `calc(${(column + lane / count) * 100 / 7}% + 3px)`;
    block.style.width = `calc(${100 / (7 * count)}% - 6px)`;
    block.style.top = top + "px";
    block.style.height = size + "px";
    const title = document.createElement("strong");
    title.textContent = course.name;
    const meta = document.createElement("small");
    meta.textContent = `${course.startTime} · ${course.room || "地点未填写"}`;
    block.append(title, meta);
    block.title = `${DAY_NAMES[course.dayOfWeek]} ${course.startTime}–${course.endTime} ${course.name}${course.room ? ` · ${course.room}` : ""}`;
    block.setAttribute("aria-label", block.title);
    block.addEventListener("click", () => focusCourseRow(course.id));
    layer.append(block);
  });

  chart.append(axis, layer);
  els.weekBoard.append(head, chart);
  els.weekBoard.style.setProperty("--hour-height", `${HOUR_HEIGHT}px`);
  updateWeekClock(now);
  if (previous) {
    const focused = Array.from(layer.children).find(node => node.dataset.gridCourse === previous);
    focused?.focus({ preventScroll: true });
  }
  els.weekView.scrollLeft = scrollLeft;
  els.weekView.scrollTop = scrollTop;
}

/* ---------- image recognition ---------- */

async function chooseImage() {
  const image = await window.classIsland.chooseImage();
  if (!image) return;
  selectedImage = image;
  els.imagePreview.src = image.previewUrl;
  els.imagePreview.hidden = false;
  els.dropIcon.hidden = true;
  els.imageName.textContent = image.name;
  els.recognizeBtn.disabled = false;
  els.progressText.textContent = "图片已就绪";
  els.progressFill.style.width = "0%";
}

async function recognizeImage() {
  if (!selectedImage) return;
  els.recognizeBtn.disabled = true;
  els.chooseImageBtn.disabled = true;
  els.recognizeBtn.textContent = "识别中…";
  try {
    const result = await window.classIsland.recognizeImage(selectedImage.path);
    els.warningBox.hidden = !result.warnings?.length;
    els.warningBox.textContent = (result.warnings || []).join(" ");
    els.rawDetails.hidden = false;
    els.rawText.textContent = result.rawText || "（没有识别出文字）";
    if (!result.courses.length) return showToast("没有识别到课程，原课表已保留。");
    if (draftCourses.length && !confirm("识别到 " + result.courses.length + " 节课，替换当前草稿？未保存的编辑会丢失，正式课表不变。")) return;
    const matched = new Set();
    draftCourses = result.courses.map((course) => {
      const match = appData.courses.find((c) => !matched.has(c.id) && c.dayOfWeek === course.dayOfWeek &&
        c.name === course.name && c.startTime === course.startTime);
      if (match) matched.add(match.id);
      return match ? { ...course, id: match.id, color: match.color } : { ...course };
    });
    setDirty(true);
    setScheduleView("list");
    renderCourses();
    els.listView.scrollIntoView({ block: "center" });
    showToast(`识别完成，得到 ${draftCourses.length} 节候选课程，请校对后保存。`);
  } catch (error) {
    showToast(`识别失败：${error.message}`);
    els.progressText.textContent = "识别失败";
  } finally {
    els.recognizeBtn.disabled = false;
    els.chooseImageBtn.disabled = false;
    els.recognizeBtn.textContent = "重新识别";
  }
}

function syncDateQuickChips() {
  if (!els.noteDateQuicks) return;
  const selected = els.noteDate.value;
  document.querySelectorAll("#noteDateQuicks .date-chip-btn").forEach((button) => {
    const date = new Date();
    date.setDate(date.getDate() + Number(button.dataset.days || 0));
    button.classList.toggle("active", localKey(date) === selected);
  });
}

function progressLabel(status) {
  const labels = {
    "loading tesseract core": "加载本地识别引擎",
    "initializing tesseract": "初始化识别引擎",
    "loading language traineddata": "加载中英文模型",
    "initializing api": "准备文字分析",
    "recognizing text": "正在识别课表文字",
    recognizing: "正在分析图片",
    done: "识别完成"
  };
  return labels[status] || "正在本地识别";
}

/* ---------- notes ---------- */

function noteAvailable(course, dateKey) {
  const lead = Number((appData.settings.reminderPlan || "10,5").split(",").at(-1));
  const date = new Date(dateKey + "T12:00:00");
  return date.getDay() === course.dayOfWeek && parseOnDate(date, course.startTime) - lead * 60_000 > Date.now();
}

function groupNotes() {
  const byId = new Map((appData?.courses || []).map(course => [course.id, course]));
  const active = [];
  const expired = [];
  for (const note of appData?.notes || []) {
    if (note.deliveredAt) continue;
    const course = byId.get(note.courseId);
    const available = course && noteAvailable(course, note.targetDate);
    (available ? active : expired).push(note);
  }
  active.sort((a, b) => a.targetDate.localeCompare(b.targetDate) ||
    byId.get(a.courseId).startTime.localeCompare(byId.get(b.courseId).startTime));
  expired.sort((a, b) => b.targetDate.localeCompare(a.targetDate));
  return { byId, active, expired };
}

function openCourseNotes(date, id) {
  const draft = Boolean(els.noteContent.value.trim());
  if (!draft) els.noteDate.value = date;
  switchSection("notes");
  if (!draft) {
    els.noteCourse.value = id;
    els.addNoteBtn.disabled = addingNote || !els.noteCourse.value;
  }
  const matches = Array.from(els.noteList.children).filter(item =>
    item.dataset.course === id && item.dataset.date === date);
  for (const item of matches) item.classList.add("note-highlight");
  matches[0]?.focus({ preventScroll: true });
  matches[0]?.scrollIntoView({ block: "nearest" });
  if (draft) showToast("已保留正在编辑的备注和原课程。");
}

function renderNoteCourseOptions() {
  const previous = els.noteCourse.value;
  syncDateQuickChips();
  const courses = (appData?.courses || []).filter(course => noteAvailable(course, els.noteDate.value))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  els.noteCourse.replaceChildren();
  if (!courses.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "当天没有可提醒的课程";
    els.noteCourse.append(option);
    els.addNoteBtn.disabled = true;
    return;
  }
  if (els.noteContent.value.trim() && !courses.some((c) => c.id === previous)) {
    const placeholder = new Option("请重新选择课程", "", true, true);
    placeholder.disabled = true;
    els.noteCourse.append(placeholder);
  }
  for (const course of courses) {
    const option = document.createElement("option");
    option.value = course.id;
    option.textContent = `${course.startTime} · ${course.name}${course.room ? ` · ${course.room}` : ""}`;
    option.selected = course.id === previous;
    els.noteCourse.append(option);
  }
  els.addNoteBtn.disabled = addingNote || !els.noteCourse.value;
}

async function addNote() {
  const content = els.noteContent.value.trim();
  const target = appData.courses.find((c) => c.id === els.noteCourse.value);
  if (!target || !noteAvailable(target, els.noteDate.value)) {
    renderNoteCourseOptions();
    return showToast("请重新选择还没到提醒时间的课程。");
  }
  if (!content) return showToast("请先写下要提醒的内容。");
  if (addingNote) return;
  addingNote = true;
  els.addNoteBtn.disabled = true;
  try {
    appData = await window.classIsland.addNote({ courseId: els.noteCourse.value, targetDate: els.noteDate.value, content });
    if (els.noteContent.value.trim() === content) els.noteContent.value = "";
  } finally {
    addingNote = false;
    renderNoteCourseOptions();
  }
  renderNotes();
  showToast("课前备注已加入，届时会随课程通知弹出。");
}

function renderNotes() {
  noteMinute = Math.floor(Date.now() / 60000);
  const { byId, active, expired } = groupNotes();
  els.noteCount.textContent = `${active.length} 条`;
  els.expiredNotes.hidden = !expired.length;
  els.expiredCount.textContent = `${expired.length} 条`;
  els.noteList.replaceChildren();
  els.expiredNoteList.replaceChildren();
  if (!active.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5"/><path d="M9 12.5h6M9 16h4"/></svg></span><strong>还没有待提醒备注</strong><small>给明天的课写一条，提醒时会一起弹出</small>';
    els.noteList.append(empty);
  }
  for (const [index, note] of [...active, ...expired].entries()) {
    const course = byId.get(note.courseId);
    const item = document.createElement("div");
    item.className = "note-item";
    item.tabIndex = -1;
    item.dataset.course = note.courseId;
    item.dataset.date = note.targetDate;
    const date = document.createElement("span");
    date.className = "note-date";
    date.title = note.targetDate;
    date.textContent = note.targetDate === localKey(new Date()) ? "今天" :
      note.targetDate === tomorrowKey() ? "明天" : note.targetDate;
    const body = document.createElement("div");
    body.className = "note-body";
    const title = document.createElement("strong");
    const inactive = index >= active.length;
    title.textContent = (course ? course.startTime + " · " + course.name : "课程已删除") + (inactive ? " · 已失效" : "");
    const content = document.createElement("span");
    content.textContent = note.content;
    body.append(title, content);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "note-delete";
    remove.setAttribute("aria-label", "删除备注：" + note.content);
    remove.textContent = "×";
    remove.addEventListener("click", async () => {
      appData = await window.classIsland.deleteNote(note.id);
      renderNotes();
    });
    item.append(date, body, remove);
    (inactive ? els.expiredNoteList : els.noteList).append(item);
  }
}

/* ---------- settings ---------- */

function renderSettings() {
  els.alwaysOnTop.checked = appData.settings.alwaysOnTop;
  els.launchAtLogin.checked = appData.startup?.enabled ?? appData.settings.launchAtLogin;
  els.launchAtLogin.disabled = appData.startup?.available === false;
  els.startupHint.textContent = appData.startup?.message || "登录 Windows 后在托盘后台运行";
  els.reminderPlan.value = appData.settings.reminderPlan || "10,5";
  els.soundEnabled.checked = appData.settings.soundEnabled !== false;
  startupChanged = false;
  const alertSeconds = Math.min(30, Math.max(5, Number(appData.settings.alertSeconds) || 10));
  els.alertSeconds.value = String(alertSeconds);
  els.alertSecondsValue.textContent = `${alertSeconds} 秒`;
  const opacityPercent = Math.min(100, Math.max(70, Math.round((Number(appData.settings.islandOpacity) || 0.94) * 100)));
  els.islandOpacity.value = String(opacityPercent);
  els.islandOpacityValue.textContent = `${opacityPercent}%`;
  settingsDraft = {
    theme: THEMES.includes(appData.settings.theme) ? appData.settings.theme : "light",
    accent: ACCENTS.includes(appData.settings.accent) ? appData.settings.accent : "blue",
    alertSound: Object.hasOwn(SOUND_FILES, appData.settings.alertSound) ? appData.settings.alertSound : "class-chime"
  };
  applyThemePreview(settingsDraft.theme, settingsDraft.accent);
  shortcutDraft = { ...appData.settings.shortcuts };
  for (const [key, button] of Object.entries(shortcutButtons)) button.textContent = shortcutDraft[key];
  syncSettingsControls();
}

function acceleratorFromEvent(event) {
  const modifiers = [];
  if (event.ctrlKey) modifiers.push("Ctrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (event.metaKey) modifiers.push("Super");
  let key = event.key;
  if (["Control", "Alt", "Shift", "Meta"].includes(key)) return null;
  if (key === " ") key = "Space";
  else if (/^Arrow/.test(key)) key = key.replace("Arrow", "");
  else if (key.length === 1) key = key.toUpperCase();
  if (!modifiers.length || !/^(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Space|Tab|Enter|Up|Down|Left|Right)$/.test(key)) return null;
  return [...modifiers, key].join("+");
}

function startShortcutRecording(key) {
  if (recordingShortcut) {
    shortcutButtons[recordingShortcut].classList.remove("recording");
    shortcutButtons[recordingShortcut].textContent = shortcutDraft[recordingShortcut];
  }
  recordingShortcut = key;
  const button = shortcutButtons[key];
  button.classList.add("recording");
  button.textContent = "请按组合键…";
}

function renderShortcutStatus(status = {}) {
  const failed = Object.values(status).filter((item) => !item.registered);
  els.shortcutStatus.textContent = failed.length ? `${failed.length} 个被占用` : "全部可用";
  els.shortcutStatus.classList.toggle("error", Boolean(failed.length));
}

async function saveSettings() {
  const keys = Object.values(shortcutDraft);
  if (new Set(keys).size !== keys.length) return showToast("不同操作需要使用不同的快捷键。");
  if (recordingShortcut) return showToast("请先完成快捷键录制，或按 Esc 取消。");
  const revision = settingsRevision;
  appData = await window.classIsland.updateSettings({
    alwaysOnTop: els.alwaysOnTop.checked,
    ...(startupChanged && els.launchAtLogin.checked !== (appData.startup?.enabled ?? appData.settings.launchAtLogin)
      ? { launchAtLogin: els.launchAtLogin.checked } : {}),
    reminderPlan: els.reminderPlan.value,
    soundEnabled: els.soundEnabled.checked,
    alertSeconds: Number(els.alertSeconds.value),
    islandOpacity: Number(els.islandOpacity.value) / 100,
    theme: settingsDraft.theme,
    accent: settingsDraft.accent,
    alertSound: settingsDraft.alertSound,
    shortcuts: shortcutDraft
  });
  if (revision !== settingsRevision) return showToast("已保存上一版，请保存刚刚的新设置。");
  settingsDirty = false;
  refreshSaveState();
  renderSettings();
  const status = await window.classIsland.getShortcutStatus();
  renderShortcutStatus(status);
  const failed = Object.values(status).filter((item) => !item.registered).length;
  showToast(failed ? `设置已保存，但有 ${failed} 个快捷键被其他程序占用。` : `设置已保存，${els.soundEnabled.checked ? SOUND_LABELS[settingsDraft.alertSound] : "静音提醒"}已生效。`);
}

/* ---------- events ---------- */

function markSettingsDirty() {
  settingsRevision++;
  settingsDirty = true;
  refreshSaveState();
}

document.querySelectorAll("[data-jump]").forEach((button) => {
  button.addEventListener("click", () => {
    const target = document.getElementById(button.dataset.jump);
    target.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    target.querySelector("button:not(:disabled), select, input:not(:disabled)")?.focus({ preventScroll: true });
  });
});
els.settingsSection.addEventListener("input", markSettingsDirty);
els.launchAtLogin.addEventListener("change", () => { startupChanged = true; });
els.settingsSection.addEventListener("click", (event) => {
  if (event.target.closest("button[data-theme], button[data-accent], button[data-sound]")) markSettingsDirty();
});
els.resetCourses.addEventListener("click", () => {
  if (!confirm("放弃本次课表编辑，恢复上次保存的课程？")) return;
  draftCourses = appData.courses.map((course) => ({ ...course }));
  els.warningBox.hidden = true;
  setDirty(false);
  renderCourses();
});
window.addEventListener("unhandledrejection", (event) => {
  showToast("操作失败：" + String(event.reason?.message || event.reason).split("Error: ").at(-1));
});

document.querySelectorAll(".nav-button").forEach((button) => button.addEventListener("click", () => switchSection(button.dataset.section)));
els.chooseImageBtn.addEventListener("click", chooseImage);
els.recognizeBtn.addEventListener("click", recognizeImage);
els.addCourseBtn.addEventListener("click", addCourse);
els.saveCoursesBtn.addEventListener("click", saveCourses);
els.noteDate.addEventListener("change", renderNoteCourseOptions);
els.noteCourse.addEventListener("change", () => {
  els.addNoteBtn.disabled = addingNote || !els.noteCourse.value;
});
els.addNoteBtn.addEventListener("click", addNote);
els.saveSettingsBtn.addEventListener("click", async () => {
  els.saveSettingsBtn.disabled = true;
  try { await saveSettings(); }
  catch (error) { showToast("未保存：" + error.message.split("Error: ").at(-1)); }
  finally { els.saveSettingsBtn.disabled = false; }
});
els.viewListBtn.addEventListener("click", () => setScheduleView("list"));
els.viewGridBtn.addEventListener("click", () => setScheduleView("grid"));

els.windowDrag.addEventListener("dblclick", () => window.classIsland.toggleManagerMaximize?.());
document.querySelectorAll(".onboard [data-task]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.task === "import") els.quickImportBtn.click();
    else switchSection(button.dataset.task);
  });
});
els.openTimetable.addEventListener("click", () => switchSection("schedule"));
els.startManualBtn.addEventListener("click", () => {
  switchSection("schedule");
  els.importDetails.open = false;
  addCourse();
});
els.heroPrimaryBtn.addEventListener("click", () => {
  switchSection("schedule");
  if (els.heroPrimaryBtn.dataset.action === "import") {
    els.importDetails.open = true;
    requestAnimationFrame(() => els.chooseImageBtn.focus());
  }
});
els.heroNoteBtn.addEventListener("click", () => {
  if (!els.noteContent.value.trim()) {
    const now = new Date();
    const preferred = selectedWeekday == null ? 0 : (selectedWeekday - now.getDay() + 7) % 7;
    const offsets = new Set([preferred, 0, 1, 2, 3, 4, 5, 6, 7]);
    for (const offset of offsets) {
      const day = new Date(now);
      day.setDate(day.getDate() + offset);
      if (appData.courses.some((c) => noteAvailable(c, localKey(day)))) {
        els.noteDate.value = localKey(day);
        els.noteCourse.value = "";
        break;
      }
    }
  }
  switchSection("notes");
  els.noteContent.focus();
});
els.quickImportBtn.addEventListener("click", () => {
  els.importDetails.open = true;
  switchSection("schedule");
  requestAnimationFrame(() => els.chooseImageBtn.focus());
});
els.quickNoteBtn.addEventListener("click", () => {
  if (!appData?.courses?.length) return switchSection("schedule");
  if (els.statNotes.textContent === "0") els.heroNoteBtn.click();
  else switchSection("notes");
});
async function testReminder() {
  if (settingsDirty) return showToast("请先保存设置，再测试新的提醒效果。");
  await window.classIsland.testNotification();
  showToast(appData.settings.soundEnabled === false ? "已发送静音测试提醒。" : "已发送测试提醒，请检查浮岛和声音。");
}
els.quickTestBtn.addEventListener("click", testReminder);
document.querySelectorAll("#noteDateQuicks .date-chip-btn").forEach((button) => {
  button.addEventListener("click", () => {
    const date = new Date();
    date.setDate(date.getDate() + Number(button.dataset.days || 0));
    els.noteDate.value = localKey(date);
    renderNoteCourseOptions();
  });
});

document.querySelectorAll("#themeSeg .seg-btn").forEach((button) => {
  button.addEventListener("click", () => {
    settingsDraft.theme = button.dataset.theme;
    applyThemePreview(settingsDraft.theme, settingsDraft.accent);
    syncSettingsControls();
  });
});
document.querySelectorAll("#accentSwatches .swatch").forEach((button) => {
  button.addEventListener("click", () => {
    settingsDraft.accent = button.dataset.accent;
    applyThemePreview(settingsDraft.theme, settingsDraft.accent);
    syncSettingsControls();
  });
});
document.querySelectorAll("#soundPicker .sound-pill").forEach((button) => {
  button.addEventListener("click", () => {
    settingsDraft.alertSound = button.dataset.sound;
    syncSettingsControls();
    playPreviewSound(settingsDraft.alertSound);
  });
});
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (settingsDraft.theme === "auto") applyThemePreview("auto", settingsDraft.accent);
});

els.reminderPlan.addEventListener("change", updatePreview);
els.alertSeconds.addEventListener("input", () => {
  els.alertSecondsValue.textContent = `${els.alertSeconds.value} 秒`;
  updatePreview();
});
els.islandOpacity.addEventListener("input", () => {
  els.islandOpacityValue.textContent = `${els.islandOpacity.value}%`;
  updatePreview();
});
els.testNotificationBtn.addEventListener("click", testReminder);
Object.entries(shortcutButtons).forEach(([key, button]) => button.addEventListener("click", () => startShortcutRecording(key)));
document.addEventListener("keydown", (event) => {
  if (!recordingShortcut) {
    if (event.ctrlKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (els.settingsSection.classList.contains("active")) els.saveSettingsBtn.click();
      if (els.scheduleSection.classList.contains("active")) els.saveCoursesBtn.click();
    }
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") {
    shortcutButtons[recordingShortcut].classList.remove("recording");
    shortcutButtons[recordingShortcut].textContent = shortcutDraft[recordingShortcut];
    recordingShortcut = null;
    return;
  }
  const accelerator = acceleratorFromEvent(event);
  if (!accelerator) return;
  const button = shortcutButtons[recordingShortcut];
  markSettingsDirty();
  shortcutDraft[recordingShortcut] = accelerator;
  button.textContent = accelerator;
  button.classList.remove("recording");
  recordingShortcut = null;
});

window.classIsland.onOcrProgress((progress) => {
  const value = Math.round((progress.progress || 0) * 100);
  els.progressText.textContent = `${progressLabel(progress.status)} ${value}%`;
  els.progressFill.style.width = `${value}%`;
});
window.classIsland.onManagerSection(switchSection);
window.classIsland.onShortcutStatus(renderShortcutStatus);
window.classIsland.onDataChanged((data) => {
  appData = data;
  if (!scheduleDirty && JSON.stringify(data.courses) !== JSON.stringify(draftCourses)) {
    draftCourses = data.courses.map((course) => ({ ...course }));
    renderCourses();
  }
  renderNoteCourseOptions();
  renderNotes();
  if (!settingsDirty) renderSettings();
  else if (!startupChanged && data.startup) {
    els.launchAtLogin.checked = data.startup.enabled;
    els.launchAtLogin.disabled = !data.startup.available;
    els.startupHint.textContent = data.startup.message;
  }
  todaySignature = "";
  renderNextClass();
  renderToday();
  window.classIsland.getShortcutStatus().then(renderShortcutStatus);
});

els.noteDate.value = tomorrowKey();
let noteMinute = null;
let dashboardDate = localKey(new Date());
function refreshClock() {
  if (document.hidden) return;
  const now = new Date();
  const date = localKey(now);
  if (date !== dashboardDate) {
    selectedWeekday = null;
    dashboardDate = date;
  }
  renderTodayChip();
  renderNextClass();
  if (!appData) return;
  if (els.todaySection.classList.contains("active")) renderToday();
  if (currentView === "grid" && els.scheduleSection.classList.contains("active")) {
    if (els.weekBoard.dataset.date !== date) renderWeekGrid();
    else updateWeekClock(now);
  }
  const minute = Math.floor(now.getTime() / 60000);
  if (els.notesSection.classList.contains("active") && noteMinute !== minute) {
    renderNoteCourseOptions();
    renderNotes();
  }
}
refreshClock();
setInterval(refreshClock, 1000);
document.addEventListener("visibilitychange", refreshClock);
window.classIsland.getData().then((data) => {
  appData = data;
  draftCourses = data.courses.map((course) => ({ ...course }));
  renderCourses();
  renderNoteCourseOptions();
  renderNotes();
  renderSettings();
  renderNextClass();
  els.importDetails.open = !draftCourses.length;
  switchSection(initialSection);
  if (data.recovered) showToast("已从上一份备份恢复课表，请核对最近改动。");
  window.classIsland.getShortcutStatus().then(renderShortcutStatus);
});
