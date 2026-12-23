# Meter Log

A one-screen page for logging daily electricity meter readings (two meters, peak and off-peak) into a private Google Sheet.

The page itself holds no data. Readings live in your Google Sheet, and the page can only read or write them with the access key that is stored on the reception phone.

- `index.html` – the entry page (served by GitHub Pages)
- `Code.gs` – the Google Sheet backend (Google Apps Script)
- `vendor/` – PDF reader (pdf.js) and QR decoder (jsQR) used by the bill upload, kept here so the page needs no outside service

## One-time setup (about 5 minutes, on a computer)

1. Go to [sheets.new](https://sheets.new) and name the sheet, e.g. "Meter Log".
2. In the sheet: **Extensions > Apps Script**. Delete whatever is in the editor, paste all of `Code.gs`, and save.
3. Choose the function **setup** in the toolbar and press **Run**. Approve the permissions when asked (it needs the sheet, a Drive folder for photos, and the weather service).
4. **Deploy > New deployment > Web app**. Set *Execute as* **Me** and *Who has access* **Anyone**. Press Deploy and copy the **Web app URL** (it ends in `/exec`).
5. Back in the sheet, open the **Settings** tab and paste that URL into the **Web app URL** row. Fill in the peak and off-peak rates from your bill while you are there.
6. Reload the sheet, then use the menu **Meter Log > Reception setup link**. Open that link once on the reception phone and add the page to the home screen.

"Anyone" in step 4 only means the phone does not need a Google login. Every request is rejected unless it carries the access key.

## A second location (e.g. Park Road)

Each location has its own sheet with the same `Code.gs`. Name sheets alike so they are easy to find: "Meter Log - G-6 90-A", "Meter Log - Park Road".

1. Make the new sheet and do steps 1-5 above.
2. In its Settings tab, before the first reading, set:
   - **Layout** = `park-road` (Hotel/Big solar net meter with 1.8.1, 1.8.2, 2.8.1, 2.8.2, plus Marquee/Small meter with 1.8.1 and 1.8.2)
   - **Meter 1 name** = `Hotel / Big meter (solar)`, **Meter 2 name** = `Marquee / Small meter` (the page also shows where each one is: solar towards the road, marquee towards the building)
   - **Meter 1 multiplier** = 40, **Meter 2 multiplier** = 40
   - **Total rooms**, **Email to**
3. Make the reception setup link (step 6) and open it on the phone. A phone opened with the new link logs to the new sheet.

Numbers typed into the wrong boxes (even across meters) are spotted against the last readings, and one tap puts them right; **Rearrange numbers** lets reception tap two boxes to swap them by hand. The page then shows the right boxes for that sheet, asks for decimals on MF 40 meters, and warns when the solar export (2.8.2) has not moved. The daily cost email is still G-6 only; Park Road's comes next.

## Daily use

Open the page around 11pm, type the four readings and the rooms occupied tonight, press **Save**.

The top of the page says which night the reading is for. Until 5am it still means the night before, so a reading taken just after midnight lands on the right date. "Time meters were read" fills in by itself and can be changed if the numbers are typed in later. The sheet keeps three times per row: the time read, when the row was first saved, and when it was last saved.

- Each box shows the last reading and how much it has gone up.
- A reading that is lower than last time, far above normal, or unchanged turns amber or red and asks for confirmation. It can still be saved.
- Empty readings are allowed, with a confirmation.
- **Swap** buttons fix peak/off-peak or Meter 1/Meter 2 mix-ups in one tap, and the page suggests a swap when the numbers fit the other box.
- **Show last 3 entries > Edit** reopens an earlier day. Saving again replaces it, and the old values are kept in the **Changes** tab.
- Photos (or a voice note file) upload straight away and are filed by date in a Drive folder. They can be taken first and the numbers typed later.

## The sheet

| Tab | What it holds |
| --- | --- |
| Readings | One row per night: the four readings, rooms, note, flags, photo folder link, the time the meters were read, and when the row was first saved |
| Analysis | Units and energy cost per day and per occupied room, with outside temperature. Rebuilt automatically |
| Settings | Access key, rates, meter names, total rooms, flag sensitivity |
| Changes | Every correction, with old and new value |
| Weather | Daily high and low for Islamabad from Open-Meteo |
| Photos | A log of uploaded files |

Notes on the Analysis tab:

- A row covers the period from the previous reading to this one. "Per occupied room" uses the rooms recorded the night before, since those guests used most of that electricity.
- Energy cost is units × the rates in Settings. It leaves out taxes, fixed charges and fuel adjustments.
- You can correct numbers directly in the Readings tab. Analysis recalculates on edit, or use **Meter Log > Recalculate analysis**.

## Daily cost email

Menu **Meter Log > Turn on daily cost email** sets it up. After a night's readings are all saved, an email goes to the address in Settings > *Email to* with last night's units and cost, any unusual use, and an estimate of the bill for the current billing period. If no reading is saved, a 9am email the next morning says so. Rates, taxes, fixed charge, fuel adjustment and the latest bill readings live in the Settings tab.

To stop it (for example when a location is paused): Apps Script editor > **Triggers** (clock icon) > delete the `morningCostEmail` trigger, and clear Settings > *Email to*.

## Electricity bills

Bills are kept in the **Bills** tab (every figure on the bill, one row per bill) and **Bill History** (the 12 months of units, MDI, bill and payment printed on each bill). The PDFs go to a Drive folder named after the sheet, e.g. "Meter Log - Park Road - Bills".

Monthly routine (about 2 minutes):

1. Each meter's next bill is expected one month after its last bill's issue date. From that day, a reminder email goes out every other morning until that bill is uploaded. The sheet's menu **Meter Log > Bills: download and upload** shows the reference numbers with Copy buttons, and the entry page has them under **Upload electricity bills**.
2. Open https://bill.pitc.com.pk/iescobill, paste a reference number, download the bill as PDF.
3. On the entry page (phone or computer) tap **Upload electricity bills > Choose bill PDFs**. Each bill is read on the device (text plus the QR code, which holds the full charges breakdown), shown for checking, and saved when you press **Save bill**. Give each meter a nickname the first time; the PDF is saved in Drive as "<nickname> - <month> - <reference>.pdf", whatever the downloaded file was called. Nicknames live in the **Bill Accounts** tab.

The bill email and the check screen show the **cost of one off-peak and one peak unit with everything included** (rate, surcharges, fuel adjustment, taxes) and how it moved since that meter's last bill, plus the fixed monthly charge.

After each bill the sheet sets the rates in Settings (peak and off-peak rate, surcharges, fuel adjustment, tax %, fixed charge per kW) to the **highest value over the last 6 bill months**, so cost estimates stay on the safe side, and emails what changed. Settings > *Bills used for estimates* changes the 6; *Update rates from bills* = no stops the automatic update.

## Changing things later

- **Lost phone or staff change:** change the Access key in Settings, then make a new setup link.
- **Changed `Code.gs`:** paste the new file into the Apps Script editor, then Deploy > Manage deployments > edit > Version: New version. The URL stays the same. Saving alone does not update the live web app.

## Publishing changes (keep the branches in sync)

There are two branches and one copy in Google, and each has to be updated separately:

| What | Where it lives | How it goes live |
| --- | --- | --- |
| Source of truth | `main` branch | Commit here first |
| The live page | `gh-pages` branch | GitHub Pages serves this branch, not `main` |
| The sheet backend | The Apps Script project attached to the Google Sheet | Not updated by git at all |

After every change to `main`, copy it to `gh-pages`:

```
git push origin main
git push origin main:gh-pages
```

A change to `index.html` is only live after the second push. A change to `Code.gs` also needs the Apps Script step above. If the page and the script are changed together, update the script first so the page never calls something the backend does not have yet.

To drop the second branch, set Settings > Pages > Source to `main` / root in the GitHub repo and delete `gh-pages`.

## Meter display numbers

On both meters the display cycles through numbered screens. Screen **5** is the peak reading and screen **6** is the off-peak reading. The entry page shows these numbers next to each box.

The two Park Road meters are the same model and show many more codes. `meter-order.html` lists them in order, with how many are left until 1.8. It opens on a phone and prints on one A4 page.
