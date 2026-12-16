const DAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const SECTION_META = {
  schedule: {
    title: "课表与图片识别",
    subtitle: "把课表截图，变成课桌上的静默提醒。"
  },
  notes: {
    title: "课前备注",
    subtitle: "给某一天的某节课留一句话，到点跟着提醒一起出现。"
  },
  settings: {
    title: "提醒设置",
    subtitle: "提醒节奏、全局快捷键与桌面行为，都在这里。"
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
    "pageTitle", "pageSubtitle", "todayChip", "nextClassName", "nextClassMeta",
    "saveState", "scheduleSection", "notesSection", "settingsSection", "chooseImageBtn", "imagePreview",
    "dropIcon", "imageName", "recognizeBtn", "progressText", "progressFill", "courseCount", "courseRows", "emptyCourses",
    "warningBox", "addCourseBtn", "saveCoursesBtn", "rawDetails", "rawText", "noteDate", "noteCourse", "noteContent",
    "addNoteBtn", "noteCount", "noteList", "alwaysOnTop", "launchAtLogin", "alertSeconds", "alertSecondsValue",
    "islandOpacity", "islandOpacityValue", "testNotificationBtn",
    "saveSettingsBtn", "toggleWidgetShortcut", "openScheduleShortcut", "addNoteShortcut", "shortcutStatus", "toast"
  ].map((id) => [id, document.querySelector(`#${id}`)])
);

let appData = null;
let draftCourses = [];
let selectedImage = null;
let scheduleDirty = false;
let toastTimer = null;
let shortcutDraft = {};
let recordingShortcut = null;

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

function showToast(message) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("show");
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2400);
}

function setDirty(value) {
  scheduleDirty = Boolean(value);
  els.saveState.textContent = scheduleDirty ? "有未保存修改" : "已保存";
  els.saveState.classList.toggle("dirty", scheduleDirty);
}

function switchSection(section) {
  const safe = SECTION_META[section] ? section : "schedule";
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
  if (safe === "notes") renderNoteCourseOptions();
}

function renderTodayChip() {
  const now = new Date();
  els.todayChip.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${DAY_NAMES[now.getDay()]}`;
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
  const next = findNextCourse();
  if (!next) {
    const hasCourses = Boolean(appData?.courses?.length);
    els.nextClassName.textContent = hasCourses ? "本周课程已结束" : "还没有课程";
    els.nextClassMeta.textContent = hasCourses ? "新的一周会自动继续提醒" : "导入课表后自动显示";
    return;
  }
  const { course, offset, current } = next;
  const day = offset === 0 ? "今天" : offset === 1 ? "明天" : `${offset} 天后`;
  const room = course.room || "地点未填写";
  els.nextClassName.textContent = course.name || "未命名课程";
  els.nextClassMeta.textContent = current
    ? `上课中 · ${room} · ${course.endTime} 结束`
    : `${day} ${course.startTime} · ${room}`;
}

function makeInput(value, type = "text") {
  const input = document.createElement("input");
  input.type = type;
  input.value = value || "";
  return input;
}

function renderCourses() {
  els.courseRows.replaceChildren();
  els.emptyCourses.hidden = draftCourses.length > 0;
  els.courseCount.textContent = `${draftCourses.length} 节`;
  draftCourses.forEach((course, index) => {
    const row = document.createElement("tr");
    const daySelect = document.createElement("select");
    DAY_NAMES.forEach((name, day) => {
      const option = document.createElement("option");
      option.value = String(day);
      option.textContent = name;
      option.selected = day === Number(course.dayOfWeek);
      daySelect.append(option);
    });
    appendCell(row, daySelect, (value) => Number(value), "dayOfWeek", index);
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
    remove.addEventListener("click", () => {
      draftCourses.splice(index, 1);
      setDirty(true);
      renderCourses();
    });
    actionCell.append(remove);
    row.append(actionCell);
    els.courseRows.append(row);
  });
}

function appendCell(row, control, transform, field, index) {
  const cell = document.createElement("td");
  control.setAttribute("aria-label", `${FIELD_LABELS[field] || field} 第 ${index + 1} 行`);
  if (control.tagName === "INPUT" && FIELD_PLACEHOLDERS[field]) control.placeholder = FIELD_PLACEHOLDERS[field];
  control.addEventListener("input", () => {
    draftCourses[index][field] = transform(control.value);
    setDirty(true);
  });
  cell.append(control);
  row.append(cell);
}

function addCourse() {
  draftCourses.push({
    id: randomId("course"), dayOfWeek: 1, name: "", startTime: "08:00", endTime: "08:45", room: "", teacher: "", color: "#9b78ff", source: "manual"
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
  appData = await window.classIsland.saveCourses(draftCourses);
  draftCourses = appData.courses.map((course) => ({ ...course }));
  setDirty(false);
  renderCourses();
  renderNotes();
  renderNextClass();
  showToast("正式课表已保存，悬浮组件已同步。 ");
}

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
  els.recognizeBtn.textContent = "识别中…";
  try {
    const result = await window.classIsland.recognizeImage(selectedImage.path);
    draftCourses = result.courses.map((course) => ({ ...course }));
    setDirty(true);
    renderCourses();
    els.warningBox.hidden = !result.warnings.length;
    els.warningBox.textContent = result.warnings.join(" ");
    els.rawDetails.hidden = false;
    els.rawText.textContent = result.rawText || "（没有识别出文字）";
    showToast(`识别完成，得到 ${draftCourses.length} 节候选课程，请校对后保存。`);
  } catch (error) {
    showToast(`识别失败：${error.message}`);
    els.progressText.textContent = "识别失败";
  } finally {
    els.recognizeBtn.disabled = false;
    els.recognizeBtn.textContent = "重新识别";
  }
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

function renderNoteCourseOptions() {
  const previous = els.noteCourse.value;
  const date = new Date(`${els.noteDate.value || tomorrowKey()}T12:00:00`);
  const courses = (appData?.courses || []).filter((course) => course.dayOfWeek === date.getDay());
  els.noteCourse.replaceChildren();
  if (!courses.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "这一天没有课程";
    els.noteCourse.append(option);
    els.addNoteBtn.disabled = true;
    return;
  }
  for (const course of courses) {
    const option = document.createElement("option");
    option.value = course.id;
    option.textContent = `${course.startTime} · ${course.name}${course.room ? ` · ${course.room}` : ""}`;
    option.selected = course.id === previous;
    els.noteCourse.append(option);
  }
  els.addNoteBtn.disabled = false;
}

async function addNote() {
  const content = els.noteContent.value.trim();
  if (!els.noteCourse.value) return showToast("所选日期没有可关联的课程。 ");
  if (!content) return showToast("请先写下要提醒的内容。 ");
  appData = await window.classIsland.addNote({ courseId: els.noteCourse.value, targetDate: els.noteDate.value, content });
  els.noteContent.value = "";
  renderNotes();
  showToast("课前备注已加入，届时会随课程通知弹出。 ");
}

function renderNotes() {
  const notes = (appData?.notes || []).filter((note) => !note.deliveredAt).sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  els.noteCount.textContent = `${notes.length} 条`;
  els.noteList.replaceChildren();
  if (!notes.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = '<span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5"/><path d="M9 12.5h6M9 16h4"/></svg></span><strong>还没有待提醒备注</strong><small>给明天的课写一条，提醒时会一起弹出</small>';
    els.noteList.append(empty);
    return;
  }
  for (const note of notes) {
    const course = appData.courses.find((item) => item.id === note.courseId);
    const item = document.createElement("div");
    item.className = "note-item";
    const date = document.createElement("span");
    date.className = "note-date";
    date.textContent = note.targetDate;
    const body = document.createElement("div");
    body.className = "note-body";
    const title = document.createElement("strong");
    title.textContent = course?.name || "课程已删除";
    const content = document.createElement("span");
    content.textContent = note.content;
    body.append(title, content);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "note-delete";
    remove.textContent = "×";
    remove.addEventListener("click", async () => {
      appData = await window.classIsland.deleteNote(note.id);
      renderNotes();
    });
    item.append(date, body, remove);
    els.noteList.append(item);
  }
}

function renderSettings() {
  els.alwaysOnTop.checked = appData.settings.alwaysOnTop;
  els.launchAtLogin.checked = appData.settings.launchAtLogin;
  const alertSeconds = Math.min(30, Math.max(5, Number(appData.settings.alertSeconds) || 10));
  els.alertSeconds.value = String(alertSeconds);
  els.alertSecondsValue.textContent = `${alertSeconds} 秒`;
  const opacityPercent = Math.min(100, Math.max(70, Math.round((Number(appData.settings.islandOpacity) || 0.94) * 100)));
  els.islandOpacity.value = String(opacityPercent);
  els.islandOpacityValue.textContent = `${opacityPercent}%`;
  shortcutDraft = { ...appData.settings.shortcuts };
  for (const [key, button] of Object.entries(shortcutButtons)) button.textContent = shortcutDraft[key];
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
  if (recordingShortcut) shortcutButtons[recordingShortcut].classList.remove("recording");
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
  appData = await window.classIsland.updateSettings({
    alwaysOnTop: els.alwaysOnTop.checked,
    launchAtLogin: els.launchAtLogin.checked,
    alertSeconds: Number(els.alertSeconds.value),
    islandOpacity: Number(els.islandOpacity.value) / 100,
    shortcuts: shortcutDraft
  });
  renderSettings();
  const status = await window.classIsland.getShortcutStatus();
  renderShortcutStatus(status);
  const failed = Object.values(status).filter((item) => !item.registered).length;
  showToast(failed ? `设置已保存，但有 ${failed} 个快捷键被其他程序占用。` : "提醒和快捷键设置已保存。 ");
}

document.querySelectorAll(".nav-button").forEach((button) => button.addEventListener("click", () => switchSection(button.dataset.section)));
els.chooseImageBtn.addEventListener("click", chooseImage);
els.recognizeBtn.addEventListener("click", recognizeImage);
els.addCourseBtn.addEventListener("click", addCourse);
els.saveCoursesBtn.addEventListener("click", saveCourses);
els.noteDate.addEventListener("change", renderNoteCourseOptions);
els.addNoteBtn.addEventListener("click", addNote);
els.saveSettingsBtn.addEventListener("click", saveSettings);
els.alertSeconds.addEventListener("input", () => {
  els.alertSecondsValue.textContent = `${els.alertSeconds.value} 秒`;
});
els.islandOpacity.addEventListener("input", () => {
  els.islandOpacityValue.textContent = `${els.islandOpacity.value}%`;
});
els.testNotificationBtn.addEventListener("click", () => {
  window.classIsland.testNotification();
  showToast("已展开测试灵动岛，请确认提示音和 10 秒自动收起。 ");
});
Object.entries(shortcutButtons).forEach(([key, button]) => button.addEventListener("click", () => startShortcutRecording(key)));
document.addEventListener("keydown", (event) => {
  if (!recordingShortcut) return;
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
  if (!scheduleDirty) {
    draftCourses = data.courses.map((course) => ({ ...course }));
    renderCourses();
  }
  renderNoteCourseOptions();
  renderNotes();
  renderSettings();
  renderNextClass();
  window.classIsland.getShortcutStatus().then(renderShortcutStatus);
});

els.noteDate.value = tomorrowKey();
renderTodayChip();
renderNextClass();
setInterval(renderTodayChip, 60_000);
window.classIsland.getData().then((data) => {
  appData = data;
  draftCourses = data.courses.map((course) => ({ ...course }));
  renderCourses();
  renderNoteCourseOptions();
  renderNotes();
  renderSettings();
  renderNextClass();
  window.classIsland.getShortcutStatus().then(renderShortcutStatus);
});
