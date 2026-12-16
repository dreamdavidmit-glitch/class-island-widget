# Dynamic Island design notes

## Purpose

The island should answer the next time-sensitive question without becoming another dashboard. Schedule editing and OCR correction belong in the manager window; the island stays quiet until a course needs attention.

## States

| State | Size | Information |
| --- | --- | --- |
| Idle | 206 × 44 | Next course and start time |
| Peek | 486 × 126 | Next course details and management actions |
| Alert | 520 × 132 | 10/5 minute warning, room, note, and ten-second lifetime bar |
| In class | 452 × 78 | Course, room, remaining time, and live progress |

The Electron window dimensions live in `WIDGET_SIZES` inside `src/main/main.js`. Matching island dimensions and transitions live in `src/renderer/styles.css`.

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
- Section switches use a short translate/fade; reduced-motion preferences collapse it. The island's four states remain driven only by `data-mode` and `data-tone`.

## Interaction

- Hovering an idle island opens the peek state.
- Leaving the island returns it to the correct idle or in-class state.
- Double-clicking opens schedule management.
- A reminder temporarily owns the island for ten seconds, even if the manager is closed.
- Global shortcuts provide the same actions without requiring pointer interaction.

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
