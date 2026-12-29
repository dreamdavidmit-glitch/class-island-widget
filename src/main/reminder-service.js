const { EventEmitter } = require("node:events");
const { Notification } = require("electron");
const { getDueCourseAlerts } = require("../shared/reminder-plan");

class ReminderService extends EventEmitter {
  constructor(store, options = {}) {
    super();
    this.store = store;
    this.icon = options.icon;
    this.timer = null;
    this.generation = 0;
    this.unsaved = new Map();
    this.checking = false;
  }

  start() {
    this.stop();
    this.checkNow(new Date(), { catchUp: true }).catch(console.error);
    this.timer = setInterval(() => this.checkNow(new Date(), { catchUp: true }).catch(console.error), 5_000);
  }

  stop() {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async checkNow(now = new Date(), options = {}) {
    if (this.checking) return;
    const generation = this.generation;
    this.checking = true;
    try {
      const data = this.store.snapshot();
      for (const [key, record] of this.unsaved) {
        if (this.generation !== generation) return;
        const original = record.course;
        if (!data.courses.some((c) => c.id === original.id && c.startTime === original.startTime &&
            c.dayOfWeek === original.dayOfWeek)) {
          this.unsaved.delete(key);
          continue;
        }
        if (Date.now() < record.retryAt) continue;
        await this.persistDelivery(key, record.notes, original);
      }

      const durationMs = Math.round(Number(data.settings.alertSeconds) * 1000) || 10_000;
      for (const alert of getDueCourseAlerts(data, now, options)) {
        if (this.generation !== generation) return;
        if (this.unsaved.has(alert.key) || this.store.wasDelivered(alert.key)) continue;
        const notes = this.store.getNotesFor(alert.course.id, alert.dateKey);
        try {
          this.showCourseNotification(alert.course, alert.start, alert.minutes, notes);
        } catch (error) {
          console.warn("系统通知不可用，仍将显示浮岛", error.message);
        }
        this.emit("alert", { ...alert, notes, durationMs });
        await this.persistDelivery(alert.key, alert.final ? notes : [], alert.course);
      }
    } finally {
      this.checking = false;
    }
  }

  async persistDelivery(key, notes, course) {
    try {
      await this.store.markDelivered(key, notes, course);
      this.unsaved.delete(key);
    } catch (error) {
      // Keep the island working during a disk error, without repeating the sound every five seconds.
      this.unsaved.set(key, { notes, course, retryAt: Date.now() + 60_000 });
      console.warn("提醒记录写入失败，将在一分钟后重试", error.message);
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
    const data = this.store.snapshot();
    const minutes = Number((data.settings.reminderPlan || "10,5").split(",")[0]);
    const start = new Date(Date.now() + minutes * 60_000);
    const seconds = Math.max(5, Math.min(30, Number(data.settings.alertSeconds) || 10));
    const alert = {
      key: `test:${Date.now()}`,
      course: { id: "test", name: "课程提醒测试", room: "教学楼 101", startTime: start.toTimeString().slice(0, 5) },
      start,
      dateKey: "test",
      minutes,
      notes: [{ content: "这是课前备注的显示位置" }],
      durationMs: seconds * 1000
    };
    try {
      new Notification({
        title: "课程提醒测试",
        body: `灵动岛将展开 ${seconds} 秒，悬停时暂停倒计时。`,
        icon: this.icon,
        silent: true
      }).show();
    } catch (error) {
      console.warn("系统通知不可用", error.message);
    }
    this.emit("alert", alert);
    return alert;
  }
}

module.exports = { ReminderService };
