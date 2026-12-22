# Plan

## Roadmap (bird's eye, 21 Dec 2026)

Done
- G-6 daily logging page, Google Sheet, Analysis, photos, corrections, home-screen install
- Daily cost email + missed-reading email (G-6)
- Bill upload: PDF + QR read on the phone, Bills / Bill History / Bill Accounts tabs, nicknames, all-in Rs per unit, rates follow bills (highest of 6 months), reminders from each meter's expected date

Next (in order unless re-prioritised)
0. Batched email: one email each morning with everything that happened (bills uploaded, rate changes, reminders, cost), instead of one email per bill
1. Put G-6 on ice: delete its daily trigger, clear Email to, rename sheet; upload the two G-6 Dec bills
2. ~~Park Road sheet: configurable readings~~ done 21 Dec 2026 (Settings > Layout = park-road; page builds boxes from the sheet; decimals check; G-6 unchanged, tested)
3. Park Road cost model: net metering (import minus export), two meters, daily email
4. Upload Park Road Dec bills into the Park Road sheet
5. Move location defaults (G-6 meter numbers etc.) out of the code

Later
- Device tracking (owner, 22 Dec 2026: later, fine for now). Start with device names: each device names itself on setup, every save carries it (Saved by column, Devices tab with last seen). Later, if needed, a separate link per device so one lost phone can be switched off without re-linking the others.
- Planning view: each per-unit charge across bills, projected yearly cost at safe rates
- Solar check: alert when the solar meter exports nothing (Dec 2026 bill: zero export)
- Cost per occupied room report (monthly), using bills + occupancy
- One page for both locations on the owner's phone (location switcher)
- Read meter numbers from photos automatically
- Gas bills (SNGPL) in the same Bills system
- A version other hotels could use with their own private sheet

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
  - Solar (net): 1.8.1 import peak, 1.8.2 import off-peak, 2.8.1 export peak, 2.8.2 export off-peak (rule: off-peak import is the highest, peak export stays near 0). Confirmed against the old form reading of 24 Jun 2026: June to Dec readings give 14,483 net units; the Jul-Dec bills charged 14,240.
  - Conventional (marquee): log 1.8.1 peak, 1.8.2 off-peak (import; owner's choice 22 Dec 2026). Check on the Jan 2027 bill whether IESCO reads 1.8 or 15.8 (15.8 would be about 7 higher off-peak). Its screen also shows 1.8.x (import) and 2.8.x (export); 22 Dec 2026: 1.8 = 1653 / 430 / 1223, 2.8 = 7 / 0 / 7, 15.8 = 1661 / 430 / 1230, so 15.8 = 1.8 + 2.8. The 7.0 export (about 280 units at MF 40) should not happen on a normal meter and is billed if IESCO uses 15.8. Owner: watch it, don't log it. June to Dec readings 30,629 units vs bills 31,072.
  - Solar export is credited: the Sep 2026 bill was -15,767 units / Rs -312,638, Oct also a credit. But the Dec bill (19 Nov to 19 Dec) shows zero export: the panels sent nothing to the grid for a month. Generation used on site never shows on the bill, so check the inverter's own daily kWh.
  - **Solar export reading on the bills is wrong (found 22 Dec 2026).** 2.8.2 history: 1259 (bill 17 Jun), 1286.14 (form 24 Jun), 1327.81 (bill 19 Aug; meter photo 1328.3), **1746 (bill 19 Sep: +418 in a month = 16,720 units, impossible for 49.9 kW)**, 1746 -> 1746 (Nov, Dec bills), 1553 (owner, Thu 18 Dec), 1556 (owner, 22 Dec). Real Sep reading was about 1346: the reader likely read 3 as 7. That gave the Sep credit (Rs -312,638). Since then real exports (about 8,300 units) were not credited because the meter is still below 1746. Rough: gained about Rs 420k in Sep, lost about Rs 450-480k since, and about Rs 500k more until the meter passes 1746, so correction is likely in our favour. Evidence: Aug bill meter photo, Sep bill, owner's Dec readings, and IESCO's own reader photo on the Dec 2026 bill (19 Dec 15:10) showing 2.8.2 = 1555.20 while that bill records 1746. Bills carry no remark or meter status; the reader just repeats 1746. Bill estimates: no export credit until corrected. Full report with account numbers, options and a draft complaint: private Claude doc "Park Road solar export misreading (IESCO, Sep 2026)", https://claude.ai/artifact/2i1QnAi2m96YCtpwPfUBh7 (kept out of this public repo).
  - The old Park Road form also logged gas, two generators (hours) and LPG cylinders. Owner, 21 Dec 2026: electricity only for now; gas and LPG later.
  - Zero-export check: the bill says export 1746 -> 1746 (off-peak) and 0 -> 0 (peak) between 19 Nov and 19 Dec. The meter is AMR-NON-COMM (read by hand), so confirm on the meter itself: 2.8.2 now vs 1746, and watch it at midday.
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

- Bill emails and the check screen show only the all-in cost per off-peak and peak unit (vs last bill) plus the fixed charge; the detailed charges stay in the Bills tab.
- Saved bill PDFs are named "<nickname> - <month> - <reference>.pdf"; nicknames per reference in the Bill Accounts tab.

- Bills: the owner uploads them (not reception), from phone or computer. Reminder email every other morning from each meter's expected date (last issue date + 1 month) until it is uploaded; sheet menu and page list reference numbers with Copy buttons and link to https://bill.pitc.com.pk/iescobill.
- Planning rates: highest of the last 6 bill months for every charge (owner chose this over latest bill, margin %, or trend). Setting can be changed.

- Keep G-6 data; pause rather than delete. Stop its daily email and missed-reading reminder.
- The live Apps Script in the G-6 sheet was newer than the repo (daily cost email, 9am missed-reading email, bill-based cost model). Copied into `Code.gs` on 21 Dec 2026; the repo is now the source of truth again.
- **One Google Sheet per location**, same code, similar names so they are easy to search:
  - Sheet: `Meter Log - G-6 90-A` (rename the existing one), `Meter Log - Park Road`
  - Drive photo/bill folders: `Meter Log - <location> - Photos`, `Meter Log - <location> - Bills`
- Park Road conventional meter: 2 readings, display 5 and 6, same convention as G-6.
- Park Road has 6 readings in total (solar 4 + conventional 2), so the code must stop assuming 4 fixed readings: readings become configurable per sheet.

## Done

- Rearranging (22 Dec 2026): pair/meter swap buttons replaced by (a) automatic fix that finds the placement matching the last readings, across meters with different numbers of readings, and (b) Rearrange mode: tap two boxes to swap. Works for G-6 and Park Road.

- Bill upload (21 Dec 2026): page reads PDF + QR on the phone, shows figures and rate changes, saves PDF to Drive, Bills and Bill History tabs, updates Settings rates, emails a summary; monthly reminder; sheet sidebar with Copy buttons. Tested on the four Dec 2026 bills.

- Daily cost email after each full reading, 9am email if a night was missed, billing-period estimate from bill readings and rates in Settings (Nov 2026; committed 21 Dec 2026).

- Logging page, Google Sheet backend, Analysis tab, photos, swap and correction, home-screen install (G-6).
