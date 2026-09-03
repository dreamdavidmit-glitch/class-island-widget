const assert = require("node:assert/strict");
const { DEFAULT_SHORTCUTS, normalizeShortcuts } = require("../src/shared/shortcuts");

assert.deepEqual(normalizeShortcuts(), DEFAULT_SHORTCUTS);
assert.deepEqual(normalizeShortcuts({ toggleWidget: "Ctrl+Shift+1", openSchedule: "Alt+F8", addNote: "Ctrl+Alt+N" }), {
  toggleWidget: "Ctrl+Shift+1",
  openSchedule: "Alt+F8",
  addNote: "Ctrl+Alt+N"
});
assert.equal(normalizeShortcuts({ toggleWidget: "I" }).toggleWidget, DEFAULT_SHORTCUTS.toggleWidget);
assert.equal(normalizeShortcuts({ addNote: "Ctrl+Banana" }).addNote, DEFAULT_SHORTCUTS.addNote);

console.log("Shortcut checks passed: defaults, customization, and invalid-value fallback.");
