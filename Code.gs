/**
 * Meter Log – Google Sheet backend.
 *
 * One-time setup (see README.md):
 *   1. Paste this file into Extensions > Apps Script of a new Google Sheet.
 *   2. Run the function `setup` once and approve the permissions.
 *   3. Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).
 *   4. Paste the Web app URL into the Settings tab, then use the
 *      "Meter Log" menu > "Reception setup link".
 */

var TAB = { R: 'Readings', S: 'Settings', A: 'Analysis', C: 'Changes', W: 'Weather', P: 'Photos' };
var FIELDS = ['m1p', 'm1o', 'm2p', 'm2o'];
var R_HEAD = ['Date', 'Saved at', 'Meter 1 Peak', 'Meter 1 Off-peak', 'Meter 2 Peak', 'Meter 2 Off-peak',
  'Rooms occupied (that night)', 'Note', 'Flags', 'Photos', 'Time read', 'First saved at'];
var A_HEAD = ['Date', 'Days since last reading', 'Peak units / day', 'Off-peak units / day', 'Total units / day',
  'Energy cost Rs / day', 'Rooms occupied (night before)', 'Rooms occupied (this night)',
  'Units per occupied room', 'Rs per occupied room', 'Temp high C', 'Temp low C',
  'Meter 1 units / day', 'Meter 2 units / day', 'Complete?'];

var SETTINGS = [
  ['Access key', '', 'Secret the reception phone uses. Change it to lock out an old phone.'],
  ['Web app URL', '', 'Paste the URL you get from Deploy > New deployment (ends in /exec).'],
  ['Page URL', 'https://abnaeem0.github.io/utilities-log/', 'Where the entry page lives.'],
  ['Total rooms', 8, ''],
  ['Meter 1 name', 'Meter 1', 'Shown on the entry page, e.g. "Left side".'],
  ['Meter 2 name', 'Meter 2', ''],
  ['Meter 1 multiplier', 1, 'Leave at 1 unless the bill shows a multiplying factor (MF).'],
  ['Meter 2 multiplier', 1, ''],
  ['Peak rate Rs per unit', 43.82, 'From your bill (BILL CALC in the QR code). Before tax.'],
  ['Off-peak rate Rs per unit', 35.15, ''],
  ['Jump flag (times normal)', 3, 'Flag a reading when the day\'s use is this many times the usual.'],
  ['Latitude', 33.6844, 'For outside temperature (Islamabad).'],
  ['Longitude', 73.0479, ''],
  ['Photo folder ID', '', 'Filled in automatically on first photo.'],
  // ---- Daily cost email (added Nov 2026) ----
  ['Email to', 'abubakarnaeem0@gmail.com', 'Daily cost email. Several addresses: separate with commas. Blank = no email.'],
  ['Email alert (times normal)', 1.5, 'The email warns when a meter uses this many times its usual (e.g. a geyser left on).'],
  ['Surcharges Rs per unit', 3.75, 'Added to every unit before tax: F.C. surcharge 3.23 + QTA 0.52 (Oct 26 bills).'],
  ['Tax %', 55.53, 'All taxes as % of energy + fixed charges (GST 18 + ET 17 + IT ~16.5 + FTAX 4). Higher of the two Oct 26 bills.'],
  ['Fixed charge Rs per kW', 1250, 'Monthly, times the max demand (MDI) below.'],
  ['Fuel adjustment Rs per unit', 2.01, 'FPA incl. its tax, per unit. Oct 26: 2.01 (meter 78702) and 1.61 (meter 3191601); the higher one is used. Changes every month.'],
  ['Meter 1 bill meter no.', 78702, 'Polyclinic side. If readings show the bills belong the other way round, the sheet swaps the Meter 1 / Meter 2 bill rows by itself.'],
  ['Meter 1 bill reading date', '2026-10-19', 'READING DATE on the latest bill. Billing periods repeat monthly from it.'],
  ['Meter 1 bill off-peak reading', 14978, 'PRESENT reading, off-peak (O) row of KWH.'],
  ['Meter 1 bill peak reading', 3039, 'PRESENT reading, peak (P) row of KWH.'],
  ['Meter 1 max demand kW', 31, 'Fixed charge = this x Rs per kW. Use the highest MDI on recent bills, not a lower month.'],
  ['Meter 2 bill meter no.', 3191601, 'Embassy Road side.'],
  ['Meter 2 bill reading date', '2026-10-17', ''],
  ['Meter 2 bill off-peak reading', 83584, ''],
  ['Meter 2 bill peak reading', 17342, ''],
  ['Meter 2 max demand kW', 20, ''],
  ['Last email sent for', '', 'Filled in automatically.']
];
var BILL_KEYS = ['bill meter no.', 'bill reading date', 'bill off-peak reading', 'bill peak reading', 'max demand kW'];

/* ------------------------------------------------------------------ */
/* Pure logic (no Google services) – also unit-tested outside Sheets.  */
/* ------------------------------------------------------------------ */

function dayDiff(a, b) { // b - a in days, both 'yyyy-MM-dd'
  var pa = a.split('-'), pb = b.split('-');
  return Math.round((Date.UTC(+pb[0], pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], pa[1] - 1, +pa[2])) / 86400000);
}

function numOrNull(x) {
  if (x === '' || x === null || x === undefined) return null;
  var n = typeof x === 'number' ? x : parseFloat(String(x).replace(/[, ]/g, ''));
  return isFinite(n) ? n : null;
}

/** Last non-blank value of each register strictly before `date`. */
function prevFor(rows, date) {
  var out = [null, null, null, null];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].date >= date) break;
    for (var f = 0; f < 4; f++) {
      if (rows[i].v[f] !== null) out[f] = { value: rows[i].v[f], date: rows[i].date };
    }
  }
  return out;
}

/** Per-day change of one register for every row (null when unknown). */
function perDay(rows, f) {
  var out = [], last = null;
  for (var i = 0; i < rows.length; i++) {
    var v = rows[i].v[f];
    if (v !== null && last !== null) {
      var d = dayDiff(last.date, rows[i].date);
      out.push(d > 0 ? { perDay: (v - last.value) / d, days: d } : null);
    } else out.push(null);
    if (v !== null) last = { value: v, date: rows[i].date };
  }
  return out;
}

/** Usual daily use of each register: median of the last 7 good days before `date`. */
function typicalFor(rows, date) {
  var before = rows.filter(function (r) { return r.date < date; });
  return [0, 1, 2, 3].map(function (f) {
    var d = perDay(before, f).filter(function (x) { return x && x.perDay >= 0; })
      .map(function (x) { return x.perDay; }).slice(-7);
    if (d.length < 3) return null;
    d.sort(function (a, b) { return a - b; });
    var m = Math.floor(d.length / 2);
    return d.length % 2 ? d[m] : (d[m - 1] + d[m]) / 2;
  });
}

function round(x, dp) { var p = Math.pow(10, dp); return Math.round(x * p) / p; }

/** Rows for the Analysis tab. */
function analysisRows(rows, s, weather) {
  var pd = [0, 1, 2, 3].map(function (f) { return perDay(rows, f); });
  var mult = [s.mult1, s.mult1, s.mult2, s.mult2];
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var u = [0, 1, 2, 3].map(function (f) { return pd[f][i] ? pd[f][i].perDay * mult[f] : null; });
    var days = Math.max.apply(null, [0, 1, 2, 3].map(function (f) { return pd[f][i] ? pd[f][i].days : 0; }));
    var complete = u.every(function (x) { return x !== null; });
    var peak = complete ? u[0] + u[2] : '';
    var off = complete ? u[1] + u[3] : '';
    var total = complete ? peak + off : '';
    var cost = (complete && s.peakRate !== null && s.offRate !== null) ? peak * s.peakRate + off * s.offRate : '';
    var roomsPrev = rows[i - 1].rooms, roomsNow = rows[i].rooms;
    var w = weather[rows[i].date] || {};
    out.push([
      rows[i].date,
      days || '',
      peak === '' ? '' : round(peak, 2),
      off === '' ? '' : round(off, 2),
      total === '' ? '' : round(total, 2),
      cost === '' ? '' : round(cost, 0),
      roomsPrev === null ? '' : roomsPrev,
      roomsNow === null ? '' : roomsNow,
      (total !== '' && roomsPrev) ? round(total / roomsPrev, 2) : '',
      (cost !== '' && roomsPrev) ? round(cost / roomsPrev, 0) : '',
      w.hi === undefined ? '' : w.hi,
      w.lo === undefined ? '' : w.lo,
      (u[0] !== null && u[1] !== null) ? round(u[0] + u[1], 2) : '',
      (u[2] !== null && u[3] !== null) ? round(u[2] + u[3], 2) : '',
      complete ? 'yes' : 'no'
    ]);
  }
  return out;
}

/** What the entry page needs to show for one date. */
function statusFor(rows, date, s, photoCounts) {
  var entry = null;
  rows.forEach(function (r) { if (r.date === date) entry = r; });
  var hist = rows.slice(-3).reverse().map(function (r) {
    return { date: r.date, v: r.v, rooms: r.rooms, note: r.note, flags: r.flags, time: r.time || '' };
  });
  return {
    ok: true,
    date: date,
    names: [s.name1, s.name2],
    totalRooms: s.totalRooms,
    jump: s.jump,
    entry: entry ? { v: entry.v, rooms: entry.rooms, note: entry.note, time: entry.time || '' } : null,
    prev: prevFor(rows, date),
    typical: typicalFor(rows, date),
    history: hist,
    photos: photoCounts[date] || 0
  };
}

/* ---------------------------- Cost model --------------------------- */

function addDays(d, k) {
  var p = d.split('-'), t = new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + k));
  return t.getUTCFullYear() + '-' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + t.getUTCDate()).slice(-2);
}

function addMonths(d, k) { // 'yyyy-MM-dd' + k months, day clipped to month length
  var p = d.split('-'), y = +p[0], m = +p[1] - 1 + k, day = +p[2];
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  var len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  var dd = Math.min(day, len);
  return y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + dd).slice(-2);
}

/** Billing period (from one meter reading date to the next) that contains `date`. */
function periodFor(billDate, date) {
  var start = billDate;
  while (addMonths(start, 1) <= date) start = addMonths(start, 1);
  var end = addMonths(start, 1);
  return { start: start, end: end, days: dayDiff(start, end) };
}

/** Register value on `date`, interpolated between known points (sorted by date). */
function valueAt(points, date) {
  var before = null, after = null;
  for (var i = 0; i < points.length; i++) {
    if (points[i].date === date) return points[i].value;
    if (points[i].date < date) before = points[i];
    else if (!after) after = points[i];
  }
  if (before && after) {
    var t = dayDiff(before.date, date) / dayDiff(before.date, after.date);
    return before.value + (after.value - before.value) * t;
  }
  return before ? before.value : after ? after.value : null;
}

/** True when the meter's latest off-peak reading fits after that bill's reading. */
function fitsBill_(latest, bill) {
  return latest !== null && bill.off !== null && latest >= bill.off && latest - bill.off < 50000;
}

/** Should the Meter 1 / Meter 2 bill settings be swapped? Decided from latest off-peak readings. */
function billsSwapped(rows, bills) {
  var last = [null, null];
  rows.forEach(function (r) { if (r.v[1] !== null) last[0] = r.v[1]; if (r.v[3] !== null) last[1] = r.v[3]; });
  var asIs = fitsBill_(last[0], bills[0]) && fitsBill_(last[1], bills[1]);
  var swapped = fitsBill_(last[0], bills[1]) && fitsBill_(last[1], bills[0]);
  return swapped && !asIs;
}

/** All-in rupees per unit (energy + per-unit surcharges, with tax). */
function unitRates(s) {
  var tax = 1 + s.taxPct / 100;
  var fpa = s.fpa || 0;
  return { peak: (s.peakRate + s.surcharge) * tax + fpa, off: (s.offRate + s.surcharge) * tax + fpa, tax: tax };
}

/**
 * Cost report for the night of `night` (the reading taken that evening).
 * rows: sorted readings; s: settings incl. s.bills[0..1] = {no, date, off, peak, kw}.
 */
function costReport(rows, s, night) {
  rows = rows.filter(function (r) { return r.date <= night; });
  var rate = unitRates(s);
  var tonight = null;
  rows.forEach(function (r) { if (r.date === night) tonight = r; });
  var typical = typicalFor(rows, night);
  var meters = [0, 1].map(function (m) {
    var fp = m * 2, fo = m * 2 + 1, bill = s.bills[m];
    var out = { name: m ? s.name2 : s.name1, billNo: bill.no, missing: [], alerts: [] };
    var fixedMonth = bill.kw * s.perKw * rate.tax;

    // Last night: change since the previous reading of each register.
    var prev = prevFor(rows, night);
    var gap = 0, units = { peak: null, off: null };
    [['peak', fp], ['off', fo]].forEach(function (x) {
      var now = tonight ? tonight.v[x[1]] : null;
      if (now === null) { out.missing.push(x[0] === 'peak' ? 'peak (5)' : 'off-peak (6)'); return; }
      var p = prev[x[1]];
      if (!p) return;
      units[x[0]] = now - p.value;
      gap = Math.max(gap, dayDiff(p.date, night));
      if (now < p.value) out.alerts.push((x[0] === 'peak' ? 'Peak' : 'Off-peak') + ' reading is lower than last time - check it.');
      var t = typical[x[1]], per = (now - p.value) / Math.max(1, dayDiff(p.date, night));
      if (t !== null && t > 0 && per >= t * s.alert) {
        out.alerts.push((x[0] === 'peak' ? 'Peak' : 'Off-peak') + ' use is ' + round(per / t, 1) +
          'x normal (' + Math.round(per) + ' units vs usual ' + Math.round(t) + ').');
      }
    });

    // Billing period so far, from the bill reading through logged readings.
    var latest = null;
    rows.forEach(function (r) { if (r.v[fp] !== null && r.v[fo] !== null) latest = r; });
    if (latest && bill.date && bill.off !== null && bill.peak !== null) {
      var per = periodFor(bill.date, latest.date);
      var pts = function (f, bv) {
        return [{ date: bill.date, value: bv }].concat(rows.filter(function (r) { return r.v[f] !== null && r.date > bill.date; })
          .map(function (r) { return { date: r.date, value: r.v[f] }; }));
      };
      var startPk = valueAt(pts(fp, bill.peak), per.start), startOff = valueAt(pts(fo, bill.off), per.start);
      var elapsed = dayDiff(per.start, latest.date);
      var uPk = latest.v[fp] - startPk, uOff = latest.v[fo] - startOff;
      var energy = uPk * rate.peak + uOff * rate.off;
      // Rest of the period at the recent rate (last 7 days, which may reach into the previous period).
      var w = addDays(latest.date, -7);
      if (w < bill.date) w = bill.date;
      var wd = dayDiff(w, latest.date), perDayRs = null;
      if (wd > 0) {
        perDayRs = ((latest.v[fp] - valueAt(pts(fp, bill.peak), w)) * rate.peak +
          (latest.v[fo] - valueAt(pts(fo, bill.off), w)) * rate.off) / wd;
      }
      out.period = {
        start: per.start, end: per.end, days: per.days, elapsed: elapsed, through: latest.date,
        units: uPk + uOff,
        soFar: energy + fixedMonth * elapsed / per.days,
        projected: perDayRs === null ? null : energy + perDayRs * (per.days - elapsed) + fixedMonth
      };
    }
    if (units.peak !== null && units.off !== null) {
      out.units = units.peak + units.off; out.peak = units.peak; out.off = units.off; out.days = gap;
      out.cost = units.peak * rate.peak + units.off * rate.off +
        fixedMonth / (out.period ? out.period.days : 30) * gap;
    }
    return out;
  });
  var both = meters.every(function (m) { return m.cost !== undefined; });
  var proj = meters.every(function (m) { return m.period && m.period.projected !== null; });
  return {
    night: night, meters: meters, rooms: tonight ? tonight.rooms : null,
    roomsBefore: (function () { var r = null; rows.forEach(function (x) { if (x.date < night && x.rooms !== null) r = x.rooms; }); return r; })(),
    units: both ? meters[0].units + meters[1].units : null,
    cost: both ? meters[0].cost + meters[1].cost : null,
    soFar: meters.every(function (m) { return m.period; }) ? meters[0].period.soFar + meters[1].period.soFar : null,
    projected: proj ? meters[0].period.projected + meters[1].period.projected : null,
    rate: rate
  };
}

function rs_(x) { return 'Rs ' + Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function nice_(d) { // '2026-11-18' -> 'Wed 18 Nov'
  var p = d.split('-'), dt = new Date(Date.UTC(+p[0], p[1] - 1, +p[2]));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()] + ' ' + (+p[2]) + ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p[1] - 1];
}

/** { subject, text } for the daily email. */
function emailText(rep) {
  var L = [], alerts = [];
  var short = nice_(rep.night).slice(4);
  var gap = Math.max.apply(null, rep.meters.map(function (m) { return m.days || 0; }));
  L.push(gap > 1 ? 'LAST ' + gap + ' DAYS, to ' + nice_(rep.night) + ' (no readings saved in between)' : 'LAST NIGHT (' + nice_(rep.night) + ')');
  if (rep.cost !== null) {
    var room = rep.roomsBefore ? '  (' + rs_(rep.cost / Math.max(gap, 1) / rep.roomsBefore) + ' per occupied room, ' + rep.roomsBefore + ' rooms)' : '';
    if (gap > 1) L.push('  Per day: ' + Math.round(rep.units / gap) + ' units = ' + rs_(rep.cost / gap) + room);
    L.push('  Total: ' + Math.round(rep.units) + ' units = ' + rs_(rep.cost) + (gap > 1 ? '' : room));
  }
  rep.meters.forEach(function (m) {
    if (m.cost !== undefined) {
      L.push('  ' + m.name + ': ' + Math.round(m.units) + ' units (peak ' + Math.round(m.peak) + ', off-peak ' +
        Math.round(m.off) + ') = ' + rs_(m.cost));
    } else if (m.missing.length) {
      L.push('  ' + m.name + ': no ' + m.missing.join(' or ') + ' reading saved');
    } else {
      L.push('  ' + m.name + ': no earlier reading to compare with yet');
    }
    m.alerts.forEach(function (a) { alerts.push(m.name + ': ' + a); });
  });
  if (alerts.length) {
    L.unshift('');
    alerts.reverse().forEach(function (a) { L.unshift('! ' + a); });
    L.unshift('CHECK: unusual use (geyser, heater or AC left on?)');
  }
  L.push('');
  L.push('THIS BILLING PERIOD');
  rep.meters.forEach(function (m) {
    var p = m.period;
    if (!p) { L.push('  ' + m.name + ': not enough readings yet'); return; }
    L.push('  ' + m.name + ', meter ' + m.billNo + ': ' + nice_(p.start).slice(4) + ' to ' + nice_(p.end).slice(4) +
      ', day ' + p.elapsed + ' of ' + p.days + ': ' + rs_(p.soFar) + ' so far' +
      (p.projected !== null ? ', heading for about ' + rs_(p.projected) : ''));
  });
  if (rep.projected !== null) {
    L.push('  Expected bills, both meters: about ' + rs_(rep.projected) + ' (on the high side, to be safe)');
  }
  L.push('');
  L.push('All-in rates used: Rs ' + rep.rate.off.toFixed(1) + '/unit off-peak, Rs ' + rep.rate.peak.toFixed(1) +
    '/unit peak, with tax and fuel adjustment. Each night also carries its share of the monthly fixed charge. Estimates - change rates in the sheet\'s Settings tab.');
  var subject = 'Electricity ' + short + ': ' + (rep.cost === null ? 'reading incomplete' :
    gap > 1 ? rs_(rep.cost / gap) + '/day over last ' + gap + ' days' : rs_(rep.cost) + ' last night') +
    (rep.projected !== null ? ' | bills about ' + rs_(rep.projected) : '') + (alerts.length ? ' | CHECK' : '');
  return { subject: subject, text: L.join('\n') };
}

/* ------------------------------------------------------------------ */
/* Google Sheet plumbing                                               */
/* ------------------------------------------------------------------ */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function tz_() { return ss_().getSpreadsheetTimeZone(); }

function dateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}

function timeStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'HH:mm');
  var m = String(v || '').match(/^([01]?\d|2[0-3]):([0-5]\d)/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

/** Adds the 'Time read' and 'First saved at' columns to a sheet made by an older version. */
function ensureCols_() {
  var sh = ss_().getSheetByName(TAB.R);
  if (String(sh.getRange(1, 11).getValue()) !== R_HEAD[10]) {
    sh.getRange(1, 11, 1, 2).setValues([[R_HEAD[10], R_HEAD[11]]]).setFontWeight('bold').setWrap(true);
    sh.getRange('K:K').setNumberFormat('@');
    sh.getRange('L:L').setNumberFormat('yyyy-mm-dd hh:mm');
  }
}

function tab_(name, head) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (head) {
      sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setWrap(true);
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

function setup() {
  var ss = ss_();
  ss.setSpreadsheetTimeZone('Asia/Karachi');
  var r = tab_(TAB.R, R_HEAD);
  r.getRange('A:A').setNumberFormat('yyyy-mm-dd');
  r.getRange('B:B').setNumberFormat('yyyy-mm-dd hh:mm');
  ensureCols_();
  tab_(TAB.A, A_HEAD).getRange('A:A').setNumberFormat('yyyy-mm-dd');
  tab_(TAB.C, ['Changed at', 'Reading date', 'Field', 'Old value', 'New value']);
  tab_(TAB.W, ['Date', 'High C', 'Low C']).getRange('A:A').setNumberFormat('yyyy-mm-dd');
  tab_(TAB.P, ['Reading date', 'Uploaded at', 'File', 'Link']);

  var s = ss.getSheetByName(TAB.S);
  if (!s) {
    s = ss.insertSheet(TAB.S);
    var rows = [['Setting', 'Value', 'Notes']].concat(SETTINGS);
    s.getRange(1, 1, rows.length, 3).setValues(rows);
    s.getRange(1, 1, 1, 3).setFontWeight('bold');
    s.getRange(2, 2).setValue(Utilities.getUuid().replace(/-/g, '').slice(0, 16));
    s.setColumnWidth(1, 200); s.setColumnWidth(2, 320); s.setColumnWidth(3, 460);
    s.setFrozenRows(1);
  }
  ensureSettings_();
  var first = ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  ss.setActiveSheet(r);
  onOpen();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Meter Log')
    .addItem('Reception setup link', 'showSetupLink')
    .addItem('Recalculate analysis', 'rebuildAnalysis')
    .addItem('Update temperatures', 'updateWeather')
    .addSeparator()
    .addItem('Turn on daily cost email', 'setupDailyEmail')
    .addItem('Send cost email now', 'sendCostEmailNow')
    .addToUi();
}

/* ------------------------- Daily cost email ------------------------ */

function today_() { return Utilities.formatDate(new Date(), 'Asia/Karachi', 'yyyy-MM-dd'); }

/** Sends the cost email for `night`. Skips if already sent for that night unless forced. */
function sendCostEmail_(night, force) {
  ensureSettings_();
  var swapped = alignBills_();
  var s = settings_();
  if (!s.email) return 'No address in Settings > Email to';
  if (!force && s.lastEmail && s.lastEmail >= night) return 'Already sent for ' + night;
  var rows = readRows_();
  var has = rows.some(function (r) { return r.date === night; });
  var mail = emailText(costReport(rows, s, night));
  var text = mail.text;
  if (!has) {
    mail.subject = 'Electricity ' + nice_(night).slice(4) + ': NO READING saved last night';
    text = 'No meter reading was saved for ' + nice_(night) + '. Ask reception to enter it (the page lets them pick that night).\n\n' + text;
  }
  if (swapped) text += '\n\n(The sheet found the two bills were matched to the wrong meters and swapped them in Settings.)';
  MailApp.sendEmail({ to: s.email, subject: mail.subject, body: text });
  if (night > s.lastEmail || !s.lastEmail) setSetting_('Last email sent for', night);
  return 'Sent to ' + s.email;
}

/** Runs every morning at 9: covers a night whose email has not gone yet (late or missing reading). */
function morningCostEmail() {
  sendCostEmail_(addDays(today_(), -1), false);
}

/** Menu / editor: authorise email, add the 9am trigger, and send one now as a test. */
function setupDailyEmail() {
  ensureSettings_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'morningCostEmail') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('morningCostEmail').timeBased().atHour(9).everyDays(1).inTimezone('Asia/Karachi').create();
  var msg = sendCostEmailNow(true);
  try { SpreadsheetApp.getUi().alert('Daily cost email is on', msg + '\n\nIt goes out when reception saves the night\'s reading, ' +
    'or at 9am if nothing was saved.', SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* run from editor */ }
}

function sendCostEmailNow(quiet) {
  var rows = readRows_();
  var night = rows.length ? rows[rows.length - 1].date : today_();
  var msg = sendCostEmail_(night, true);
  if (quiet !== true) { try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* editor */ } }
  return msg;
}

/** Keep Analysis in step when you fix numbers directly in the sheet. */
function onEdit(e) {
  try {
    var n = e.range.getSheet().getName();
    if (n === TAB.R || n === TAB.S) rebuildAnalysis();
  } catch (err) { /* ignore */ }
}

function settings_() {
  var sh = ss_().getSheetByName(TAB.S);
  if (!sh) throw new Error('Run setup first');
  var map = {};
  sh.getDataRange().getValues().forEach(function (r) { map[String(r[0]).trim()] = r[1]; });
  var n = function (k, d) { var x = numOrNull(map[k]); return x === null ? d : x; };
  return {
    key: String(map['Access key'] || '').trim(),
    webUrl: String(map['Web app URL'] || '').trim(),
    pageUrl: String(map['Page URL'] || '').trim(),
    totalRooms: n('Total rooms', 8),
    name1: String(map['Meter 1 name'] || 'Meter 1'),
    name2: String(map['Meter 2 name'] || 'Meter 2'),
    mult1: n('Meter 1 multiplier', 1),
    mult2: n('Meter 2 multiplier', 1),
    peakRate: n('Peak rate Rs per unit', null),
    offRate: n('Off-peak rate Rs per unit', null),
    jump: n('Jump flag (times normal)', 3),
    lat: n('Latitude', 33.6844),
    lon: n('Longitude', 73.0479),
    photoFolder: String(map['Photo folder ID'] || '').trim(),
    email: String(map['Email to'] || '').trim(),
    alert: n('Email alert (times normal)', 1.5),
    surcharge: n('Surcharges Rs per unit', 0),
    taxPct: n('Tax %', 0),
    perKw: n('Fixed charge Rs per kW', 0),
    fpa: n('Fuel adjustment Rs per unit', 0),
    lastEmail: dateStr_(map['Last email sent for'] || ''),
    bills: [1, 2].map(function (i) {
      var k = 'Meter ' + i + ' ';
      return { no: String(map[k + 'bill meter no.'] || ''), date: dateStr_(map[k + 'bill reading date'] || ''),
        off: n(k + 'bill off-peak reading', null), peak: n(k + 'bill peak reading', null), kw: n(k + 'max demand kW', 0) };
    })
  };
}

/** Adds Settings rows introduced by newer versions (keeps existing values). Fills blank rates. */
function ensureSettings_() {
  var sh = ss_().getSheetByName(TAB.S);
  var have = {};
  sh.getDataRange().getValues().forEach(function (r, i) { have[String(r[0]).trim()] = { row: i + 1, v: r[1] }; });
  var add = SETTINGS.filter(function (r) { return !have[r[0]]; });
  if (add.length) {
    var start = sh.getLastRow() + 1;
    sh.getRange(start, 2, add.length, 1).setNumberFormat('@');
    sh.getRange(start, 1, add.length, 3).setValues(add);
  }
  ['Peak rate Rs per unit', 'Off-peak rate Rs per unit'].forEach(function (k) {
    if (have[k] && have[k].v === '') {
      SETTINGS.forEach(function (r) { if (r[0] === k) sh.getRange(have[k].row, 2).setValue(r[1]); });
    }
  });
}

/** Swap the Meter 1 / Meter 2 bill rows when the logged readings show they are the wrong way round. */
function alignBills_() {
  var s = settings_();
  if (!billsSwapped(readRows_(), s.bills)) return false;
  var sh = ss_().getSheetByName(TAB.S), vals = sh.getDataRange().getValues(), at = {};
  vals.forEach(function (r, i) { at[String(r[0]).trim()] = i + 1; });
  BILL_KEYS.forEach(function (k) {
    var a = at['Meter 1 ' + k], b = at['Meter 2 ' + k];
    if (!a || !b) return;
    var va = sh.getRange(a, 2).getDisplayValue(), vb = sh.getRange(b, 2).getDisplayValue();
    sh.getRange(a, 2).setValue(vb); sh.getRange(b, 2).setValue(va);
  });
  return true;
}

function setSetting_(label, value) {
  var sh = ss_().getSheetByName(TAB.S);
  var vals = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === label) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([label, value, '']);
}

function readRows_() {
  var sh = ss_().getSheetByName(TAB.R);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, R_HEAD.length).getValues();
  var rows = [];
  vals.forEach(function (r, i) {
    var d = dateStr_(r[0]);
    if (!d) return;
    rows.push({
      row: i + 2, date: d,
      v: [numOrNull(r[2]), numOrNull(r[3]), numOrNull(r[4]), numOrNull(r[5])],
      rooms: numOrNull(r[6]), note: String(r[7] || ''), flags: String(r[8] || ''), time: timeStr_(r[10])
    });
  });
  rows.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return rows;
}

function photoCounts_() {
  var sh = ss_().getSheetByName(TAB.P), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
    var d = dateStr_(r[0]); if (d) out[d] = (out[d] || 0) + 1;
  });
  return out;
}

function weatherMap_() {
  var sh = ss_().getSheetByName(TAB.W), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
    var d = dateStr_(r[0]); if (d) out[d] = { hi: r[1], lo: r[2] };
  });
  return out;
}

/** Daily high / low from Open-Meteo (free, no account). Covers the last 30 days. */
function updateWeather() {
  var s = settings_();
  var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + s.lat + '&longitude=' + s.lon +
    '&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FKarachi&past_days=30&forecast_days=1';
  var res = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
  if (!res.daily || !res.daily.time) return;
  var map = weatherMap_();
  res.daily.time.forEach(function (d, i) {
    var hi = res.daily.temperature_2m_max[i], lo = res.daily.temperature_2m_min[i];
    if (hi !== null && lo !== null) map[d] = { hi: hi, lo: lo };
  });
  var dates = Object.keys(map).sort();
  var sh = ss_().getSheetByName(TAB.W);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
  if (dates.length) {
    sh.getRange(2, 1, dates.length, 3).setValues(dates.map(function (d) { return [d, map[d].hi, map[d].lo]; }));
  }
}

function rebuildAnalysis() {
  var sh = ss_().getSheetByName(TAB.A);
  var out = analysisRows(readRows_(), settings_(), weatherMap_());
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, A_HEAD.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, A_HEAD.length).setValues(out);
}

function saveReading_(p) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) throw new Error('Bad date');
  ensureCols_();
  var sh = ss_().getSheetByName(TAB.R);
  var rows = readRows_();
  var now = new Date();
  var time = timeStr_(p.time);
  var v = FIELDS.map(function (f) { return numOrNull(p[f]); });
  var rooms = numOrNull(p.rooms);
  var newVals = [v[0], v[1], v[2], v[3], rooms, String(p.note || ''), String(p.flags || '')]
    .map(function (x) { return x === null ? '' : x; });
  var existing = null;
  rows.forEach(function (r) { if (r.date === p.date) existing = r; });

  if (existing) {
    var old = [existing.v[0], existing.v[1], existing.v[2], existing.v[3], existing.rooms, existing.note, existing.flags]
      .map(function (x) { return x === null ? '' : x; });
    var log = [];
    for (var i = 0; i < 6; i++) { // values, rooms and note (flags are not logged)
      if (String(old[i]) !== String(newVals[i])) log.push([now, p.date, R_HEAD[i + 2], old[i], newVals[i]]);
    }
    if (time !== existing.time) log.push([now, p.date, R_HEAD[10], existing.time, time]);
    if (log.length) {
      var c = ss_().getSheetByName(TAB.C);
      c.getRange(c.getLastRow() + 1, 1, log.length, 5).setValues(log);
    }
    sh.getRange(existing.row, 2, 1, 8).setValues([[now].concat(newVals)]);
    sh.getRange(existing.row, 11).setValue(time);
  } else {
    sh.appendRow([p.date, now].concat(newVals).concat(['', time, now]));
    var last = sh.getLastRow();
    if (last > 2) sh.getRange(2, 1, last - 1, R_HEAD.length).sort(1);
  }
  linkPhotos_(p.date);
}

function photoRoot_() {
  var s = settings_(), folder = null;
  if (s.photoFolder) { try { folder = DriveApp.getFolderById(s.photoFolder); } catch (e) { folder = null; } }
  if (!folder) {
    folder = DriveApp.createFolder('Meter Log Photos');
    setSetting_('Photo folder ID', folder.getId());
  }
  return folder;
}

function dateFolder_(date, create) {
  var root = photoRoot_(), it = root.getFoldersByName(date);
  if (it.hasNext()) return it.next();
  return create ? root.createFolder(date) : null;
}

/** Put the day's photo-folder link on the Readings row, if both exist. */
function linkPhotos_(date) {
  if (!photoCounts_()[date]) return;
  var folder = dateFolder_(date, false);
  if (!folder) return;
  var rows = readRows_();
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].date === date) {
      ss_().getSheetByName(TAB.R).getRange(rows[i].row, 10).setValue(folder.getUrl());
      return;
    }
  }
}

function savePhoto_(p) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) throw new Error('Bad date');
  var mime = String(p.mime || 'application/octet-stream');
  if (!/^(image|audio)\//.test(mime)) throw new Error('Only photos or audio');
  var now = new Date();
  var stamp = Utilities.formatDate(now, tz_(), 'HHmmss');
  var name = p.date + '_' + stamp + '_' + String(p.name || 'file').replace(/[^\w.\-]/g, '_').slice(-60);
  var blob = Utilities.newBlob(Utilities.base64Decode(p.data), mime, name);
  var file = dateFolder_(p.date, true).createFile(blob);
  ss_().getSheetByName(TAB.P).appendRow([p.date, now, name, file.getUrl()]);
  linkPhotos_(p.date);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('Meter Log backend is running.');
}

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    var s = settings_();
    if (!s.key || String(p.key || '') !== s.key) return json_({ ok: false, error: 'key' });

    if (p.action === 'save' || p.action === 'photo') {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        if (p.action === 'save') {
          saveReading_(p);
          try { updateWeather(); } catch (w) { /* temperature is optional */ }
          rebuildAnalysis();
          try {
            var rs = readRows_();
            var lastRow = rs[rs.length - 1];
            if (lastRow && lastRow.date === p.date && lastRow.v.every(function (x) { return x !== null; })) {
              sendCostEmail_(p.date, false);
            }
          } catch (m) { /* email is optional */ }
        } else {
          savePhoto_(p);
        }
      } finally { lock.releaseLock(); }
    } else if (p.action !== 'status') {
      return json_({ ok: false, error: 'Unknown action' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) return json_({ ok: false, error: 'Bad date' });
    return json_(statusFor(readRows_(), p.date, s, photoCounts_()));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function showSetupLink() {
  var s = settings_();
  var url = s.webUrl || ScriptApp.getService().getUrl() || '';
  var ui = SpreadsheetApp.getUi();
  if (!/\/exec$/.test(url)) {
    ui.alert('Almost there', 'Deploy the script as a Web app first, then paste its URL (ending in /exec) ' +
      'into the "Web app URL" row of the Settings tab and try again.', ui.ButtonSet.OK);
    return;
  }
  var payload = Utilities.base64EncodeWebSafe(JSON.stringify({ u: url, k: s.key })).replace(/=+$/, '');
  var link = s.pageUrl.replace(/#.*$/, '') + '#s=' + payload;
  var html = HtmlService.createHtmlOutput(
    '<div style="font:14px system-ui,sans-serif">' +
    '<p>Open this link <b>once</b> on the reception phone, then add the page to the home screen. ' +
    'Treat it like a password.</p>' +
    '<textarea readonly style="width:100%;height:110px" onclick="this.select()">' + link + '</textarea></div>'
  ).setWidth(460).setHeight(230);
  ui.showModalDialog(html, 'Reception setup link');
}

if (typeof module !== 'undefined') {
  module.exports = { dayDiff: dayDiff, numOrNull: numOrNull, prevFor: prevFor, perDay: perDay,
    typicalFor: typicalFor, analysisRows: analysisRows, statusFor: statusFor, addMonths: addMonths, addDays: addDays,
    periodFor: periodFor, valueAt: valueAt, billsSwapped: billsSwapped, unitRates: unitRates,
    costReport: costReport, emailText: emailText };
}