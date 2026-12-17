const fs = require("node:fs/promises");
const path = require("node:path");
const { EventEmitter } = require("node:events");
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
    launchAtLogin: true,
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
    try {
      const parsed = JSON.parse(await fs.readFile(this.filePath, "utf8"));
      this.data = normalizeData(parsed);
    } catch (error) {
      if (error.code !== "ENOENT") console.warn(`读取课表数据失败：${error.message}`);
      this.data = structuredClone(DEFAULT_DATA);
      await this.save();
    }
    this.pruneDelivered();
    return this.snapshot();
  }

  snapshot() {
    return structuredClone(this.data);
  }

  async replaceCourses(courses) {
    this.data.courses = normalizeCourses(courses);
    return this.commit();
  }

  async setSettings(settings) {
    this.data.settings = normalizeSettings({ ...this.data.settings, ...settings });
    return this.commit();
  }

  async addNote(note) {
    const normalized = normalizeNote(note);
    this.data.notes = this.data.notes.filter((item) => item.id !== normalized.id);
    this.data.notes.push(normalized);
    return this.commit();
  }

  async deleteNote(id) {
    this.data.notes = this.data.notes.filter((item) => item.id !== id);
    return this.commit();
  }

  getNotesFor(courseId, dateKey) {
    return this.data.notes.filter((note) => note.courseId === courseId && note.targetDate === dateKey && !note.deliveredAt);
  }

  wasDelivered(key) {
    return Boolean(this.data.delivered[key]);
  }

  async markDelivered(key, notes = []) {
    this.data.delivered[key] = new Date().toISOString();
    const noteIds = new Set(notes.map((note) => note.id));
    this.data.notes = this.data.notes.map((note) =>
      noteIds.has(note.id) ? { ...note, deliveredAt: new Date().toISOString() } : note
    );
    return this.commit();
  }

  pruneDelivered() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 21);
    for (const [key, timestamp] of Object.entries(this.data.delivered)) {
      if (new Date(timestamp) < cutoff) delete this.data.delivered[key];
    }
    this.data.notes = this.data.notes.filter((note) => {
      const target = new Date(`${note.targetDate}T23:59:59`);
      return target >= cutoff || !note.deliveredAt;
    });
  }

  async commit() {
    this.pruneDelivered();
    await this.save();
    const snapshot = this.snapshot();
    this.emit("changed", snapshot);
    return snapshot;
  }

  async save() {
    const payload = `${JSON.stringify(this.data, null, 2)}\n`;
    this.saveChain = this.saveChain.then(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, payload, "utf8");
    });
    return this.saveChain;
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
      color: String(course.color || "#9b78ff"),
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
    launchAtLogin: value.launchAtLogin !== false,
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
