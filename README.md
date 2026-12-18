# Blind Schedule Cards

Two dashboard add-ons for running motorised blinds on a monthly timetable in Home Assistant:

![Blind cards showing the next action with rule pills](images/cards.png)

![Timetable editor](images/editor.png)

- **Blind timetable editor** (`custom:blind-timetable-card`): edit each schedule's open and close times for every month, with separate weekday and weekend times and before/after clock-change rows for March and October. Set a rule per mode (Room occupied, Guests present, Away, Holiday, Halloween, Christmas), keep notes, and switch a schedule on or off. The row that applies today is highlighted.
- **Blind next action** (`custom:blind-plan-feature`): a card feature row that shows a blind's next scheduled action, with coloured pills for the rules affecting it.

These are front-end cards only. They read and write `input_text` and `input_boolean` helpers; the scheduling itself (working out times and moving the blinds) is done by your own automations. The helper formats are documented below so you can build or adapt that logic.

## Installation

### Marketplace (Home Assistant 2026.11 and later) or HACS

1. Open **Settings > Marketplace** (or HACS on older versions).
2. Choose **Add from link** (HACS: **Custom repositories**) and enter `https://github.com/brianq-prog/lovelace-blind-schedule-cards`, category **Dashboard**.
3. Install **Blind Schedule Cards**, then hard refresh your browser.

### Manual

Copy `dist/blind-schedule-cards.js` to `/config/www/`, then add it under **Settings > Dashboards > Resources** as `/local/blind-schedule-cards.js` with type **JavaScript module**.

## Timetable editor

```yaml
type: custom:blind-timetable-card
schedules:
  - key: living_room
    name: Living Room
  - key: master_bedroom
    name: Master Bedroom
    conditions: [occupied, guests, away, holiday, halloween, christmas]
    hint: Room occupied follows the Bedroom 1 flag.
```

| Option | Default | Description |
|---|---|---|
| `schedules` | required | List of schedules shown as tabs. |
| `schedules[].key` | required | Middle part of the schedule's helper entity IDs. |
| `schedules[].name` | the key | Tab and heading label. |
| `schedules[].conditions` | `[guests, away, holiday, halloween, christmas]` | Which mode rules to show. Add `occupied` for rooms with an occupancy flag. |
| `schedules[].hint` | none | Extra help text shown under the rules. |
| `prefix` | `blinds_schedule_` | Prefix of the helper entity IDs. |
| `title` | none | Optional title above the tabs. |

### Helpers each schedule needs

For a schedule with key `living_room` and the default prefix:

| Entity | Type | Content |
|---|---|---|
| `input_text.blinds_schedule_living_room_weekday_open` | text, max 255 | 14 comma-separated `HH:MM` times |
| `input_text.blinds_schedule_living_room_weekday_close` | text, max 255 | as above |
| `input_text.blinds_schedule_living_room_weekend_open` | text, max 255 | as above |
| `input_text.blinds_schedule_living_room_weekend_close` | text, max 255 | as above |
| `input_text.blinds_schedule_living_room_settings` | text, max 255 | JSON rules, for example `{"away":"random","christmas":"late_close"}` |
| `input_text.blinds_schedule_living_room_notes` | text, max 255 | free text |
| `input_boolean.blinds_schedule_living_room_active` | toggle | schedule on or off |

The 14 rows are: Jan, Feb, Mar before clocks change, Mar after, Apr, May, Jun, Jul, Aug, Sep, Oct before clocks change, Oct after, Nov, Dec.

Rule values: `none`, `random`, `late_close`, `ignore_open`, `favourite`. Do not set an `initial` value on the text helpers, or Home Assistant will reset them on every restart.

## Next action feature

Add it to any card that supports features (for example the tile card or a Mushroom v5 template card) whose entity is a cover:

```yaml
features:
  - type: custom:blind-plan-feature
```

By default it reads `input_text.<cover object id>_plan`, after removing a trailing `_status`. So `cover.living_room_roller_status` reads `input_text.living_room_roller_plan`.

| Option | Default | Description |
|---|---|---|
| `plan_entity` | derived from the card's entity | Read this plan helper instead. |
| `strip_suffix` | `_status` | Suffix removed from the cover's object ID before adding `_plan`. Use `""` to keep the ID as is. |
| `dry_run_entity` | `input_boolean.blinds_dry_run` | When on, a Dry run pill is shown. |
| `indent` | 44 | Left indent in pixels, to line the text up with the card's secondary line. |
| `colors` | built in | Override pill colours, for example `colors: { christmas: "#2e7d32" }`. |

The row's spacing can also be tuned with the CSS variables `--bpf-indent` and `--bpf-margin`.

### Plan helper format

Your automation writes one JSON object per blind (keep it under 255 characters):

```json
{"o":"2026-12-19 09:00","c":"2026-12-18 23:00","ca":"favourite","ot":"","ct":"Halloween, Christmas","om":"","st":"ok"}
```

| Key | Meaning |
|---|---|
| `o`, `c` | Next open and next close, `YYYY-MM-DD HH:MM` local time, or empty. |
| `ca` | Close action: `close` or `favourite`. |
| `ot`, `ct` | Comma-separated rule labels affecting the open and the close, for example `Away ±10`. |
| `om` | Reason the open is left to you, for example `Occupied`; empty if not. |
| `st` | `ok`, `paused`, `inactive` (schedule off) or `none` (no valid times). |

Pill colours: Manual amber, Occupied indigo, Guest and Guests purple, Away blue, Holiday teal, Halloween orange, Christmas red, Paused and Dry run grey.

## Licence

MIT
