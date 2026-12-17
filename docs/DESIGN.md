# Dynamic Island design notes

## Purpose

The island should answer the next time-sensitive question without becoming another dashboard. Schedule editing and OCR correction belong in the manager window; the island stays quiet until a course needs attention.

## States

| State | Content size | Information |
| --- | --- | --- |
| Idle | 224 × 44 | Next course and start time |
| Peek | 512 × 128 | Next course details and management actions |
| Alert | 544 × 146 | 10/5 minute warning, room, note, and a circular countdown ring around the alert icon |
| In class | 468 × 78 | Course, room, remaining time, and live progress |
| Break | 392 × 68 | Short break between classes: green "课间" badge, next course, start time, room, mm:ss countdown to the next class, and a progress bar across the break |

**Break state.** When a class has just ended today and the next class starts within 60 minutes of that end, the island switches to `data-mode="break"` and ticks a live countdown to the next class (the progress bar spans the gap from the previous end to the next start). Breaks longer than an hour (lunch, evening) fall back to the idle state so the capsule stays quiet. The break state is hoverable like idle and in class: hovering opens peek and leaving returns to the break countdown.

The island is a floating capsule centered horizontally and anchored flush with the top edge of the primary work area. `WIDGET_CONTENT` in `src/main/main.js` holds the content sizes; the Electron window keeps one fixed footprint (`WIDGET_WINDOW`, the largest content size plus `WIDGET_PADDING` 24px on every side — 592×194) for the whole session. Mode changes only morph the island inside that fixed window, so the BrowserWindow never resizes and the capsule's top edge never jumps. The island is top-anchored inside the window (24px top padding); the window's top padding extends above the work area so the visible capsule starts at the top edge. The capsule shadow is kept smaller than the padding so the transparent window never clips it into a visible rectangle. Hover hit-testing uses the exact current content rectangle (centered horizontally, 24px from the window top). Matching content sizes, radii, and morph transitions live in `src/renderer/styles.css`.

Transitions use a 340ms Apple-style morph (`cubic-bezier(0.32, 0.72, 0, 1)`) for width, height, and radius, while the outgoing view fades in 160ms and the incoming view settles over 320ms. The transparent padding around the capsule is click-through: the main process tracks the cursor against the current content rect and toggles `setIgnoreMouseEvents` so desktop clicks land normally.

## Visual language

Version 4.0 builds on the Apple-inspired **Liquid Glass** language: a translucent workspace, a black glass island, and a full appearance system (light / dark / auto + five accent colors).

- **Manager window — Liquid Glass.** Cool paper `#eef1f6` with soft blue / purple / green radial washes holds frosted white cards (`rgba(255,255,255,0.82)`, `backdrop-filter: blur(28px) saturate(180%)`), 22px radii, hairline borders and quiet layered shadows. Text is `#1d1d1f` with secondary `#6e6e73`; the accent defaults to system blue `#007aff` and can be switched to violet `#7c5cff`, teal `#00a99a`, amber `#e08600`, or rose `#f0385f`. Green `#34c759` means local/saved/toggle-on, amber `#ff9f0a` means unsaved or warning, red `#ff3b30` means destructive.
- **Dark theme.** `html[data-theme="dark"]` swaps the token set to a deep `#0b0d12` canvas with translucent dark cards (`rgba(24,28,38,0.70)`), `#f5f5f7` primary text, `#98989f` secondary text, low-contrast white borders, and the same accent family. The whole manager — sidebar, cards, table, week grid, inputs, preview stage — follows the tokens; no component has a hard-coded light background.
- **Theme modes.** `theme` is `light`, `dark`, or `auto`. Auto follows Windows (`nativeTheme.themeSource = "system"`), and the renderer resolves via `prefers-color-scheme` so the UI updates without restarting. The Electron window background is kept in sync for both themes.
- **Typography.** SF Pro / Segoe UI Variable for Latin, bundled Noto Sans SC (variable, family name `ClassIsland Sans`) for Chinese, and SF Mono / Cascadia Mono for shortcuts. Display titles use tight tracking (−0.035em); body copy is 12–13px; labels 11–12px semibold. No all-caps mono kickers.
- **Island — black glass.** A near-black capsule (`rgba(4,4,6, --island-alpha)`) with a soft top specular gradient, 1px rim highlight and a restrained shadow that fits inside the 24px transparent window padding. The selected accent drives in-class progress, primary buttons, and the peek eyebrow; orange marks the reminder eyebrow, red marks urgency/live state, green is reserved for healthy status (and the break badge).
- **The mark** is a blue gradient squircle with three white bars (`scripts/generate-icons.py`), used for the app icon, tray icon, sidebar brand, island idle icon, and the app icon inside the alert countdown ring.
- Motion uses Apple-style easing (`cubic-bezier(0.32, 0.72, 0, 1)`), short cross-fades and 0.975→1 scale settles. Reduced-motion preferences disable decorative animation.

### Manager window

- A 248px frosted sidebar holds the blue app mark, the three sections, a dark glass "下一节课" card driven by the confirmed schedule, and the local-only privacy card. The active section is a translucent gray pill (macOS sidebar style) with an accent dot and accent icon.
- Cards share a 22px radius, 1px low-contrast border, inset top highlight, and 26–28px padding. Section headings pair an accent step badge (27px) or tinted icon with a 17px semibold title and one line of secondary copy.
- Primary buttons use an accent vertical gradient with an inset highlight; secondary buttons are translucent with a hairline border. Switches are 50×30 iOS-style pills in green `#34c759`. Range sliders and focus rings use the accent.
- **Schedule views.** The correction card has a segmented **列表 / 周视图** switch. The list view is the editable table (sticky header, hover field, remove action). The week view renders the current draft as a Mon–Sun × hour grid: today's column is tinted with an accent underline, hour lines come from the computed start/end range (minimum 6 hours), and each course is a colored block (left border + tinted fill from `course.color`) showing name, start time, and room. Clicking a block switches to the list and flashes/scrolls to that row. Hovering a block lifts it slightly.
- **Live island preview.** The settings page opens with a dark "实时预览" stage showing a black glass capsule mock with the app icon inside a countdown ring, reminder eyebrow, course, room, and accent button. Dragging opacity or dwell-time sliders updates the preview immediately (`--preview-alpha`, "停留 N 秒 · 悬停暂停"), and choosing an accent changes the preview button and stage glow. The caption notes it is an illustration synced on save.
- **Appearance controls.** Settings provides a segmented 浅色 / 深色 / 自动 theme switch, five accent swatches (blue, violet, teal, amber, rose), and the opacity slider. Theme and accent preview live and are persisted on 保存设置.
- **Sound picker.** Four reminder chimes are available: 经典 (`class-chime.wav`, default), 玻璃 (`glass.wav`), 木琴 (`marimba.wav`), 极光 (`aurora.wav`, generated by `scripts/generate-sounds.py`). Clicking a pill selects it and plays a preview in the manager; the island plays the saved chime on alert.
- Settings also include **灵动岛停留时间** (`alertSeconds`, 5–30s, default 10s) and **灵动岛不透明度** (`islandOpacity`, 70–100%, default 94%). The opacity applies to the island's black capsule background only; text stays opaque.
- Section switches use a short translate/fade; reduced-motion preferences collapse it. The island's five states remain driven only by `data-mode` and `data-tone`.

## Interaction

- Hovering an idle, in-class, or break island for 110ms opens the peek state; leaving it collapses back to the correct idle, in-class, or break state after 220ms, and the per-second progress refresh cannot override an open peek. The hover intent delay keeps a passer-by cursor from popping the panel.
- A reminder temporarily owns the island: it expands with a spring, plays the local chime (`settings.alertSound`), and keeps a circular white ring around the app icon depleting over the configured `alertSeconds`. The countdown pauses while the pointer is over the capsule and resumes when it leaves.
- Clicking **查看课表** opens schedule management and dismisses the alert immediately. Double-clicking the island opens schedule management from any state.
- Reminder checks run every 5 seconds, so the 10/5 minute alerts land within a few seconds of their exact marks.
- Global shortcuts provide the same actions without requiring pointer interaction. The window tracks the cursor even while it is ignored, so the capsule stays draggable and its buttons stay clickable only when the pointer is actually over it.

## Data flow

```text
PNG/JPG
   │
   ▼
local Tesseract worker ──► word positions + raw text
   │
   ▼
schedule parser ──► editable candidates ──► confirmed local schedule
                                               │
                                               ▼
notes + reminder plan ──► 10/5 minute alert ──► island state + local chime
                                               │
                                               ▼
                                       live in-class progress
```

OCR output is never written directly into the official schedule. The correction table is a required boundary between probabilistic recognition and reliable reminders.
