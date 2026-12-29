const fs = require("node:fs/promises");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { REMINDER_PRESETS } = require("../shared/reminder-plan");
const { DEFAULT_PERIODS } = require("../shared/default-periods");
const { localDateKey } = require("../shared/time-utils");
const { DEFAULT_SHORTCUTS, normalizeShortcuts } = require("../shared/shortcuts");

const THEMES = ["light", "dark", "auto"];
const ACCENTS = ["blue", "violet", "teal", "amber", "rose"];
const ALERT_SOUNDS = ["class-chime", "glass", "marimba", "aurora"];

const DEFAULT_DATA = {
  version: 1,
  courses: [],
  notes: [],
  delivered: {},
  periods: DEFAULT_PERIODS,
  settings: {
    reminderMinutes: 10,
    alertSeconds: 10,
    islandOpacity: 0.94,
    theme: "light",
    accent: "blue",
    alertSound: "class-chime",
    alwaysOnTop: true,
    launchAtLogin: false,
    reminderPlan: "10,5",
    soundEnabled: true,
    shortcuts: DEFAULT_SHORTCUTS
  }
};

class ScheduleStore extends EventEmitter {
  constructor(userDataPath) {
    super();
    this.filePath = path.join(userDataPath, "class-island-data.json");
    this.data = structuredClone(DEFAULT_DATA);
    this.saveChain = Promise.resolve();
  }

  async load() {
    const read = async (file) => {
      const raw = await fs.readFile(file, "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.courses) || (parsed.version != null && parsed.version !== 1)) {
        throw new Error("课表文件格式或版本不受支持，请保留原文件。");
      }
      if (parsed.courses.some((c) => !c || !normalizeTime(c.startTime) || !normalizeTime(c.endTime) ||
          !Number.isInteger(c.dayOfWeek) || c.dayOfWeek < 0 || c.dayOfWeek > 6) ||
          (parsed.delivered != null && (Array.isArray(parsed.delivered) || typeof parsed.delivered !== "object")) ||
          (parsed.notes != null && !Array.isArray(parsed.notes))) {
        throw new Error("课表存在无效的星期、时间或提醒记录，原文件已保留：" + file);
      }
      const result = normalizeData(parsed);
      if (result.courses.length !== parsed.courses.length) throw new Error("课表包含无效课程。");
      return result;
    };
    try {
      this.data = await read(this.filePath);
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
      try {
        this.data = await read(this.filePath + ".bak");
      } catch (backupError) {
        if (error.code === "ENOENT" && backupError.code === "ENOENT") {
          await this.writeAtomic(this.data, false);
          this.isNew = true;
          return this.snapshot();
        }
        throw new Error("课表读取失败，已保留文件：" + this.filePath, { cause: error });
      }
      if (error.code !== "ENOENT") {
        await fs.copyFile(this.filePath, this.filePath + ".damaged-" + Date.now());
      }
      await this.writeAtomic(this.data, false);
      this.recovered = true;
    }
    this.pruneDelivered(this.data);
    return this.snapshot();
  }

  snapshot() {
    return structuredClone(this.data);
  }

  replaceCourses(courses) {
    const normalized = normalizeCourses(courses);
    if (!Array.isArray(courses) || normalized.length !== courses.length ||
        new Set(normalized.map((item) => item.id)).size !== courses.length ||
        normalized.some((item) => item.endTime <= item.startTime) ||
        courses.some((item) => !normalizeTime(item.startTime) || !normalizeTime(item.endTime))) {
      throw new Error("请检查课程名、重复编号和起止时间。");
    }
    return this.commit((data) => {
      const byId = new Map(normalized.map((c) => [c.id, c]));
      const changed = new Set(data.courses.filter((old) => {
        const next = byId.get(old.id);
        return !next || next.startTime !== old.startTime || next.dayOfWeek !== old.dayOfWeek;
      }).map((c) => c.id));
      for (const key of Object.keys(data.delivered)) {
        const match = /^\d{4}-\d{2}-\d{2}:(.+):island:\d+$/.exec(key);
        if (match && changed.has(match[1])) delete data.delivered[key];
      }
      data.courses = normalized;
    });
  }

  setSettings(settings) {
    return this.commit((data) => {
      data.settings = normalizeSettings({ ...data.settings, ...settings });
    });
  }

  addNote(note) {
    const normalized = normalizeNote(note);
    return this.commit((data) => {
      const day = new Date(normalized.targetDate + "T12:00:00");
      if (!normalized.content || localDateKey(day) !== normalized.targetDate ||
          !data.courses.some((c) => c.id === normalized.courseId && c.dayOfWeek === day.getDay())) {
        throw new Error("请检查备注日期、课程和内容。");
      }
      data.notes = data.notes.filter((item) => item.id !== normalized.id);
      data.notes.push(normalized);
    });
  }

  deleteNote(id) {
    return this.commit((data) => { data.notes = data.notes.filter((item) => item.id !== id); });
  }

  getNotesFor(courseId, dateKey) {
    return this.data.notes.filter((note) => note.courseId === courseId && note.targetDate === dateKey && !note.deliveredAt);
  }

  wasDelivered(key) {
    return Boolean(this.data.delivered[key]);
  }

  markDelivered(key, notes = [], expectedCourse) {
    const noteIds = new Set(notes.map((note) => note.id));
    return this.commit((data) => {
      // A queued course edit can complete between the scheduler snapshot and this commit.
      if (expectedCourse && !data.courses.some((c) => c.id === expectedCourse.id &&
          c.dayOfWeek === expectedCourse.dayOfWeek && c.startTime === expectedCourse.startTime)) return;
      const timestamp = new Date().toISOString();
      data.delivered[key] = timestamp;
      for (const note of data.notes) if (noteIds.has(note.id)) note.deliveredAt = timestamp;
    });
  }

  pruneDelivered(data) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 21);
    for (const [key, timestamp] of Object.entries(data.delivered)) {
      if (new Date(timestamp) < cutoff) delete data.delivered[key];
    }
    data.notes = data.notes.filter((note) => {
      const target = new Date(`${note.targetDate}T23:59:59`);
      return target >= cutoff || !note.deliveredAt;
    });
  }

  // Publish only after the rename succeeds. One failed write must not poison later saves.
  commit(mutate) {
    const result = this.saveChain.then(async () => {
      const next = this.snapshot();
      mutate(next);
      this.pruneDelivered(next);
      await this.writeAtomic(next, true);
      this.data = next;
      const snapshot = this.snapshot();
      this.emit("changed", snapshot);
      return snapshot;
    });
    this.saveChain = result.catch(() => {});
    return result;
  }

  async writeAtomic(data, backup) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = this.filePath + ".tmp";
    const bak = this.filePath + ".bak";
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", { encoding: "utf8", flush: true });
    if (backup) {
      await fs.copyFile(this.filePath, bak + ".tmp");
      await fs.rename(bak + ".tmp", bak);
    }
    await fs.rename(tmp, this.filePath);
  }
}

function normalizeData(value = {}) {
  return {
    version: 1,
    courses: normalizeCourses(value.courses),
    notes: Array.isArray(value.notes) ? value.notes.map(normalizeNote) : [],
    delivered: value.delivered && typeof value.delivered === "object" ? value.delivered : {},
    periods: Array.isArray(value.periods) && value.periods.length ? value.periods : DEFAULT_PERIODS,
    settings: normalizeSettings(value.settings)
  };
}

function normalizeCourses(courses) {
  if (!Array.isArray(courses)) return [];
  return courses
    .map((course, index) => ({
      id: String(course.id || `course-${Date.now().toString(36)}-${index}`),
      dayOfWeek: clampInt(course.dayOfWeek, 0, 6, 1),
      name: String(course.name || "").trim(),
      teacher: String(course.teacher || "").trim(),
      room: String(course.room || "").trim(),
      startTime: normalizeTime(course.startTime, "08:00"),
      endTime: normalizeTime(course.endTime, "08:45"),
      color: String(course.color || "#0a84ff"),
      source: String(course.source || "manual")
    }))
    .filter((course) => course.name)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
}

function normalizeSettings(value = {}) {
  return {
    reminderMinutes: clampInt(value.reminderMinutes, 0, 120, 10),
    alertSeconds: clampInt(value.alertSeconds, 5, 30, 10),
    islandOpacity: clampNumber(value.islandOpacity, 0.7, 1, 0.94),
    theme: pickOne(value.theme, THEMES, "light"),
    accent: pickOne(value.accent, ACCENTS, "blue"),
    alertSound: pickOne(value.alertSound, ALERT_SOUNDS, "class-chime"),
    alwaysOnTop: value.alwaysOnTop !== false,
    launchAtLogin: value.launchAtLogin === true,
    reminderPlan: REMINDER_PRESETS.includes(value.reminderPlan) ? value.reminderPlan : "10,5",
    soundEnabled: value.soundEnabled !== false,
    shortcuts: normalizeShortcuts(value.shortcuts)
  };
}

function pickOne(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function normalizeNote(note = {}) {
  return {
    id: String(note.id || `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
    courseId: String(note.courseId || ""),
    targetDate: /^\d{4}-\d{2}-\d{2}$/.test(note.targetDate) ? note.targetDate : localDateKey(),
    content: String(note.content || "").trim().slice(0, 500),
    createdAt: note.createdAt || new Date().toISOString(),
    deliveredAt: note.deliveredAt || null
  };
}

function normalizeTime(value, fallback) {
  const match = String(value || "").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? match[0] : fallback;
}

function clampInt(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function clampNumber(value, min, max, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(max, Math.max(min, number)) * 100) / 100;
}

module.exports = { ScheduleStore, normalizeCourses, normalizeSettings };
