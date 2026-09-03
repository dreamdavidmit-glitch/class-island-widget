# How to customize Class Island

This guide maps the most common visual and behavior changes to the exact source files that control them.

## Prerequisites

- Windows 10 or 11
- Node.js 20 or newer
- A local clone with dependencies installed through `npm install`

Run `npm test` before and after a change. A successful run checks OCR parsing, reminder boundaries, and shortcut normalization.

## Change reminder times

Edit `ALERT_MINUTES` in `src/shared/reminder-plan.js`:

```js
const ALERT_MINUTES = Object.freeze([10, 5]);
```

Update the matching expectations in `scripts/verify-reminders.js`, then run `npm test`. The reminder service checks every 15 seconds and uses one delivery key per date, course, and reminder threshold.

## Change the island size or position

- Window sizes: `WIDGET_SIZES` in `src/main/main.js`
- Island dimensions, colors, and transitions: `src/renderer/styles.css`
- Initial screen position: `placeWidget()` in `src/main/main.js`

Keep the BrowserWindow size slightly larger than the CSS island size so shadows are not clipped.

## Replace the reminder sound

Replace `assets/sounds/class-chime.wav` with another WAV file using the same filename. To regenerate the included synthesized chime, run:

```powershell
node scripts/generate-chime.js
```

The sound is included in packaged builds through the `assets/sounds/**/*` rule in `package.json`.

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
npm run build
```

Launch `dist/ClassIsland.exe`, use **Test Dynamic Island Reminder** in settings, and confirm that the island retracts after 10 seconds.

## Related

- [Project README](../README.md)
- [Contributing](../CONTRIBUTING.md)
- [Design notes](DESIGN.md)
- [Roadmap](../ROADMAP.md)
