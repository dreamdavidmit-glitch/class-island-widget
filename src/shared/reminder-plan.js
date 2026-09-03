const { localDateKey, parseTimeOnDate } = require("./time-utils");

const ALERT_MINUTES = Object.freeze([10, 5]);
const ALERT_WINDOW_MS = 75_000;

function getDueCourseAlerts(data, now = new Date()) {
  const dateKey = localDateKey(now);
  const today = now.getDay();
  const alerts = [];

  for (const course of (data.courses || []).filter((item) => item.dayOfWeek === today)) {
    const start = parseTimeOnDate(dateKey, course.startTime);
    for (const minutes of ALERT_MINUTES) {
      const alertAt = new Date(start.getTime() - minutes * 60_000);
      const key = `${dateKey}:${course.id}:island:${minutes}`;
      if (now >= alertAt && now < new Date(alertAt.getTime() + ALERT_WINDOW_MS)) {
        alerts.push({ key, course, start, dateKey, minutes });
      }
    }
  }

  return alerts;
}

module.exports = { ALERT_MINUTES, ALERT_WINDOW_MS, getDueCourseAlerts };
