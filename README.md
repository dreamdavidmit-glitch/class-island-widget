<p align="center">
  <img src="assets/app-icon.png" width="88" alt="Class Island icon" />
</p>

<h1 align="center">Class Island</h1>

<p align="center"><strong>Turn a timetable screenshot into private, offline class reminders.</strong></p>

<p align="center">
  A quiet Dynamic Island for Windows that reads Chinese and English schedules, reminds you at 10 and 5 minutes, and tracks the class in progress.
</p>

<p align="center">
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest"><strong>Published Windows releases</strong></a>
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
  <img src="docs/images/today.png" width="900" alt="Daytime dashboard showing current class, time left, notes and weekly progress" />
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

**5.1 · Coast** — [Get a main-branch build](https://github.com/dreamdavidmit-glitch/class-island-widget/actions/workflows/ci.yml). Sign in to GitHub, open a successful main run and download ClassIsland-Windows-x64 under Artifacts. Builds expire after 14 days. Published releases may be older.

## From screenshot to reminder

1. Choose a PNG or JPG timetable in 图片导入, or enter a class by hand.
2. Class Island runs Chinese + English OCR locally and builds editable course rows.
3. Confirm the result once. The island now handles reminders in the background.

No cloud account. No timetable upload. No Python or separate Tesseract installation.

## What it does

- Today shows the current or next lesson, room, teacher, time left and linked notes beside a lighthouse that changes with the theme. Select a weekday on the progress chart to inspect another day. Open a lesson’s notes without losing a draft in progress.
- Alerts wait their turn. Choose 知道了 to dismiss just the active alert.
- Reads Chinese and English weekday headers and time-grid schedules.
- Extracts exact ranges such as `09:15–10:20`, not only numbered periods.
- Lets you correct OCR results before anything enters the official schedule.
- A floating capsule by default expands at 10 and 5 minutes before class with a circular countdown ring, plays a local chime, and retracts after a configurable dwell time (10 seconds by default).
- Hovering opens quick actions (idle, break, or in class) after a short intent delay; hover pauses auto-dismissal without stopping the class clock; the transparent area around the capsule is click-through.
- Between nearby classes the island shows a 课间 countdown: next course, start time, room, and mm:ss until class starts.
- Switch the manager between light, dark, and auto themes, pick one of five accent colors, and preview the island live on the settings page.
- Toggle between the editable list and a weekly timetable grid with a live clock and side-by-side overlapping lessons. Click a block to jump to its row.
- Choose from four local reminder chimes (经典 / 玻璃 / 木琴 / 极光), previewed in settings.
- Adjust island opacity (70–100%) and alert dwell time (5–30 seconds) in settings.
- Shows a compact progress bar and remaining time during class.
- Delivers notes written the day before with the matching course reminder.
- Runs from the Windows tray and supports launch at login, always-on-top, and global shortcuts.
- Stores schedules, notes, settings, and reminder history on your computer.

## Install

### Choose a Windows build

Use `ClassIsland-Setup-x64.exe` for a stable install path and Start menu shortcut. Use `ClassIsland.exe` for a single portable launcher. Keep it in a permanent folder before enabling launch at login. Both use local Windows profile data; the data file does not travel with the portable EXE.

On first launch, open **每周课表** and add a class or import a screenshot. **Ctrl+S** saves courses or settings. In **提醒设置**, choose 10+5 or 15+5 minutes, one reminder 10 or 5 minutes before class, or a reminder at the start. Turn sound off to keep visual alerts. Login startup is opt-in; check the Windows status shown alongside the switch. After moving the portable launcher, re-enable startup from its new location.

<table>
  <tr>
    <td width="50%"><img src="docs/images/night.png" alt="Today in dark mode" /></td>
    <td width="50%"><img src="docs/images/week.png" alt="Weekly timetable with jump-to-edit" /></td>
  </tr>
  <tr><td align="center">Today in dark mode</td><td align="center">Weekly timetable with jump-to-edit</td></tr>
</table>

Screenshots use sample data.

### Use the portable app

1. Extract `ClassIsland.exe` from the main build above, or download the [latest published release](https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest).
2. Run it. Windows may show a SmartScreen warning because the app is not code-signed yet.
3. Double-click the island, or use the tray icon, to open schedule management.

Windows 10/11 x64 is currently supported.

### Run from source

Requires Node.js 22.12 or newer.

```powershell
git clone https://github.com/dreamdavidmit-glitch/class-island-widget.git
cd class-island-widget
npm ci
npm run dev
```

Run the checks and build both Windows executables:

```powershell
npm test
npm run test:ocr
npm run test:widget
npm run test:manager
npm run build
npm run verify:package
```

Both EXEs and `SHA256SUMS.txt` are written to `dist/`. The first dependency installation downloads the OCR packages; normal use and OCR are offline after packaging.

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
