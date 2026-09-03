const assert = require("node:assert/strict");
const { ALERT_MINUTES, getDueCourseAlerts } = require("../src/shared/reminder-plan");

const course = {
  id: "english-10",
  dayOfWeek: 3,
  name: "English 10 I",
  startTime: "09:15",
  endTime: "10:20",
  room: "306"
};
const data = { courses: [course] };

assert.deepEqual(ALERT_MINUTES, [10, 5]);
assert.deepEqual(getDueCourseAlerts(data, new Date(2026, 8, 9, 9, 5, 12)).map((item) => item.minutes), [10]);
assert.deepEqual(getDueCourseAlerts(data, new Date(2026, 8, 9, 9, 10, 8)).map((item) => item.minutes), [5]);
assert.equal(getDueCourseAlerts(data, new Date(2026, 8, 9, 9, 8, 0)).length, 0);
assert.equal(getDueCourseAlerts(data, new Date(2026, 8, 10, 9, 5, 0)).length, 0);

console.log("Reminder timing checks passed: 10 minutes, 5 minutes, day matching, and exact course time.");
