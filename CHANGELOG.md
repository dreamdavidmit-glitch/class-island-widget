# Changelog

## 3.0.1 — 2026-12-16

### Dynamic Island stability

- The widget BrowserWindow now keeps a fixed 592×194 footprint for the whole session; mode changes only morph the island inside it. This removes the BrowserWindow resizes that caused visible vertical jumps and edge flicker while hovering.
- The island is top-anchored inside the fixed window (24px padding), so its top edge stays flush with the work area through every morph.
- Hover hit-testing now uses the exact current content rectangle (horizontally centered, 24px from the window top) instead of assuming the content is vertically centered in a resizing window.
- Removed the 360ms shrink timer; the hover intent (110ms) and collapse delay (220ms) are unchanged.
- Cursor polling runs every 40ms (was 60ms) for snappier hover entry, and the once-per-second render no longer rewrites unchanged text, attributes, or progress values while the peek view is open.

## 3.0.0 — 2026-12-16

### Apple-inspired Liquid Glass redesign

- Manager window rebuilt as a frosted light "Liquid Glass" workspace: translucent cards with 28px backdrop blur, 22px radii, hairline borders, system blue `#007aff` accents, iOS-style green switches, and a macOS-style sidebar with a translucent active pill.
- Bundled Noto Sans SC variable font (`assets/fonts/NotoSansSC-VF.ttf`) for consistent Chinese typography; SF Pro / Segoe UI Variable for Latin and SF Mono / Cascadia Mono for shortcuts.
- New blue gradient squircle app and tray icon with three white bars (`scripts/generate-icons.py`); the mark now also appears in the island's idle state and inside the alert countdown ring.
- Island visual polish: black glass capsule with a top specular highlight, app-icon idle and alert icons, white countdown ring, Apple system palette (`#0a84ff`, `#64d2ff`, `#ff9f0a`, `#ff453a`, `#30d158`), refined weights and tracking, and a 340ms Apple-style morph.
- Manager window background updated to `#eef1f6`; documentation screenshots regenerated for the new visual language.

## 2.0.1 — 2026-12-16

### Dynamic Island

- Peek now also opens while a class is in progress: hovering the in-class capsule after the 110ms intent delay shows the NOW card with 明日备注 / 课表管理, and the per-second progress refresh no longer overrides an open peek.
- Leaving the capsule collapses back to the live class progress after 220ms.

## 2.0.0 — 2026-12-16

A large visual and interaction update. Data format and IPC surface stay compatible with 1.x.

### Manager window

- Paper-and-ink redesign: warm paper canvas, white hairline cards, ink text, one electric-blue accent, semantic green/amber/red states.
- New app and tray icon: rounded ink tile with three bars, one electric blue.
- Sidebar: ink active pill, live NEXT card, redesigned privacy card.
- Settings gains two new controls: **灵动岛停留时间** (5–30s) and **灵动岛不透明度** (70–100%).
- Focus-visible, hover and disabled states across inputs, switches, buttons and shortcut recorders.

### Dynamic Island

- Floating capsule shape (full rounding, flush with the top edge) with a 300ms spring morph between four states.
- Alert now shows a circular countdown ring around the icon; the countdown pauses while the pointer is over the capsule and resumes when it leaves.
- Hover intent delay (110ms) before expanding to peek; 220ms collapse delay after leaving.
- Clicking **查看课表** opens schedule management and dismisses the alert immediately.
- Configurable capsule opacity (`islandOpacity`, default 0.94) applied to the background only.
- Configurable alert dwell time (`alertSeconds`, default 10s).
- Transparent padding around the capsule is click-through: the main process tracks the cursor against the current content rect and toggles `setIgnoreMouseEvents`.
- Window padding raised to 24px and the capsule shadow tightened so the transparent window no longer clips the shadow into a faint dark rectangle.
- Reminder polling runs every 5 seconds instead of 15 so alerts land closer to the exact 10/5 minute marks.

### Tests

- `npm test` now also covers settings normalization (alert duration and island opacity clamping).
