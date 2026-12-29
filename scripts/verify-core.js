const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ScheduleStore, normalizeSettings } = require("../src/main/schedule-store");
const { getDueCourseAlerts } = require("../src/shared/reminder-plan");
const { localDateKey } = require("../src/shared/time-utils");

async function run(dir) {
  const store = new ScheduleStore(dir);
  const initial = await store.load();
  assert.equal(initial.settings.launchAtLogin, false);
  assert.equal(normalizeSettings({ launchAtLogin: true }).launchAtLogin, true);
  assert.equal(normalizeSettings({ reminderPlan: "bogus" }).reminderPlan, "10,5");
  const day = new Date(2026, 8, 9, 0, 4);
  const course = { id: "bio", name: "生物", dayOfWeek: day.getDay(), startTime: "00:04", endTime: "01:00" };
  const before = (n) => new Date(+day - n * 60_000);
  const due = (n, reminderPlan, catchUp = false) =>
    getDueCourseAlerts({ courses: [course], settings: { reminderPlan } }, before(n), { catchUp });
  assert.equal(due(10)[0].dateKey, localDateKey(day));
  assert.equal(due(8).length, 0);
  assert.equal(due(8, "15,5", true)[0].minutes, 8);
  assert.equal(due(4, "5", true)[0].final, true);
  assert.equal(due(0, "0")[0].minutes, 0);
  assert.equal(due(-2, "0", true).length, 0);
  assert.equal(due(5, "10")[0], undefined);
  await Promise.all([store.replaceCourses([course]), store.setSettings({ reminderPlan: "5", soundEnabled: false })]);
  const note = { id: "n", courseId: "bio", targetDate: localDateKey(day), content: "实验服" };
  await store.addNote(note);
  const disk = JSON.parse(await fs.readFile(store.filePath, "utf8"));
  assert.deepEqual(disk, store.snapshot());
  assert.equal(disk.notes[0].content, note.content);
  assert.equal(disk.settings.soundEnabled, false);
  const [alert] = getDueCourseAlerts(disk, before(5));
  await store.markDelivered(alert.key, disk.notes);
  assert.equal(getDueCourseAlerts(store.snapshot(), before(5)).length, 0);
  assert.equal(store.getNotesFor("bio", note.targetDate).length, 0);
  const reload = new ScheduleStore(dir);
  assert.deepEqual(await reload.load(), store.snapshot());

  // Inject a real filesystem failure. A failed save must not change live data or block the next save.
  const tmp = store.filePath + ".tmp";
  await fs.mkdir(tmp);
  await assert.rejects(store.setSettings({ accent: "rose" }));
  assert.equal(store.snapshot().settings.accent, "blue");
  await fs.rmdir(tmp);
  await store.setSettings({ accent: "amber" });
  assert.equal(JSON.parse(await fs.readFile(store.filePath, "utf8")).settings.accent, "amber");
  const old = JSON.parse(await fs.readFile(store.filePath + ".bak", "utf8"));
  await fs.writeFile(store.filePath, "{broken");
  assert.deepEqual(await reload.load(), old);
  const damaged = (await fs.readdir(dir)).find((f) => f.includes(".damaged-"));
  assert.equal(await fs.readFile(path.join(dir, damaged), "utf8"), "{broken");
  await fs.writeFile(store.filePath, "{invalid");
  await fs.writeFile(store.filePath + ".bak", "{invalid");
  await assert.rejects(reload.load());
  assert.equal(await fs.readFile(store.filePath, "utf8"), "{invalid");
  for (const invalid of [{ courses: [{ ...course, dayOfWeek: 99 }] },
    { courses: [{ ...course, startTime: "99:75" }] }, { courses: [], delivered: [] }]) {
    const raw = JSON.stringify(invalid);
    await fs.writeFile(store.filePath, raw);
    await assert.rejects(reload.load());
    assert.equal(await fs.readFile(store.filePath, "utf8"), raw);
  }
  console.log("Core checks passed: midnight, catch-up, presets, deduplication, notes, atomic saves, recovery and failed writes.");
}

(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "class-island-core-"));
  try { await run(dir); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
