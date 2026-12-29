# How to customize Class Island

This guide maps the most common visual and behavior changes to the exact source files that control them.

## Prerequisites

- Windows 10 or 11
- Node.js 22.12 or newer
- A local clone with dependencies installed through `npm ci`

Run `npm test` before and after a change. A successful run checks OCR parsing, reminder boundaries, and shortcut normalization.

## Change reminder times

Choose **提醒设置 → 提醒时间**. The default is 10 and 5 minutes before class. To add a timing preset, update `REMINDER_PRESETS` in `src/shared/reminder-plan.js` and the matching `reminderPlan` option in `src/manager/index.html`. Store leads as descending comma-separated minutes. The last lead marks linked notes delivered. The scheduler checks every five seconds, on resume and on unlock, and only sends the most recent applicable lead.

The default dwell time for an alert is 10 seconds and can be changed in the app under **提醒设置 → 灵动岛停留时间**, or by changing the `alertSeconds` default in `src/main/schedule-store.js`.

## Change the island size or position

- Content sizes: `WIDGET_CONTENT` and `WIDGET_PADDING` in `src/main/widget-geometry.js` (the fixed window `WIDGET_WINDOW` is derived from the largest mode)
- Island dimensions, colors, radii, and transitions: `src/renderer/styles.css`
- Initial screen position: `placeWidget()` in `src/main/main.js` (the window's top padding sits above the work area so the capsule is flush with the top edge)

Keep the CSS island dimensions equal to `WIDGET_CONTENT`; the fixed window adds `WIDGET_PADDING` around them for shadow and hover hit-testing. If you change a mode's content size, update both files; the window grows only if the new largest mode needs more room, so hover/alert mode changes never resize it.

## Change the island transparency

Set the default `islandOpacity` in `src/main/schedule-store.js` (0.7–1, default 0.94), or drag **灵动岛不透明度** in the app's settings. The value is applied as `--island-alpha` on the capsule background only.

## Theme, accent color, and reminder sound

- Edit the coast illustration in `src/manager/coast.svg`. Its light and dark colors follow the document color scheme. For layout and semantic colors check the Coast overrides at the end of `src/manager/manager.css`.

- Default appearance: `theme` (`light` / `dark` / `auto`, default `light`) and `accent` (`blue` / `violet` / `teal` / `amber` / `rose`, default `blue`) in `DEFAULT_DATA.settings` inside `src/main/schedule-store.js`. Users change them in **提醒设置** without editing files.
- Theme tokens live at the top of `src/manager/manager.css`: `:root` holds the light palette, `html[data-theme="dark"]` overrides it, and `html[data-accent="..."]` blocks set `--accent` / `--accent-strong` / `--accent-top` / `--preview-glow`. The island uses `html[data-accent]` in `src/renderer/styles.css` for its `--accent` / `--accent-bright`.
- Reminder chimes are selected by `alertSound` (`class-chime` / `glass` / `marimba` / `aurora`). Replace or add files in `assets/sounds/` and update `SOUND_FILES` in both `src/renderer/renderer.js` and `src/manager/manager.js` (plus `ALERT_SOUNDS` in `schedule-store.js`). The stock `class-chime.wav` is regenerated with `node scripts/generate-chime.js`; `glass.wav`, `marimba.wav`, and `aurora.wav` are generated with `python scripts/generate-sounds.py`.
- Packaged builds include all sounds through the `assets/sounds/**/*` rule in `package.json`.

## Break state timing

The 课间 capsule appears when a class ended today and the next class starts within 60 minutes of that end. To change the window, edit the `60 * 60_000` check in `findSchedule()` inside `src/renderer/renderer.js`, and keep the matching size in `WIDGET_CONTENT.break` (`src/main/widget-geometry.js`) aligned with `.widget[data-mode="break"] .island` in `src/renderer/styles.css`.

## Change default shortcuts

Edit `DEFAULT_SHORTCUTS` in `src/shared/shortcuts.js`. Use Electron accelerator names such as `Ctrl+Alt+I`, `Alt+F8`, or `Ctrl+Shift+1`.

Run `npm test` after editing. Invalid defaults fall back to the built-in values, and Windows reports a shortcut as unavailable when another program already owns it.

## Add support for another timetable layout

The parsing entry point is `parseScheduleFromOcr()` in `src/shared/schedule-parser.js`. It receives OCR words with bounding boxes and plain OCR text. The parser currently handles:

- Chinese and English weekday headers
- numbered-period grids
- Monday–Friday column inference
- cells containing exact start and end times

Add an anonymized fixture under `tests/`, extend `scripts/verify-parser.js`, and make the test fail before changing the parser. Never commit a timetable containing a real student's name or ID.

## Verify a customized build

```powershell
npm test
npm run test:ocr
npm run test:widget
npm run test:manager
npm run build
npm run verify:package
```

Launch `dist/ClassIsland.exe`, use **Test Dynamic Island Reminder** in settings, and confirm that the island retracts after the configured dwell time (10 seconds by default), pauses while hovered, and lets clicks pass through the transparent area around the capsule.

## Related

- [Project README](../README.md)
- [Contributing](../CONTRIBUTING.md)
- [Design notes](DESIGN.md)
- [Roadmap](../ROADMAP.md)
