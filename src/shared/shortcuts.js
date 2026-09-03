const DEFAULT_SHORTCUTS = Object.freeze({
  toggleWidget: "Ctrl+Alt+I",
  openSchedule: "Ctrl+Alt+S",
  addNote: "Ctrl+Alt+N"
});

const ACCELERATOR_PATTERN = /^(?:(?:Ctrl|Alt|Shift|Super)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Space|Tab|Enter|Up|Down|Left|Right)$/;

function normalizeShortcut(value, fallback) {
  const shortcut = String(value || "").trim();
  return ACCELERATOR_PATTERN.test(shortcut) ? shortcut : fallback;
}

function normalizeShortcuts(value = {}) {
  return {
    toggleWidget: normalizeShortcut(value.toggleWidget, DEFAULT_SHORTCUTS.toggleWidget),
    openSchedule: normalizeShortcut(value.openSchedule, DEFAULT_SHORTCUTS.openSchedule),
    addNote: normalizeShortcut(value.addNote, DEFAULT_SHORTCUTS.addNote)
  };
}

module.exports = { ACCELERATOR_PATTERN, DEFAULT_SHORTCUTS, normalizeShortcuts };
