const { addDays, localDateKey, parseTimeOnDate } = require("./time-utils");

const ALERT_MINUTES = Object.freeze([10, 5]);
const REMINDER_PRESETS = Object.freeze(["10,5", "15,5", "10", "5", "0"]);
const ALERT_WINDOW_MS = 75_000;

function getDueCourseAlerts(data, now = new Date(), { catchUp = false } = {}) {
  const plan = data.settings?.reminderPlan;
  const offsets = REMINDER_PRESETS.includes(plan) ? plan.split(",").map(Number) : ALERT_MINUTES;
  const alerts = [];
  // Check tomorrow at midnight, and yesterday for a just-started 23:59 class.
  for (const delta of [-1, 0, 1]) {
    const date = addDays(now, delta);
    const dateKey = localDateKey(date);
    for (const course of data.courses || []) {
      if (course.dayOfWeek !== date.getDay()) continue;
      const start = parseTimeOnDate(dateKey, course.startTime);
      const remaining = start - now;
      if (remaining <= -ALERT_WINDOW_MS || now >= parseTimeOnDate(dateKey, course.endTime)) continue;
      // Resume delivers only the most recent applicable lead, never a burst.
      const lead = offsets.findLast((minutes) => minutes * 60_000 >= remaining);
      if (lead == null || (!catchUp && lead * 60_000 - remaining >= ALERT_WINDOW_MS)) continue;
      const key = dateKey + ":" + course.id + ":island:" + lead;
      if (data.delivered?.[key]) continue;
      alerts.push({ key, course, start, dateKey, minutes: Math.max(0, Math.ceil(remaining / 60_000)),
        final: lead === offsets.at(-1) });
    }
  }
  return alerts;
}

module.exports = { ALERT_MINUTES, ALERT_WINDOW_MS, REMINDER_PRESETS, getDueCourseAlerts };
