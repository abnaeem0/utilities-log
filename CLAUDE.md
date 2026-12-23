# utilities-log — structure

Meter logging for Embassy Lodge. Reception types daily meter readings into a phone page; they land in a private Google Sheet.

## Files

| File | What it is | How it goes live |
| --- | --- | --- |
| `index.html` | Entry page (GitHub Pages) | push `main`, then `main:gh-pages` |
| `Code.gs` | Google Sheet backend (Apps Script) | paste into the sheet's Apps Script, Deploy > Manage deployments > New version |
| `meter-order.html` | Printable order of the display codes on both Park Road meters (same model), for whoever reads them. No data | with `index.html` |
| `manifest.webmanifest`, `icon-*.png` | Home-screen install | with `index.html` |
| `vendor/` | pdf.js 4.10.38 and jsQR 1.4.0 (bill upload) | with `index.html` |
| `README.md` | Setup and daily use, for people | — |
| `PLAN.md` | Bugs, fixes, features, decisions | — |

## Locations

| Location | Status | Meters |
| --- | --- | --- |
| 90-A G-6/3 ("90 number") | Paused. Final reading 16 Dec 2026 at 06:13; handed over the evening of 16 Dec. Keep sheet, do not delete. | 2 meters, peak + off-peak each (display 5 = peak, 6 = off-peak). Meter 1 near Polyclinic, Meter 2 near Embassy Road |
| Park Road | Active from Dec 2026 | **Hotel / Big meter** = solar net meter, towards the road, MF 40: 1.8.1 = import peak, 1.8.2 = import off-peak, 2.8.1 = export peak, 2.8.2 = export off-peak. **Marquee / Small meter** = conventional, towards the building, MF 40: logged as 1.8.1 = peak import, 1.8.2 = off-peak import (owner's choice, 22 Dec 2026). Its screen also shows 2.8.x export and 15.8.x = import + export. Which one IESCO bills is to be checked on the Jan 2027 bill: if the bill's reading is about 7 above our 1.8 log, IESCO uses 15.8. It showed 7.0 on 2.8.2 on 22 Dec 2026 (about 280 units out through a normal meter): owner watching, not logged. Confirmed from the 24 Jun 2026 form readings vs the Dec 2026 bills (units reconcile within 2%). |

## Layouts

- `LAYOUTS` in `Code.gs` defines each sheet's registers (key, label, code, peak/off, import/export). Settings > Layout picks one. Readings and Analysis columns, the page's boxes and all checks follow it. `g6` must keep producing the original columns (tested against the old code).
- Cost email and the billing-period estimate are still G-6 only.

## Bills

- The page reads a bill PDF in the browser: text pieces (`tokens`) plus the QR code text, found as an embedded image. `parseBill()` in `Code.gs` turns them into one record; it is pure and tested in Node against real bills.
- Settings rates follow the bills: each at its highest over the last N bill months (`planningRates`). Owner's choice, for safe financial planning.

## Rules

- This repo is PUBLIC (GitHub Pages). No account/reference/consumer numbers, names or bill PDFs here; reports with those go in private Claude docs, linked from PLAN.md.
- Readings and occupancy are private: nothing in this repo holds data. The page only talks to the sheet with the access key.
- Ease of use for reception comes first. Run decisions past the owner.
- Bill estimates: prefer overestimating (higher fixed charge and fuel surcharge).
- Update `Code.gs` in the sheet before pushing a page that needs the new backend.
