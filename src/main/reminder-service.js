const { EventEmitter } = require("node:events");
const { Notification } = require("electron");
const { getDueCourseAlerts } = require("../shared/reminder-plan");

class ReminderService extends EventEmitter {
  constructor(store, options = {}) {
    super();
    this.store = store;
    this.icon = options.icon;
    this.timer = null;
    this.checking = false;
  }

  start() {
    this.stop();
    this.checkNow().catch(console.error);
    this.timer = setInterval(() => this.checkNow().catch(console.error), 5_000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async checkNow(now = new Date()) {
    if (this.checking) return;
    this.checking = true;
    try {
      const data = this.store.snapshot();
      const durationMs = Math.round(Number(data.settings.alertSeconds) * 1000) || 10_000;
      for (const alert of getDueCourseAlerts(data, now)) {
        if (this.store.wasDelivered(alert.key)) continue;
        const notes = this.store.getNotesFor(alert.course.id, alert.dateKey);
        this.showCourseNotification(alert.course, alert.start, alert.minutes, notes);
        await this.store.markDelivered(alert.key, alert.minutes === 5 ? notes : []);
        this.emit("alert", { ...alert, notes, durationMs });
      }
    } finally {
      this.checking = false;
    }
  }

  showCourseNotification(course, start, reminderMinutes, notes = []) {
    const clock = start.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
    const location = course.room ? ` · ${course.room}` : "";
    const noteText = notes.length ? `\n课前备注：${notes.map((note) => note.content).join("；")}` : "";
    const lead = reminderMinutes === 0 ? "现在开始" : `${reminderMinutes} 分钟后开始`;
    const notification = new Notification({
      title: `${course.name} · ${lead}`,
      body: `${clock}${location}${noteText}`,
      icon: this.icon,
      silent: true,
      timeoutType: "default"
    });
    notification.show();
  }

  showTest() {
    const start = new Date(Date.now() + 10 * 60_000);
    const data = this.store.snapshot();
    const seconds = Math.max(5, Math.min(30, Number(data.settings.alertSeconds) || 10));
    const alert = {
      key: `test:${Date.now()}`,
      course: { id: "test", name: "课程提醒测试", room: "教学楼 101", startTime: start.toTimeString().slice(0, 5) },
      start,
      dateKey: "test",
      minutes: 10,
      notes: [{ content: "这是课前备注的显示位置" }],
      durationMs: seconds * 1000
    };
    new Notification({
      title: "课程提醒测试成功",
      body: `灵动岛将展开 ${seconds} 秒，悬停时暂停倒计时，并播放本地提示音。`,
      icon: this.icon,
      silent: true
    }).show();
    this.emit("alert", alert);
    return alert;
  }
}

module.exports = { ReminderService };
