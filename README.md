<p align="center">
  <img src="assets/app-icon.png" width="88" alt="Class Island icon" />
</p>

<h1 align="center">Class Island</h1>

<p align="center"><strong>Turn a timetable screenshot into private, offline class reminders.</strong></p>

<p align="center">
  A quiet Dynamic Island for Windows that reads Chinese and English schedules, reminds you at 10 and 5 minutes, and tracks the class in progress.
</p>

<p align="center">
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest"><strong>Download for Windows</strong></a>
  · <a href="README.zh-CN.md">中文说明</a>
  · <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/issues/new?template=ocr-schedule.yml">Submit a schedule format</a>
</p>

<p align="center">
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/dreamdavidmit-glitch/class-island-widget?style=flat-square"></a>
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/dreamdavidmit-glitch/class-island-widget/ci.yml?style=flat-square&label=tests"></a>
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/dreamdavidmit-glitch/class-island-widget/total?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-58e3a4?style=flat-square"></a>
</p>

<p align="center">
  <img src="docs/images/manager.png" width="900" alt="Class Island schedule manager with local OCR import and editable course rows" />
</p>

<table>
  <tr>
    <td width="56%"><img src="docs/images/alert-reminder.png" alt="Class Island ten minute reminder with course note" /></td>
    <td width="44%"><img src="docs/images/class-progress.png" alt="Class Island live class progress" /></td>
  </tr>
  <tr>
    <td align="center">10 and 5 minute reminders with your note</td>
    <td align="center">Live progress while class is running</td>
  </tr>
</table>

## From screenshot to reminder

1. Drop in a PNG or JPG timetable.
2. Class Island runs Chinese + English OCR locally and builds editable course rows.
3. Confirm the result once. The island now handles reminders in the background.

No cloud account. No timetable upload. No Python or separate Tesseract installation.

## What it does

- Reads Chinese and English weekday headers and time-grid schedules.
- Extracts exact ranges such as `09:15–10:20`, not only numbered periods.
- Lets you correct OCR results before anything enters the official schedule.
- A floating capsule expands at 10 and 5 minutes before class with a circular countdown ring, plays a local chime, and retracts after a configurable dwell time (10 seconds by default).
- Hovering opens quick actions (idle, break, or in class) after a short intent delay; the alert countdown pauses while hovered; the transparent area around the capsule is click-through.
- Between nearby classes the island shows a 课间 countdown: next course, start time, room, and mm:ss until class starts.
- Switch the manager between light, dark, and auto themes, pick one of five accent colors, and preview the island live on the settings page.
- Toggle between the editable list and a weekly timetable grid with today's column highlighted; click a block to jump to its row.
- Choose from four local reminder chimes (经典 / 玻璃 / 木琴 / 极光), previewed in settings.
- Adjust island opacity (70–100%) and alert dwell time (5–30 seconds) in settings.
- Shows a compact progress bar and remaining time during class.
- Delivers notes written the day before with the matching course reminder.
- Runs from the Windows tray and supports launch at login, always-on-top, and global shortcuts.
- Stores schedules, notes, settings, and reminder history on your computer.

## Install

### Use the portable app

1. Download `ClassIsland.exe` from the [latest release](https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest).
2. Run it. Windows may show a SmartScreen warning because the app is not code-signed yet.
3. Double-click the island, or use the tray icon, to open schedule management.

Windows 10/11 x64 is currently supported.

### Run from source

Requires Node.js 20 or newer.

```powershell
git clone https://github.com/dreamdavidmit-glitch/class-island-widget.git
cd class-island-widget
npm install
npm run dev
```

Run the checks and build the portable executable:

```powershell
npm test
npm run build
```

The build is written to `dist/ClassIsland.exe`. The first dependency installation downloads the OCR packages; normal use and OCR are offline after packaging.

## Default shortcuts

| Action | Shortcut |
| --- | --- |
| Show or hide the island | `Ctrl + Alt + I` |
| Open schedule management | `Ctrl + Alt + S` |
| Add a class note | `Ctrl + Alt + N` |

Record different combinations from **Reminder Settings** inside the app.

## Privacy

OCR runs inside the desktop app. Imported timetable images are read locally and are not uploaded by this project. Schedule data is stored in Electron's local user-data directory.

Before sharing an OCR sample in an Issue, remove student names, IDs, and any private school information. See [SECURITY.md](SECURITY.md) for reporting guidance.

## Make it yours

Class Island is MIT licensed. Change the reminder times, chime, island size and colors, shortcuts, course fields, or OCR parsing rules to match your school. Start with the [customization guide](docs/CUSTOMIZATION.md).

The most useful contribution is a new anonymized timetable format. If your school layout is not recognized, [open a schedule-format request](https://github.com/dreamdavidmit-glitch/class-island-widget/issues/new?template=ocr-schedule.yml).

## Project map

```text
assets/             App icons, local chime, generated OCR model directory
docs/               Design notes, screenshots, roadmap, customization guide
scripts/            OCR preparation, checks, screenshot generation
src/main/           Windows, tray, data store, OCR and reminder scheduler
src/manager/        Import, correction, notes and settings window
src/renderer/       Dynamic Island widget
src/shared/         Time, reminder, shortcut and OCR parsing logic
tests/              Parser fixtures
```

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Small fixes, new timetable formats, accessibility improvements, translations, and better tests are welcome.

- [Customization guide](docs/CUSTOMIZATION.md)
- [Roadmap](ROADMAP.md)
- [Design notes](docs/DESIGN.md)
- [Security and privacy](SECURITY.md)

## License

[MIT](LICENSE). Use it, modify it, and build a version for your own school.
