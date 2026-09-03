# Contributing to Class Island

Class Island improves fastest when contributors bring real timetable formats, clear bug reports, and focused changes.

## Good first contributions

- Add an anonymized schedule layout that is not recognized yet.
- Improve Chinese or English OCR cleanup rules.
- Fix keyboard navigation, contrast, or screen-reader labels.
- Add tests for a reminder or parsing edge case.
- Improve the English or Chinese translation.

## Protect student privacy

Never attach a timetable containing a real student name, ID, email address, private teacher information, or an internal school URL. Crop or replace those fields before opening an Issue or pull request.

## Report an unsupported timetable

Use the [schedule-format Issue form](https://github.com/dreamdavidmit-glitch/class-island-widget/issues/new?template=ocr-schedule.yml). Include:

1. An anonymized PNG or JPG.
2. The expected weekday, course name, room, start time, and end time for two example cells.
3. The OCR raw text shown by the app, if available.

This gives the parser a reproducible target without exposing student data.

## Make a code change

1. Fork and clone the repository.
2. Install dependencies with `npm install`.
3. Create a focused branch.
4. Add or update a test before changing parsing, reminders, or shortcuts.
5. Run the checks:

   ```powershell
   npm test
   npm run build
   ```

6. Open a pull request explaining what a user sees before and after the change.

## Pull request checklist

- [ ] The change has one clear purpose.
- [ ] `npm test` passes.
- [ ] The Windows build completes when packaging changed.
- [ ] New UI text works with both Chinese and English course names.
- [ ] Screenshots and fixtures contain no personal information.
- [ ] README or customization docs were updated when behavior changed.

## Project structure

| Path | Responsibility |
| --- | --- |
| `src/main/` | Electron windows, tray, local storage, OCR worker, reminder service |
| `src/manager/` | Import, correction, notes, settings |
| `src/renderer/` | Dynamic Island states and animation |
| `src/shared/` | Testable parsing, time, reminder, and shortcut rules |
| `scripts/` | Asset preparation, checks, screenshot generation |

For common modifications, read [docs/CUSTOMIZATION.md](docs/CUSTOMIZATION.md).
