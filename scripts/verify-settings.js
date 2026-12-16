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

console.log("Settings checks passed: alert duration and island opacity defaults and clamping.");
