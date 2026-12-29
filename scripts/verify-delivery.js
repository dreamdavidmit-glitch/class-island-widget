const assert = require("node:assert/strict");
const { ScheduleStore } = require("../src/main/schedule-store");
const { localDateKey } = require("../src/shared/time-utils");

// Run the real reminder and store logic in Node, without touching Windows
// notifications, a user's timetable or the machine clock.
const notifications = [];
let notificationFailure = false;
class FakeNotification {
  constructor(options) { this.options = options; }
  show() {
    if (notificationFailure) throw new Error("mock notification denied");
    notifications.push(this.options);
  }
}
const electron = require.resolve("electron");
const originalModule = require.cache[electron];
require.cache[electron] = { exports: { Notification: FakeNotification } };
const { ReminderService } = require("../src/main/reminder-service");
if (originalModule) require.cache[electron] = originalModule;
else delete require.cache[electron];

function at(hour, minute, second = 0) {
  const date = new Date(day);
  date.setHours(hour, minute, second, 0);
  return date;
}
const day = new Date();
day.setDate(day.getDate() + 7);
const math = { id: "class:math", name: "数学", dayOfWeek: day.getDay(), startTime: "09:00", endTime: "09:45" };
const art = { ...math, id: "class:math:art", name: "美术" };
const moved = { ...math, startTime: "12:00", endTime: "12:45" };

async function fixture(courses) {
  const store = new ScheduleStore("unused");
  const io = { fail: false, writes: 0 };
  store.writeAtomic = async () => {
    io.writes++;
    if (io.fail) throw new Error("mock ENOSPC");
  };
  await store.replaceCourses(courses);
  await store.setSettings({ reminderPlan: "10" });
  const service = new ReminderService(store);
  const islands = [];
  service.on("alert", (event) => islands.push(event));
  return { store, service, islands, io };
}

async function run() {
  const { store, service, islands, io } = await fixture([math, art]);
  await store.addNote({ id: "book", targetDate: localDateKey(day), courseId: math.id, content: "带书" });
  const before = io.writes;
  io.fail = true;
  await service.checkNow(at(8, 50));
  await service.checkNow(at(8, 50, 5));
  assert.deepEqual(islands.map((item) => item.course.id).sort(), [math.id, art.id]);
  assert.equal(notifications.length, 2, "Failed commits must not cause repeated desktop notifications");
  assert.equal(io.writes - before, 2, "Retry must back off, not retry every five seconds");
  assert.equal(islands.find((item) => item.course.id === math.id).notes[0].content, "带书");
  assert.equal(store.getNotesFor(math.id, localDateKey(day)).length, 1);
  assert.deepEqual(store.snapshot().delivered, {});
  io.fail = false;
  tick += 61_000;
  await service.checkNow(at(8, 51, 1), { catchUp: true });
  assert.equal(islands.length, 2);
  assert.equal(notifications.length, 2);
  assert.equal(Object.keys(store.snapshot().delivered).length, 2);
  assert.equal(store.getNotesFor(math.id, localDateKey(day)).length, 0);

  const other = islands.find((item) => item.course.id === art.id);
  await store.replaceCourses([moved, { ...art, room: "212" }]);
  assert.equal(store.wasDelivered(other.key), true, "Changing room or another course must not reset delivery");
  await service.checkNow(at(11, 50));
  assert.deepEqual(islands.map((item) => item.course.startTime), ["09:00", "09:00", "12:00"]);

  const exiting = await fixture([math, art]);
  const save = exiting.store.markDelivered.bind(exiting.store);
  exiting.store.markDelivered = async (...args) => {
    exiting.service.stop();
    return save(...args);
  };
  await exiting.service.checkNow(at(8, 50));
  assert.equal(exiting.islands.length, 1, "Do not start a second delivery after shutdown");

  notificationFailure = true;
  const denied = await fixture([math]);
  await denied.service.checkNow(at(8, 50));
  await denied.service.checkNow(at(8, 50, 5));
  assert.equal(denied.islands.length, 1, "Native notification failures must still allow one island");
  assert.equal(denied.store.wasDelivered(denied.islands[0].key), true);
  denied.service.showTest();
  assert.equal(denied.islands.length, 2, "The test button must work with Windows notifications disabled");
  notificationFailure = false;

  // An old failed write must not invalidate a later move of the same course.
  const pending = await fixture([math]);
  pending.io.fail = true;
  await pending.service.checkNow(at(8, 50));
  pending.io.fail = false;
  await pending.store.replaceCourses([moved]);
  tick += 61_000;
  await pending.service.checkNow(at(11, 50));
  assert.deepEqual(pending.islands.map((item) => item.course.startTime), ["09:00", "12:00"]);

  // The asynchronous rename may finish *after* the timer read the old
  // schedule. A stale delivery queued behind that edit must not mute noon.
  const racing = await fixture([math]);
  await Promise.all([
    racing.store.replaceCourses([moved]),
    racing.service.checkNow(at(8, 50))
  ]);
  await racing.service.checkNow(at(11, 50));
  await racing.service.checkNow(at(11, 50, 5));
  assert.equal(racing.islands.filter((item) => item.course.startTime === "12:00").length, 1,
    "Rescheduling while a reminder is being recorded must not suppress its new occurrence");
}

const originalNow = Date.now;
const originalWarn = console.warn;
const warnings = [];
let tick = Date.now();
Date.now = () => tick;
console.warn = (...args) => warnings.push(args.join(" "));
run().finally(() => {
  Date.now = originalNow;
  console.warn = originalWarn;
}).then(() => {
  assert.ok(warnings.some((line) => line.includes("mock ENOSPC")));
  assert.ok(warnings.some((line) => line.includes("mock notification denied")));
  console.log("Delivery checks passed: simultaneous alerts, failed writes and retry, rescheduled courses, concurrent edits, unavailable notifications.");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
