const { contextBridge } = require("electron");

const mode = process.argv.find((value) => value.startsWith("--showcase-mode="))?.split("=")[1] || "manager";
const now = new Date();
const pad = (value) => String(value).padStart(2, "0");
const time = (offsetMinutes) => {
  const date = new Date(now.getTime() + offsetMinutes * 60_000);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const day = now.getDay();
const clock = now.getHours() * 60 + now.getMinutes();
const dayAt = (lead) => (day + Math.floor((clock + lead) / 1440)) % 7;
const start = Math.max(-18, -clock);
const end = Math.min(47, 1439 - clock);
const next = clock + 135 >= 1440 ? 1440 - clock + 480 : 70;
const courses = [
  { id: "demo-1", dayOfWeek: day, name: "Advanced English", teacher: "Matthew Linton", room: "Room 306", startTime: time(start), endTime: time(end), color: "#a16eff", source: "demo" },
  { id: "demo-2", dayOfWeek: dayAt(next), name: "Pre-Calculus 11", teacher: "Kathy Li", room: "Room 114", startTime: time(next), endTime: time(next + 65), color: "#ff7b77", source: "demo" },
  { id: "demo-3", dayOfWeek: 1, name: "Chinese Geography 10", teacher: "Greta Wu", room: "Room 217", startTime: "10:55", endTime: "12:00", color: "#58e3a4", source: "demo" },
  { id: "demo-4", dayOfWeek: 3, name: "Physical Education 11", teacher: "Sean Linney", room: "Gym 2", startTime: "13:15", endTime: "14:20", color: "#62c8ff", source: "demo" },
  { id: "demo-5", dayOfWeek: 5, name: "Personal and Global Leadership", teacher: "Kelly Wang", room: "Room 113", startTime: "14:30", endTime: "15:35", color: "#ff9ec4", source: "demo" }
];
const noteDate = new Date(now.getTime() + next * 60_000);
const dateKey = [noteDate.getFullYear(), pad(noteDate.getMonth() + 1), pad(noteDate.getDate())].join("-");
const data = {
  courses,
  notes: [{ id: "note-1", courseId: "demo-2", targetDate: dateKey, content: "Bring the worksheet · 记得带练习册", deliveredAt: null }],
  periods: [],
  settings: {
    soundEnabled: mode !== "alert",
    alwaysOnTop: true,
    launchAtLogin: true,
    reminderMinutes: 10,
    alertSeconds: 10,
    islandOpacity: 0.94,
    theme: "light",
    accent: "blue",
    alertSound: "class-chime",
    shortcuts: { toggleWidget: "Ctrl+Alt+I", openSchedule: "Ctrl+Alt+S", addNote: "Ctrl+Alt+N" }
  }
};
const shortcutStatus = {
  toggleWidget: { accelerator: "Ctrl+Alt+I", registered: true },
  openSchedule: { accelerator: "Ctrl+Alt+S", registered: true },
  addNote: { accelerator: "Ctrl+Alt+N", registered: true }
};
let widgetAlertCallback = null;

function demoAlert() {
  widgetAlertCallback?.({
    course: { name: "Pre-Calculus 11", room: "Room 114", startTime: time(10) },
    minutes: 10,
    notes: [{ content: "Bring the worksheet · 记得带练习册" }],
    durationMs: 10_000
  });
}

function noopSubscription() {
  return () => {};
}

contextBridge.exposeInMainWorld("classIsland", {
  paddedWidget: false,
  getData: async () => data,
  saveCourses: async () => data,
  addNote: async () => data,
  deleteNote: async () => data,
  updateSettings: async () => data,
  chooseImage: async () => null,
  recognizeImage: async () => ({ courses: [], diagnostics: {}, rawText: "" }),
  openManager: async () => true,
  closeManager: async () => true,
  hideWidget: async () => true,
  setWidgetMode: async () => true,
  testNotification: async () => true,
  getShortcutStatus: async () => shortcutStatus,
  showcaseAlert: demoAlert,
  onDataChanged: noopSubscription,
  onOcrProgress: noopSubscription,
  onManagerSection: noopSubscription,
  onShortcutStatus: noopSubscription,
  onWidgetAlert: (callback) => {
    widgetAlertCallback = callback;
    if (mode === "alert") setTimeout(demoAlert, 120);
    return () => {};
  },
  onWidgetHover: noopSubscription
});
