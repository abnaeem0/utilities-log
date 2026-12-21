# Plan

## Now (Dec 2026)

1. **G-6 final bill** — record the last bill for 90-A G-6/3 (last reading 15 Dec, handed over evening of 16 Dec). Put the G-6 sheet on ice, do not delete.
2. **Bill records** — a way to save every bill and all its data (billing period, readings, units, tariff rates, fixed charges, fuel adjustment, taxes, total), so tariff and charge changes can be tracked over time. Backfill any earlier bills.
3. **Park Road logging** — same daily system for the new location: solar/net meter (1.8.1, 1.8.2, 2.8.1, 2.8.2) and conventional meter.

## Open questions

- Which of display 5 / 6 on the Park Road conventional meter is peak? Check against the bill.
- Which solar registers are peak vs off-peak (1.8.1 / 1.8.2 import, 2.8.1 / 2.8.2 export)? Check against the bill.

## Decisions

- Keep G-6 data; pause rather than delete. Stop its daily email and missed-reading reminder.
- **The live Apps Script in the G-6 sheet is newer than `Code.gs` here**: it sends a daily cost email and a reminder email when a reading is missed. Copy it into the repo before any code change.
- **One Google Sheet per location**, same code, similar names so they are easy to search:
  - Sheet: `Meter Log - G-6 90-A` (rename the existing one), `Meter Log - Park Road`
  - Drive photo/bill folders: `Meter Log - <location> - Photos`, `Meter Log - <location> - Bills`
- Park Road conventional meter: 2 readings, display 5 and 6, same convention as G-6.
- Park Road has 6 readings in total (solar 4 + conventional 2), so the code must stop assuming 4 fixed readings: readings become configurable per sheet.

## Done

- Logging page, Google Sheet backend, Analysis tab, photos, swap and correction, home-screen install (G-6).
