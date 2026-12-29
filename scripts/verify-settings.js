const assert = require("node:assert/strict");
const { normalizeSettings } = require("../src/main/schedule-store");

const defaults = normalizeSettings();
assert.equal(defaults.alertSeconds, 10);
assert.equal(defaults.islandOpacity, 0.94);

const clamped = normalizeSettings({ alertSeconds: 99, islandOpacity: 2 });
assert.equal(clamped.alertSeconds, 30);
assert.equal(clamped.islandOpacity, 1);

const floor = normalizeSettings({ alertSeconds: 1, islandOpacity: 0.2 });
assert.equal(floor.alertSeconds, 5);
assert.equal(floor.islandOpacity, 0.7);

const strings = normalizeSettings({ alertSeconds: "15", islandOpacity: "0.87" });
assert.equal(strings.alertSeconds, 15);
assert.equal(strings.islandOpacity, 0.87);

const invalid = normalizeSettings({ alertSeconds: "abc", islandOpacity: "abc" });
assert.equal(invalid.alertSeconds, 10);
assert.equal(invalid.islandOpacity, 0.94);

// 4.0 appearance + sound preferences
assert.equal(defaults.theme, "light");
assert.equal(defaults.accent, "blue");
assert.equal(defaults.alertSound, "class-chime");
assert.equal(invalid.theme, "light");
assert.equal(invalid.accent, "blue");
assert.equal(invalid.alertSound, "class-chime");

const custom = normalizeSettings({ theme: "dark", accent: "violet", alertSound: "aurora" });
assert.equal(custom.theme, "dark");
assert.equal(custom.accent, "violet");
assert.equal(custom.alertSound, "aurora");

for (const theme of ["light", "dark", "auto"]) {
  assert.equal(normalizeSettings({ theme }).theme, theme);
}
for (const accent of ["blue", "violet", "teal", "amber", "rose"]) {
  assert.equal(normalizeSettings({ accent }).accent, accent);
}
for (const sound of ["class-chime", "glass", "marimba", "aurora"]) {
  assert.equal(normalizeSettings({ alertSound: sound }).alertSound, sound);
}
assert.equal(normalizeSettings({ theme: "neon", accent: "rainbow", alertSound: "airhorn" }).theme, "light");
assert.equal(normalizeSettings({ accent: "rainbow" }).accent, "blue");
assert.equal(normalizeSettings({ alertSound: "airhorn" }).alertSound, "class-chime");

console.log("Settings checks passed: alert duration, island opacity, theme, accent, and alert sound.");
