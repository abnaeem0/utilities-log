# Plan

## Now (Dec 2026)

1. **G-6 final bill** — record the last bill for 90-A G-6/3. Final logged reading: 16 Dec 2026, 06:13 (row dated 2026-12-16 in the G-6 sheet). Handed over the evening of 16 Dec, so about 12 hours of use after that reading are not logged. Put the G-6 sheet on ice, do not delete.
2. **Bill records** — built 21 Dec 2026 (see Done). Owner to paste `Code.gs`, deploy a new version, then upload the two G-6 Dec bills; Park Road bills go into the Park Road sheet once it exists.
3. **Park Road logging** — same daily system for the new location: solar/net meter (1.8.1, 1.8.2, 2.8.1, 2.8.2) and conventional meter.

## What the Dec 2026 IESCO bills show

- **The QR code in the middle of every IESCO bill holds the full breakdown as text**: units, variable charge, fixed charge, F.C. surcharge, QTA, each tax (GST, ITAX, ETAX, FTAX, RSTAX...), FFCA and its taxes, and the rate x units lines. Reading the QR plus the PDF text gives every number on the bill with no OCR. The dense QR needs a strong decoder (OpenCV's basic one failed on one bill; WeChat/ZXing-class decoders read all).
- Each bill also carries 12 months of history (MDI, units, bill, payment) — usable to backfill.
- Tariff A-2C(06)T unchanged: off-peak 35.15, peak 43.82 Rs/unit, fixed Rs 1,250 per billed kW.
- Changed since Oct 2026 bills: QTA 0.52 -> 0.925 Rs/unit; FFCA all-in 2.01 -> about 4.45 (G-6) / 4.69 (Park Road) Rs/unit. F.C. surcharge still 3.23.
- Taxes as % of energy charges: G-6 55.3%, Park Road 63.5-63.8% (Park Road bills add RSTAX).
- On the bill the first KWH row is off-peak, the second peak.
- **Park Road meters have MF 40**: every 1.00 on the display is 40 units, so reception must type the decimals.
  - Conventional: off-peak register is the bigger number (about 1220), peak the smaller (about 430).
  - Solar (net): import off-peak about 2923, import peak about 1012, export off-peak about 1746, export peak 0. Which OBIS code (1.8.1/1.8.2/2.8.1/2.8.2) is which to be confirmed from a live reading.
  - Solar exported nothing this period (export registers unchanged).
- G-6 final bills: Polyclinic meter read 19 Dec, Embassy Road meter read 17 Dec. Peak on both matches our final log; off-peak is 9 and 32 units above it — about 41 units used after we left (roughly Rs 2,700 all-in at off-peak rates).
- QTA per unit differs slightly between bills read on different days (0.88 on the 17 Dec bill, 0.925 on 19 Dec bills): take the higher one for estimates.

## Later

- Planning view: trend of each per-unit charge across bills, and what next year's bills would cost at the safe rates.
- The highest-of rule only sees bills on file: Oct 2026 tax % (55.53, typed by hand) drops to 55.4 when the Dec G-6 bills go in.

## Open questions


- Next `Code.gs` version: move location-specific defaults (G-6 meter numbers, bill readings, rates) out of the code and into each sheet's Settings only.

- Which of display 5 / 6 on the Park Road conventional meter is peak? Check against the bill.
- Which solar registers are peak vs off-peak (1.8.1 / 1.8.2 import, 2.8.1 / 2.8.2 export)? Check against the bill.

## Decisions

- Bills: the owner uploads them (not reception). Reminder email from the 20th, every other morning, until each reference has this month's bill; sheet menu and page list reference numbers with Copy buttons and link to https://bill.pitc.com.pk/iescobill.
- Planning rates: highest of the last 6 bill months for every charge (owner chose this over latest bill, margin %, or trend). Setting can be changed.

- Keep G-6 data; pause rather than delete. Stop its daily email and missed-reading reminder.
- The live Apps Script in the G-6 sheet was newer than the repo (daily cost email, 9am missed-reading email, bill-based cost model). Copied into `Code.gs` on 21 Dec 2026; the repo is now the source of truth again.
- **One Google Sheet per location**, same code, similar names so they are easy to search:
  - Sheet: `Meter Log - G-6 90-A` (rename the existing one), `Meter Log - Park Road`
  - Drive photo/bill folders: `Meter Log - <location> - Photos`, `Meter Log - <location> - Bills`
- Park Road conventional meter: 2 readings, display 5 and 6, same convention as G-6.
- Park Road has 6 readings in total (solar 4 + conventional 2), so the code must stop assuming 4 fixed readings: readings become configurable per sheet.

## Done

- Bill upload (21 Dec 2026): page reads PDF + QR on the phone, shows figures and rate changes, saves PDF to Drive, Bills and Bill History tabs, updates Settings rates, emails a summary; monthly reminder; sheet sidebar with Copy buttons. Tested on the four Dec 2026 bills.

- Daily cost email after each full reading, 9am email if a night was missed, billing-period estimate from bill readings and rates in Settings (Nov 2026; committed 21 Dec 2026).

- Logging page, Google Sheet backend, Analysis tab, photos, swap and correction, home-screen install (G-6).
