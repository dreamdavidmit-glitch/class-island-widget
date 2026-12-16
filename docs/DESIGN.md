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

The island is a floating capsule centered horizontally and anchored flush with the top edge of the primary work area. `WIDGET_CONTENT` in `src/main/main.js` holds the content sizes; the Electron window adds `WIDGET_PADDING` (24px) on every side for shadow and breathing room, and `WIDGET_SIZES` is derived from those two. The window's top padding extends above the work area so the visible capsule starts at the top edge. The capsule shadow is kept smaller than the padding so the transparent window never clips it into a visible rectangle. Matching content sizes, radii, and morph transitions live in `src/renderer/styles.css`.

Transitions use a 300ms spring morph for width, height, and radius, while the outgoing view fades in 150ms and the incoming view settles over 240ms. The transparent padding around the capsule is click-through: the main process tracks the cursor against the current content rect and toggles `setIgnoreMouseEvents` so desktop clicks land normally.

## Visual language

The interface is split into two deliberate halves: a paper-light workspace and a black hardware island.

- **Manager window — paper and ink.** Warm paper `#f3f1ec` holds white cards, hairline borders `#e4e0d8`, ink text `#16181d`, and a single electric blue accent `#2b59ff` for primary actions and focus. Green means local/saved, amber means unsaved or warning, red means destructive. There are no decorative gradients, glows, or blurred glass panels.
- **Island — hardware black.** Pure black keeps the widget visually close to a hardware island. Red marks time-sensitive or active states, blue marks in-class progress, yellow marks an approaching course, green marks a normal upcoming course, and neutral gray marks a completed week.
- **The mark** is a rounded black tile with three bars, one in the same electric blue, so the island and manager share one accent.
- Motion lasts only long enough to explain state change. Reduced-motion preferences disable decorative animation.

### Manager window

- A 232px paper sidebar holds the brand mark, the three sections, a live **NEXT** card driven by the confirmed schedule, and the local-only privacy card. The active section is an ink-black pill.
- Cards share an 18px radius, hairline borders, and a 22–24px padding rhythm; section headings carry a small icon or step chip, a one-line description, and at most one primary action.
- Inputs, selects, switches, and shortcut recorders all have explicit hover and focus-visible states. Empty states name the next action instead of leaving a blank area.
- The table keeps a sticky header, borderless rows that reveal a light field on hover, and a row-level remove action so OCR corrections never require leaving the page.
- Settings include **灵动岛停留时间** (`alertSeconds`, 5–30s, default 10s) and **灵动岛不透明度** (`islandOpacity`, 70–100%, default 94%). The opacity applies to the island's black capsule background only; text stays opaque.
- Section switches use a short translate/fade; reduced-motion preferences collapse it. The island's four states remain driven only by `data-mode` and `data-tone`.

## Interaction

- Hovering an idle or in-class island for 110ms opens the peek state; leaving it collapses back to the correct idle or in-class state after 220ms, and the in-class progress cannot override an open peek. The hover intent delay keeps a passer-by cursor from popping the panel.
- A reminder temporarily owns the island: it expands with a spring, plays the local chime, and keeps a circular ring around the icon depleting over the configured `alertSeconds`. The countdown pauses while the pointer is over the capsule and resumes when it leaves.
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
