# Plan

## Now (Dec 2026)

1. **G-6 final bill** — record the last bill for 90-A G-6/3. Final logged reading: 16 Dec 2026, 06:13 (row dated 2026-12-16 in the G-6 sheet). Handed over the evening of 16 Dec, so about 12 hours of use after that reading are not logged. Put the G-6 sheet on ice, do not delete.
2. **Bill records** — a way to save every bill and all its data (billing period, readings, units, tariff rates, fixed charges, fuel adjustment, taxes, total), so tariff and charge changes can be tracked over time. Backfill any earlier bills.
3. **Park Road logging** — same daily system for the new location: solar/net meter (1.8.1, 1.8.2, 2.8.1, 2.8.2) and conventional meter.

## Open questions

- Next `Code.gs` version: move location-specific defaults (G-6 meter numbers, bill readings, rates) out of the code and into each sheet's Settings only.

- Which of display 5 / 6 on the Park Road conventional meter is peak? Check against the bill.
- Which solar registers are peak vs off-peak (1.8.1 / 1.8.2 import, 2.8.1 / 2.8.2 export)? Check against the bill.

## Decisions

- Keep G-6 data; pause rather than delete. Stop its daily email and missed-reading reminder.
- The live Apps Script in the G-6 sheet was newer than the repo (daily cost email, 9am missed-reading email, bill-based cost model). Copied into `Code.gs` on 21 Dec 2026; the repo is now the source of truth again.
- **One Google Sheet per location**, same code, similar names so they are easy to search:
  - Sheet: `Meter Log - G-6 90-A` (rename the existing one), `Meter Log - Park Road`
  - Drive photo/bill folders: `Meter Log - <location> - Photos`, `Meter Log - <location> - Bills`
- Park Road conventional meter: 2 readings, display 5 and 6, same convention as G-6.
- Park Road has 6 readings in total (solar 4 + conventional 2), so the code must stop assuming 4 fixed readings: readings become configurable per sheet.

## Done

- Daily cost email after each full reading, 9am email if a night was missed, billing-period estimate from bill readings and rates in Settings (Nov 2026; committed 21 Dec 2026).

- Logging page, Google Sheet backend, Analysis tab, photos, swap and correction, home-screen install (G-6).
