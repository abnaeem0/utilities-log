# utilities-log — structure

Meter logging for Embassy Lodge. Reception types daily meter readings into a phone page; they land in a private Google Sheet.

## Files

| File | What it is | How it goes live |
| --- | --- | --- |
| `index.html` | Entry page (GitHub Pages) | push `main`, then `main:gh-pages` |
| `Code.gs` | Google Sheet backend (Apps Script) | paste into the sheet's Apps Script, Deploy > Manage deployments > New version |
| `manifest.webmanifest`, `icon-*.png` | Home-screen install | with `index.html` |
| `README.md` | Setup and daily use, for people | — |
| `PLAN.md` | Bugs, fixes, features, decisions | — |

## Locations

| Location | Status | Meters |
| --- | --- | --- |
| 90-A G-6/3 ("90 number") | Paused. Final reading 16 Dec 2026 at 06:13; handed over the evening of 16 Dec. Keep sheet, do not delete. | 2 meters, peak + off-peak each (display 5 = peak, 6 = off-peak). Meter 1 near Polyclinic, Meter 2 near Embassy Road |
| Park Road | Active from Dec 2026 | Solar (net) meter towards the road: 1.8.1, 1.8.2, 2.8.1, 2.8.2. Conventional meter towards the building |

## Rules

- Readings and occupancy are private: nothing in this repo holds data. The page only talks to the sheet with the access key.
- Ease of use for reception comes first. Run decisions past the owner.
- Bill estimates: prefer overestimating (higher fixed charge and fuel surcharge).
- Update `Code.gs` in the sheet before pushing a page that needs the new backend.
