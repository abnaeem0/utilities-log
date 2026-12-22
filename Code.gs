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

var TAB = { R: 'Readings', S: 'Settings', A: 'Analysis', C: 'Changes', W: 'Weather', P: 'Photos', B: 'Bills', H: 'Bill History', N: 'Bill Accounts' };
var FIELDS = ['m1p', 'm1o', 'm2p', 'm2o'];

/*
 * Readings layouts. Settings > Layout picks one per sheet (set it before the first reading).
 * Each register: key (form field), label, code (shown on the meter), tou (peak/off), dir (imp/exp).
 * pairs: registers a "swap" button exchanges. quiet: no warning when unchanged (e.g. export peak, always 0).
 */
var LAYOUTS = {
  'g6': { title: 'G-6 (two meters)', codeInHead: false, swapMeters: true, meters: [
    { regs: [{ key: 'm1p', label: 'Peak', code: 'no. 5', tou: 'peak', dir: 'imp' }, { key: 'm1o', label: 'Off-peak', code: 'no. 6', tou: 'off', dir: 'imp' }], pairs: [[0, 1]] },
    { regs: [{ key: 'm2p', label: 'Peak', code: 'no. 5', tou: 'peak', dir: 'imp' }, { key: 'm2o', label: 'Off-peak', code: 'no. 6', tou: 'off', dir: 'imp' }], pairs: [[0, 1]] }
  ] },
  'park-road': { title: 'Park Road (solar net meter + marquee meter)', codeInHead: true, swapMeters: false, meters: [
    { where: 'Solar meter, towards the road', regs: [
      { key: 'hip', label: 'Import peak', code: '1.8.1', tou: 'peak', dir: 'imp' },
      { key: 'hio', label: 'Import off-peak', code: '1.8.2', tou: 'off', dir: 'imp' },
      { key: 'hep', label: 'Export peak', code: '2.8.1', tou: 'peak', dir: 'exp', quiet: true },
      { key: 'heo', label: 'Export off-peak', code: '2.8.2', tou: 'off', dir: 'exp' }], pairs: [[0, 1], [2, 3]] },
    // The marquee screen shows 1.8.x (import), 2.8.x (export) and 15.8.x (both added). Owner chose import (1.8.x).
    { where: 'Marquee meter, towards the building', regs: [{ key: 'mp', label: 'Peak', code: '1.8.1', tou: 'peak', dir: 'imp' }, { key: 'mo', label: 'Off-peak', code: '1.8.2', tou: 'off', dir: 'imp' }], pairs: [[0, 1]] }
  ] }
};

function layoutOf(name) { return LAYOUTS[name] || LAYOUTS.g6; }

/** Flat list of registers with their meter index. */
function layoutRegs(lay) {
  var out = [];
  lay.meters.forEach(function (m, mi) { m.regs.forEach(function (r) { out.push(Object.assign({ meter: mi }, r)); }); });
  return out;
}

/** Readings tab header for a layout: Date, Saved at, one column per register, then the fixed columns. */
function rHead(lay) {
  return ['Date', 'Saved at'].concat(layoutRegs(lay).map(function (r) {
    return 'Meter ' + (r.meter + 1) + ' ' + r.label + (lay.codeInHead ? ' (' + r.code + ')' : '');
  })).concat(['Rooms occupied (that night)', 'Note', 'Flags', 'Photos', 'Time read', 'First saved at']);
}

/** Analysis tab header: the first 12 columns are the same for every layout. */
function aHead(lay) {
  var regs = layoutRegs(lay), exp = regs.some(function (r) { return r.dir === 'exp'; });
  return ['Date', 'Days since last reading', 'Peak units / day', 'Off-peak units / day', 'Total units / day',
    'Energy cost Rs / day', 'Rooms occupied (night before)', 'Rooms occupied (this night)',
    'Units per occupied room', 'Rs per occupied room', 'Temp high C', 'Temp low C']
    .concat(lay.meters.map(function (m, i) { return 'Meter ' + (i + 1) + ' units / day' + (exp && m.regs.some(function (r) { return r.dir === 'exp'; }) ? ' (net)' : ''); }))
    .concat(exp ? ['Solar export units / day'] : []).concat(['Complete?']);
}

var SETTINGS = [
  ['Access key', '', 'Secret the reception phone uses. Change it to lock out an old phone.'],
  ['Web app URL', '', 'Paste the URL you get from Deploy > New deployment (ends in /exec).'],
  ['Page URL', 'https://abnaeem0.github.io/utilities-log/', 'Where the entry page lives.'],
  ['Layout', 'g6', 'Which meters this sheet logs. g6 = two meters, peak + off-peak (G-6). park-road = Hotel/Big solar net meter (1.8.1, 1.8.2, 2.8.1, 2.8.2) + Marquee/Small meter (5, 6). Set it before the first reading.'],
  ['Total rooms', 8, ''],
  ['Meter 1 name', 'Meter 1', 'Shown on the entry page, e.g. "solar/hotel/road wali side".'],
  ['Meter 2 name', 'Meter 2', ''],
  ['Meter 1 multiplier', 1, 'Leave at 1 unless the bill shows a multiplying factor (MF).'],
  ['Meter 2 multiplier', 1, ''],
  ['Peak rate Rs per unit', 43.82, 'Before tax. Set automatically from uploaded bills (highest of recent bills).'],
  ['Off-peak rate Rs per unit', 35.15, ''],
  ['Jump flag (times normal)', 3, 'Flag a reading when the day\'s use is this many times the usual.'],
  ['Latitude', 33.6844, 'For outside temperature (Islamabad).'],
  ['Longitude', 73.0479, ''],
  ['Photo folder ID', '', 'Filled in automatically on first photo.'],
  // ---- Daily cost email (added Nov 2026) ----
  ['Email to', 'abubakarnaeem0@gmail.com', 'Daily cost email. Several addresses: separate with commas. Blank = no email.'],
  ['Email alert (times normal)', 1.5, 'The email warns when a meter uses this many times its usual (e.g. a geyser left on).'],
  ['Surcharges Rs per unit', 3.75, 'F.C. surcharge + QTA per unit, before tax. Set automatically from uploaded bills (highest of recent bills).'],
  ['Tax %', 55.53, 'All taxes as % of energy + fixed charges. Set automatically from uploaded bills (highest of recent bills).'],
  ['Fixed charge Rs per kW', 1250, 'Monthly, times the max demand (MDI) below.'],
  ['Fuel adjustment Rs per unit', 2.01, 'Fuel adjustment (FFCA) incl. its tax, per unit. Set automatically from uploaded bills (highest of recent bills).'],
  ['Meter 1 bill meter no.', '', 'Used by the billing-period estimate. Filled from uploaded bills; if the bills belong the other way round, the sheet swaps the Meter 1 / Meter 2 bill rows by itself.'],
  ['Meter 1 bill reading date', '', 'READING DATE on the latest bill. Billing periods repeat monthly from it.'],
  ['Meter 1 bill off-peak reading', '', 'PRESENT reading, off-peak (O) row of KWH.'],
  ['Meter 1 bill peak reading', '', 'PRESENT reading, peak (P) row of KWH.'],
  ['Meter 1 max demand kW', '', 'Fixed charge = this x Rs per kW. Use the highest MDI on recent bills, not a lower month.'],
  ['Meter 2 bill meter no.', '', ''],
  ['Meter 2 bill reading date', '', ''],
  ['Meter 2 bill off-peak reading', '', ''],
  ['Meter 2 bill peak reading', '', ''],
  ['Meter 2 max demand kW', '', ''],
  ['Last email sent for', '', 'Filled in automatically.'],
  // ---- Bills (added Dec 2026) ----
  ['Bill site', 'https://bill.pitc.com.pk/iescobill', 'Where bills are downloaded. Menu Meter Log > Bills lists the reference numbers with Copy buttons.'],
  ['Bills used for estimates', 6, 'Each charge (rates, surcharges, fuel adjustment, tax %) is taken at its highest over this many recent bill months, to stay on the safe side.'],
  ['Update rates from bills', 'yes', 'yes = each uploaded bill updates the rates above (highest of recent bills). no = leave the rates as typed.'],
  ['Bill reminders', 'yes', 'yes = email a reminder every other morning from the date each meter\'s next bill is expected (its last issue date + 1 month) until it is uploaded. no = no reminders.'],
  ['Bills folder ID', '', 'Filled in automatically on first bill.'],
  ['Last bill reminder', '', 'Filled in automatically.']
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
function prevFor(rows, date, n) {
  n = n || (rows.length ? rows[0].v.length : 4);
  var out = [];
  for (var k = 0; k < n; k++) out.push(null);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].date >= date) break;
    for (var f = 0; f < n; f++) {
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
function typicalFor(rows, date, n) {
  n = n || (rows.length ? rows[0].v.length : 4);
  var before = rows.filter(function (r) { return r.date < date; });
  var idx = []; for (var k = 0; k < n; k++) idx.push(k);
  return idx.map(function (f) {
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
function analysisRows(rows, s, weather, lay) {
  lay = lay || layoutOf(s.layout);
  var regs = layoutRegs(lay), n = regs.length;
  var mults = [s.mult1, s.mult2];
  var pd = regs.map(function (r, f) { return perDay(rows, f); });
  var hasExp = regs.some(function (r) { return r.dir === 'exp'; });
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    // Units per day of each register, times the meter's multiplier. Export counts against import.
    var u = regs.map(function (r, f) { return pd[f][i] ? pd[f][i].perDay * (mults[r.meter] || 1) : null; });
    var days = Math.max.apply(null, [0].concat(regs.map(function (r, f) { return pd[f][i] ? pd[f][i].days : 0; })));
    var complete = u.every(function (x) { return x !== null; });
    var sum = function (test) {
      var t = 0; regs.forEach(function (r, f) { if (test(r)) t += (r.dir === 'exp' ? -1 : 1) * u[f]; }); return t;
    };
    var peak = complete ? sum(function (r) { return r.tou === 'peak'; }) : '';
    var off = complete ? sum(function (r) { return r.tou === 'off'; }) : '';
    var total = complete ? peak + off : '';
    var cost = (complete && s.peakRate !== null && s.offRate !== null) ? peak * s.peakRate + off * s.offRate : '';
    var roomsPrev = rows[i - 1].rooms, roomsNow = rows[i].rooms;
    var w = weather[rows[i].date] || {};
    var row = [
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
      w.lo === undefined ? '' : w.lo
    ];
    lay.meters.forEach(function (m, mi) {
      var mine = regs.map(function (r, f) { return r.meter === mi ? f : -1; }).filter(function (f) { return f >= 0; });
      var ok = mine.every(function (f) { return u[f] !== null; });
      row.push(ok ? round(mine.reduce(function (t, f) { return t + (regs[f].dir === 'exp' ? -1 : 1) * u[f]; }, 0), 2) : '');
    });
    if (hasExp) {
      var ex = regs.map(function (r, f) { return r.dir === 'exp' ? f : -1; }).filter(function (f) { return f >= 0; });
      row.push(ex.every(function (f) { return u[f] !== null; }) ? round(ex.reduce(function (t, f) { return t + u[f]; }, 0), 2) : '');
    }
    row.push(complete ? 'yes' : 'no');
    out.push(row);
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
    layout: (function () {
      var lay = layoutOf(s.layout);
      return { name: s.layout, swapMeters: lay.swapMeters, meters: lay.meters.map(function (m, i) {
        return { name: i ? s.name2 : s.name1, where: m.where || '', mf: (i ? s.mult2 : s.mult1) || 1, pairs: m.pairs,
          regs: m.regs.map(function (r) { return { key: r.key, label: r.label, code: r.code, quiet: !!r.quiet }; }) };
      }) };
    })(),
    totalRooms: s.totalRooms,
    jump: s.jump,
    entry: entry ? { v: entry.v, rooms: entry.rooms, note: entry.note, time: entry.time || '' } : null,
    prev: prevFor(rows, date, layoutRegs(layoutOf(s.layout)).length),
    typical: typicalFor(rows, date, layoutRegs(layoutOf(s.layout)).length),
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
/* Bills – parsing IESCO PDF bills (pure, unit-tested outside Sheets)  */
/* ------------------------------------------------------------------ */
/*
 * The entry page reads the bill PDF in the browser and sends:
 *   tokens: the PDF's text pieces in order (Urdu-only pieces dropped)
 *   qr:     the text of the big QR code (full charges breakdown)
 * parseBill() turns these into one flat record. Nothing here guesses from
 * images, so the numbers are exactly the bill's.
 */

var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function billDate_(s) { // '19 DEC 26' -> '2026-12-19'
  var m = String(s || '').match(/^(\d{1,2})[ -]([A-Za-z]{3})[ -](\d{2,4})$/);
  if (!m) return '';
  var mo = MONTHS.indexOf(m[2].toUpperCase());
  if (mo < 0) return '';
  var y = m[3].length === 2 ? '20' + m[3] : m[3];
  return y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

function billMonth_(s) { // 'DEC 26' or 'Dec26' -> '2026-12'
  var m = String(s || '').match(/^([A-Za-z]{3}) ?(\d{2})$/);
  if (!m) return '';
  var mo = MONTHS.indexOf(m[1].toUpperCase());
  return mo < 0 ? '' : '20' + m[2] + '-' + ('0' + (mo + 1)).slice(-2);
}

function isNum_(s) { return /^-?[\d,]*\.?\d+$/.test(String(s).trim()); }
function num_(s) { var n = numOrNull(String(s).replace(/^[IE] /, '')); return n === null ? 0 : n; }

/** Index of the first token equal to `label` (from `from`). */
function at_(t, label, from) {
  for (var i = from || 0; i < t.length; i++) if (t[i] === label) return i;
  return -1;
}

/** First token after `label` that passes `test`, looking at most `span` tokens ahead. */
function after_(t, label, test, span, from) {
  var i = at_(t, label, from);
  if (i < 0) return null;
  for (var j = i + 1; j < Math.min(t.length, i + 1 + (span || 6)); j++) if (test(t[j])) return t[j];
  return null;
}

/** Text of the QR code -> { 'ENERGY DETAILS': {...}, ... , calc: [[rate, qty], ...] } */
function parseBillQR(qr) {
  var out = { calc: [] }, sec = 'HEAD';
  String(qr || '').split(/\r?\n/).forEach(function (line) {
    var s = line.trim(), m;
    if (!s) return;
    if ((m = s.match(/^-+\s*(.+?)\s*(?:=\s*(-?[\d.]+))?\s*-+$/))) {
      sec = m[1].toUpperCase();
      out[sec] = out[sec] || {};
      if (m[2] !== undefined) out[sec]._total = parseFloat(m[2]);
      return;
    }
    if (sec === 'BILL CALC') {
      if ((m = s.match(/^(-?[\d.]+)\s*X\s*(-?[\d.]+)$/i))) out.calc.push([parseFloat(m[1]), parseFloat(m[2])]);
      return;
    }
    out[sec] = out[sec] || {};
    // 'DIVISION NAME:ISLAMABAD-ICONSUMER ID: 2140058597' holds two fields on one line
    s.split(/(?=CONSUMER ID:)/).forEach(function (part) {
      var k = part.match(/^([^:]+):\s*(.*)$/);
      if (k) out[sec][k[1].trim().toUpperCase()] = k[2].trim();
    });
  });
  return out;
}

/** Meter table: rows of KWH / KVARH / MDI with previous, present, MF and units. */
function meterTable_(t) {
  var u = at_(t, 'UNITS', at_(t, 'METER INFO'));
  var k = at_(t, 'KWH', u);
  if (u < 0 || k < 0) return null;
  var ids = t.slice(u + 1, k), n = ids.length;
  var rowAt = function (label, from) {
    var i = at_(t, label, from);
    if (i < 0) return null;
    var j = i + 1;
    if (t[j] === '-') j++;
    var vals = t.slice(j, j + 3 * n);
    return { prev: vals.slice(0, n), pres: vals.slice(n, 2 * n), mf: vals.slice(2 * n, 3 * n), units: t[j + 3 * n], end: j + 3 * n };
  };
  var kwh = rowAt('KWH', u);
  var mdi = rowAt('MDI', kwh ? kwh.end : u);
  return { ids: ids, kwh: kwh, mdi: mdi };
}

function unitsOP_(s) { // '(O) 2220 (P) 445' -> {o: 2220, p: 445}
  var m = String(s || '').match(/\(O\)\s*(-?[\d,.]+)\s*\(P\)\s*(-?[\d,.]+)/);
  return m ? { o: num_(m[1]), p: num_(m[2]) } : null;
}

/** 12-month history table: Month, [Status], MDI, KWH units, Bill, Payment. */
function billHistory_(t) {
  var out = [];
  for (var i = 0; i < t.length; i++) {
    if (!/^[A-Z][a-z]{2}\d{2}$/.test(t[i])) continue;
    var month = billMonth_(t[i]);
    if (!month) continue;
    var j = i + 1, status = '';
    if (t[j] !== undefined && !isNum_(t[j])) { status = t[j]; j++; }
    var v = t.slice(j, j + 4);
    if (v.length === 4 && v.every(isNum_)) {
      out.push({ month: month, status: status, mdi: num_(v[0]), units: num_(v[1]), bill: num_(v[2]), paid: num_(v[3]) });
      i = j + 3;
    }
  }
  return out;
}

function r2_(x) { return Math.round(x * 100) / 100; }
function r4_(x) { return Math.round(x * 10000) / 10000; }

/**
 * Full bill record from PDF text tokens and QR text.
 * Returns { bill: {...flat fields...}, history: [...], checks: [...problems...] }.
 */
function parseBill(tokens, qrText) {
  var t = (tokens || []).map(function (s) { return String(s).replace(/\u0000/g, '').trim(); })
    .filter(function (s) { return /[A-Za-z0-9]/.test(s); });
  var q = parseBillQR(qrText);
  var E = q['ENERGY DETAILS'] || {}, TX = q['TAXES'] || {}, FF = q['TAXES ON FFCA'] || {}, C = q['CONSUMER DETAILS'] || {};
  var checks = [];
  var b = {};

  var ref = after_(t, 'REFERENCE NO', function (s) { return /^\d{2} \d{5} \d{7}/.test(s); }, 3);
  b.ref = ref ? ref.replace(/\D/g, '') : String(C['REF NO'] || '');
  if (!b.ref) checks.push('Reference number not found - is this an IESCO bill?');
  b.consumerId = after_(t, 'CONSUMER ID', function (s) { return /^\d{6,}/.test(s); }, 3) || String(C['CONSUMER ID'] || '');
  b.month = billMonth_(after_(t, 'BILL MONTH', function (s) { return /^[A-Z]{3} \d{2}$/.test(s); }, 4));
  b.readDate = billDate_(after_(t, 'READING DATE', function (s) { return !!billDate_(s); }, 4));
  b.issueDate = billDate_(after_(t, 'ISSUE DATE', function (s) { return !!billDate_(s); }, 4));
  b.dueDate = billDate_(after_(t, 'DUE DATE', function (s) { return !!billDate_(s); }, 6));
  b.tariff = after_(t, 'TARIFF', function (s) { return /^[A-Z]-\d/.test(s); }, 3) || '';
  b.category = after_(t, 'TARIFF CAT', function () { return true; }, 1) || '';
  b.sanctionedKw = num_(after_(t, 'SAN LOAD', isNum_, 6) || C['SAN LOAD'] || 0);
  if (!b.month) checks.push('Bill month not found.');
  if (!b.readDate) checks.push('Reading date not found.');

  // Meter readings. Row order on IESCO bills: off-peak first, then peak; on net meters
  // the import (I) pair comes before the export (E) pair.
  var mt = meterTable_(t);
  b.meterNo = ''; b.mf = 1; b.netMeter = false;
  ['impOff', 'impPeak', 'expOff', 'expPeak'].forEach(function (k) { b[k] = ''; b[k + 'Prev'] = ''; });
  b.billedKw = '';
  if (mt && mt.kwh) {
    b.meterNo = mt.ids[0].replace(/^[IE] /, '');
    b.netMeter = mt.ids.some(function (s) { return /^E /.test(s); });
    b.mf = num_(mt.kwh.mf[0]) || 1;
    var keys = mt.ids.length >= 4 ? ['impOff', 'impPeak', 'expOff', 'expPeak'] : ['impOff', 'impPeak'];
    keys.forEach(function (k, i) {
      b[k + 'Prev'] = num_(mt.kwh.prev[i]);
      b[k] = num_(mt.kwh.pres[i]);
    });
    var op = unitsOP_(mt.kwh.units);
    if (op) { b.unitsOff = op.o; b.unitsPeak = op.p; }
    var mop = mt.mdi && unitsOP_(mt.mdi.units);
    if (mop) b.billedKw = Math.max(mop.o, mop.p);
    // Readings x MF should give the billed units (net of export on net meters).
    if (op) {
      var exO = b.netMeter ? (b.expOff - b.expOffPrev) : 0, exP = b.netMeter ? (b.expPeak - b.expPeakPrev) : 0;
      var dO = ((b.impOff - b.impOffPrev) - exO) * b.mf, dP = ((b.impPeak - b.impPeakPrev) - exP) * b.mf;
      if (Math.abs(dO - op.o) > b.mf + 1 || Math.abs(dP - op.p) > b.mf + 1) {
        checks.push('Readings x MF (' + Math.round(dO) + ' / ' + Math.round(dP) + ') do not match the billed units (' +
          op.o + ' / ' + op.p + '). Off-peak / peak rows may be the other way round on this bill.');
      }
    }
  } else checks.push('Meter readings table not found.');

  // Net metering box (solar).
  var ex = at_(t, 'Export (kWh)'), im = at_(t, 'Import (kWh)');
  b.exportOffUnits = ex >= 0 ? num_(t[ex + 1]) : '';
  b.exportPeakUnits = ex >= 0 ? num_(t[ex + 2]) : '';
  b.importOffUnits = im >= 0 ? num_(t[im + 1]) : '';
  b.importPeakUnits = im >= 0 ? num_(t[im + 2]) : '';
  var dg = after_(t, 'NET METERING CONNECTION', function (s) { return /^DG Capacity/.test(s); }, 2);
  b.solarKw = dg ? num_((dg.match(/[\d.]+/) || [''])[0]) : '';

  // Charges, from the QR code.
  b.units = num_(E.UNITS);
  b.variable = num_(E['VARIABLE CHRG']);
  b.fixed = num_(E['FIXED CHRG']);
  b.meterRent = num_(E['METER RENT']) + num_(E['SERVICE RENT']);
  b.fcSur = num_(E['F.C. SUR']);
  b.qta = num_(E.QTA);
  b.otherEnergy = num_(E['SEASONAL CHRGS']) + num_(E.LPF);
  b.energy = E._total !== undefined ? E._total : b.variable + b.fixed + b.meterRent + b.fcSur + b.qta + b.otherEnergy;
  b.gst = num_(TX.GST); b.itax = num_(TX.ITAX); b.etax = num_(TX.ETAX); b.ftax = num_(TX.FTAX); b.rstax = num_(TX.RSTAX);
  b.otherTax = num_(TX.ED) + num_(TX['TV FEE']) + num_(TX.ASTAX) + num_(TX['STAX-1245']);
  b.taxes = TX._total !== undefined ? TX._total : b.gst + b.itax + b.etax + b.ftax + b.rstax + b.otherTax;
  b.ffcaEnergy = num_(FF['FFCA ENERGY']);
  b.ffca = FF._total !== undefined ? FF._total : 0;
  b.ffcaTaxes = r2_(b.ffca - b.ffcaEnergy);
  if (!qrText || !b.units && !b.energy) checks.push('Charges breakdown (QR code) missing - only the printed totals are saved.');

  // Rate lines: energy lines are rate x units; the last line is billed kW x Rs per kW.
  b.offRate = ''; b.peakRate = ''; b.perKw = '';
  var calc = q.calc.slice();
  if (calc.length && b.fixed && Math.abs(calc[calc.length - 1][0] * calc[calc.length - 1][1] - b.fixed) < 1) {
    var fx = calc.pop(); b.perKw = fx[1]; if (b.billedKw === '') b.billedKw = fx[0];
  }
  calc.forEach(function (c) {
    if (b.unitsOff !== undefined && c[1] === b.unitsOff && b.offRate === '') b.offRate = c[0];
    else if (b.unitsPeak !== undefined && c[1] === b.unitsPeak && b.peakRate === '') b.peakRate = c[0];
  });
  if (calc.length === 2 && (b.offRate === '' || b.peakRate === '')) {
    var lo = Math.min(calc[0][0], calc[1][0]), hi = Math.max(calc[0][0], calc[1][0]);
    b.offRate = lo; b.peakRate = hi;
  }

  // Printed totals.
  var num = function (label, span) { var v = after_(t, label, isNum_, span || 2); return v === null ? 0 : num_(v); };
  b.currentBill = num('Current Bill');
  b.arrears = num('ARREAR', 1);
  b.installment = num('Installment', 1);
  b.adjustments = num('Adjustments', 1);
  b.payable = num_(after_(t, 'PAYABLE WITHIN', isNum_, 6) || 0);
  var till = at_(t, 'PAYABLE WITHIN');
  b.lpTill = ''; b.payableTill = ''; b.payableAfter = '';
  var ti = -1;
  for (var i = 0; i < t.length; i++) if (/^Till /.test(t[i])) { ti = i; break; }
  if (ti > 0) {
    b.lpTill = isNum_(t[ti - 1]) ? num_(t[ti - 1]) : '';
    b.payableTill = num_(t[ti + 1]);
    if (/^After /.test(t[ti + 3])) { b.lpAfter = isNum_(t[ti + 2]) ? num_(t[ti + 2]) : ''; b.payableAfter = num_(t[ti + 4]); }
  }
  b.grandTotal = num('Grand Total') || b.payable;
  if (!b.payable) checks.push('Amount payable not found.');

  // Sanity: the parts should add up to the printed current bill.
  if (b.energy && b.currentBill && Math.abs(b.energy + b.taxes - b.currentBill) > 2) {
    checks.push('Energy + taxes (' + Math.round(b.energy + b.taxes) + ') differ from the printed current bill (' + b.currentBill + ').');
  }

  // Per-unit figures used for planning.
  var u = b.units || ((b.unitsOff || 0) + (b.unitsPeak || 0));
  b.fcPerUnit = u > 0 ? r4_(b.fcSur / u) : '';
  b.qtaPerUnit = u > 0 ? r4_(b.qta / u) : '';
  b.ffcaPerUnit = u > 0 ? r4_(b.ffca / u) : '';
  b.taxPct = b.energy > 0 ? r2_(b.taxes / b.energy * 100) : '';
  if (b.offRate !== '' && b.taxPct !== '' && b.fcPerUnit !== '') {
    var tax = 1 + b.taxPct / 100;
    b.allInOff = r2_((b.offRate + b.fcPerUnit + b.qtaPerUnit) * tax + b.ffcaPerUnit);
    b.allInPeak = r2_((b.peakRate + b.fcPerUnit + b.qtaPerUnit) * tax + b.ffcaPerUnit);
  } else { b.allInOff = ''; b.allInPeak = ''; }
  b.rsPerUnit = u > 0 ? r2_((b.currentBill + b.ffca) / u) : '';
  b.qr = String(qrText || '');
  return { bill: b, history: billHistory_(t), checks: checks };
}

/** Columns of the Bills tab: [header, field]. */
var BILL_COLS = [
  ['Reference no', 'ref'], ['Bill month', 'month'], ['Meter no', 'meterNo'], ['Reading date', 'readDate'],
  ['Issue date', 'issueDate'], ['Due date', 'dueDate'], ['Payable by due date', 'payable'],
  ['Payable after due (to month end)', 'payableTill'], ['Payable after month end', 'payableAfter'],
  ['Units (net)', 'units'], ['Units off-peak', 'unitsOff'], ['Units peak', 'unitsPeak'],
  ['Off-peak rate', 'offRate'], ['Peak rate', 'peakRate'], ['Billed MDI kW', 'billedKw'], ['Fixed Rs per kW', 'perKw'],
  ['F.C. surcharge / unit', 'fcPerUnit'], ['QTA / unit', 'qtaPerUnit'], ['FFCA / unit (with tax)', 'ffcaPerUnit'],
  ['Tax % of energy', 'taxPct'], ['All-in Rs / unit off-peak', 'allInOff'], ['All-in Rs / unit peak', 'allInPeak'],
  ['Average Rs / unit (whole bill)', 'rsPerUnit'],
  ['Variable charge', 'variable'], ['Fixed charge', 'fixed'], ['Meter / service rent', 'meterRent'],
  ['F.C. surcharge', 'fcSur'], ['QTA', 'qta'], ['Other energy charges', 'otherEnergy'], ['Energy charges', 'energy'],
  ['GST', 'gst'], ['Income tax', 'itax'], ['Extra tax (ETAX)', 'etax'], ['Further tax (FTAX)', 'ftax'],
  ['Retailer tax (RSTAX)', 'rstax'], ['Other taxes', 'otherTax'], ['Taxes', 'taxes'],
  ['FFCA energy', 'ffcaEnergy'], ['FFCA taxes', 'ffcaTaxes'], ['FFCA total', 'ffca'],
  ['Current bill', 'currentBill'], ['Arrears', 'arrears'], ['Installment', 'installment'], ['Adjustments', 'adjustments'],
  ['Tariff', 'tariff'], ['Category', 'category'], ['Sanctioned load kW', 'sanctionedKw'], ['Solar capacity kW', 'solarKw'],
  ['MF', 'mf'], ['Net meter?', 'netMeter'],
  ['Off-peak / import off-peak previous', 'impOffPrev'], ['Off-peak / import off-peak present', 'impOff'],
  ['Peak / import peak previous', 'impPeakPrev'], ['Peak / import peak present', 'impPeak'],
  ['Export off-peak previous', 'expOffPrev'], ['Export off-peak present', 'expOff'],
  ['Export peak previous', 'expPeakPrev'], ['Export peak present', 'expPeak'],
  ['Exported units off-peak', 'exportOffUnits'], ['Exported units peak', 'exportPeakUnits'],
  ['Consumer ID', 'consumerId'], ['Uploaded at', 'uploadedAt'], ['PDF', 'pdf'], ['Checks', 'checksText'], ['QR text', 'qr']
];
var H_HEAD = ['Reference no', 'Month', 'Status', 'MDI', 'KWH units', 'Bill Rs', 'Payment Rs', 'From bill'];

/** Per-unit charges compared between two bills: lines like 'QTA / unit 0.52 -> 0.93'. */
var RATE_FIELDS = [['offRate', 'Off-peak rate'], ['peakRate', 'Peak rate'], ['perKw', 'Fixed Rs per kW'],
  ['fcPerUnit', 'F.C. surcharge / unit'], ['qtaPerUnit', 'QTA / unit'], ['ffcaPerUnit', 'FFCA / unit (with tax)'],
  ['taxPct', 'Tax %']];
function rateChanges(prev, cur) {
  var out = [];
  if (!prev) return out;
  RATE_FIELDS.forEach(function (f) {
    var a = numOrNull(prev[f[0]]), b = numOrNull(cur[f[0]]);
    if (a === null || b === null) return;
    if (Math.abs(b - a) > Math.max(0.01, Math.abs(a) * 0.02)) {
      out.push(f[1] + ': ' + r2_(a) + ' -> ' + r2_(b) + ' (' + (b > a ? '+' : '') + Math.round((b - a) / (a || 1) * 100) + '%)');
    }
  });
  return out;
}

/**
 * Planning rates: each charge at its highest over the newest `n` bills (any meter of this sheet),
 * so estimates stay on the safe side. bills: records with month/readDate and per-unit fields.
 */
function planningRates(bills, n) {
  var sorted = bills.filter(function (b) { return b.readDate; })
    .sort(function (a, b) { return a.readDate < b.readDate ? 1 : a.readDate > b.readDate ? -1 : 0; });
  var months = [];
  sorted.forEach(function (b) { if (months.indexOf(b.month) < 0) months.push(b.month); });
  months = months.slice(0, Math.max(1, n || 6));
  var use = sorted.filter(function (b) { return months.indexOf(b.month) >= 0; });
  var hi = function (k) {
    var v = use.map(function (b) { return numOrNull(b[k]); }).filter(function (x) { return x !== null; });
    return v.length ? Math.max.apply(null, v) : null;
  };
  var fc = hi('fcPerUnit'), qta = hi('qtaPerUnit');
  return {
    months: months, count: use.length,
    offRate: hi('offRate'), peakRate: hi('peakRate'), perKw: hi('perKw'),
    surcharge: fc === null && qta === null ? null : r4_((fc || 0) + (qta || 0)),
    fpa: hi('ffcaPerUnit'), taxPct: hi('taxPct')
  };
}

/** Bill months still missing: references seen before with no bill for `month`. */
function missingBills(bills, month) {
  var refs = {}, have = {};
  bills.forEach(function (b) { if (b.ref) { refs[b.ref] = b; if (b.month === month) have[b.ref] = true; } });
  return Object.keys(refs).filter(function (r) { return !have[r]; }).map(function (r) { return { ref: r, meterNo: refs[r].meterNo }; });
}

/**
 * When each reference's next bill should be out: its latest bill's issue date (or reading date) + 1 month.
 * Returns [{ref, meterNo, lastMonth, expected, due: today >= expected}] sorted by reference.
 */
function nextBills(bills, today) {
  var latest = {};
  bills.forEach(function (b) { if (b.ref && (!latest[b.ref] || b.month > latest[b.ref].month)) latest[b.ref] = b; });
  return Object.keys(latest).sort().map(function (r) {
    var b = latest[r], base = b.issueDate || b.readDate;
    var expected = base ? addMonths(base, 1) : '';
    return { ref: r, meterNo: b.meterNo, lastMonth: b.month, expected: expected, due: !!expected && today >= expected };
  });
}

/** Everything-included cost of one off-peak and one peak unit, this bill vs the previous one. */
function unitCostChange(prev, cur) {
  var pct = function (a, b) { return a ? Math.round((b - a) / a * 1000) / 10 : null; };
  var out = { off: numOrNull(cur.allInOff), peak: numOrNull(cur.allInPeak), prevMonth: prev ? prev.month : '' };
  if (prev) {
    out.prevOff = numOrNull(prev.allInOff); out.prevPeak = numOrNull(prev.allInPeak);
    out.offPct = out.prevOff !== null && out.off !== null ? pct(out.prevOff, out.off) : null;
    out.peakPct = out.prevPeak !== null && out.peak !== null ? pct(out.prevPeak, out.peak) : null;
  }
  return out;
}

function costLine_(label, now, before, pctv, prevMonth) {
  if (now === null || now === undefined) return label + ': not on this bill';
  var s = label + ': Rs ' + now.toFixed(2) + ' per unit';
  if (before !== null && before !== undefined) {
    s += '  (' + prevMonth + ': Rs ' + before.toFixed(2) + ', ' + (pctv > 0 ? 'up ' + pctv + '%' : pctv < 0 ? 'down ' + (-pctv) + '%' : 'no change') + ')';
  }
  return s;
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
  var sh = ss_().getSheetByName(TAB.R), head = head_(), n = head.length - 8;
  var cur = sh.getRange(1, 1, 1, head.length).getDisplayValues()[0];
  var sameShape = String(cur[n + 2]) === head[n + 2]; // 'Rooms occupied' sits where this layout expects it
  if (sh.getLastRow() < 2 || (sameShape && cur.join('|') !== head.join('|'))) {
    // No readings yet, or only labels changed: the header follows the layout
    if (sh.getLastRow() < 2 && sh.getLastColumn() > head.length) sh.getRange(1, head.length + 1, 1, sh.getLastColumn() - head.length).clearContent();
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setWrap(true);
  } else if (String(sh.getRange(1, n + 7).getValue()) !== head[n + 6]) {
    sh.getRange(1, n + 7, 1, 2).setValues([[head[n + 6], head[n + 7]]]).setFontWeight('bold').setWrap(true);
  }
  sh.getRange(1, n + 7, sh.getMaxRows(), 1).setNumberFormat('@');
  sh.getRange(2, n + 8, sh.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');
}

function layoutName_() { try { return settings_().layout; } catch (e) { return 'g6'; } }
function head_() { return rHead(layoutOf(layoutName_())); }
function nRegs_() { return layoutRegs(layoutOf(layoutName_())).length; }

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
  var r = tab_(TAB.R, head_());
  r.getRange('A:A').setNumberFormat('yyyy-mm-dd');
  r.getRange('B:B').setNumberFormat('yyyy-mm-dd hh:mm');
  ensureCols_();
  tab_(TAB.A, aHead(layoutOf(layoutName_()))).getRange('A:A').setNumberFormat('yyyy-mm-dd');
  tab_(TAB.C, ['Changed at', 'Reading date', 'Field', 'Old value', 'New value']);
  tab_(TAB.W, ['Date', 'High C', 'Low C']).getRange('A:A').setNumberFormat('yyyy-mm-dd');
  tab_(TAB.P, ['Reading date', 'Uploaded at', 'File', 'Link']);
  ensureBillTabs_();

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
    .addSeparator()
    .addItem('Bills: download and upload', 'showBills')
    .addItem('Re-apply rates from bills', 'reapplyBillRates')
    .addToUi();
}

/* ------------------------- Daily cost email ------------------------ */

function today_() { return Utilities.formatDate(new Date(), 'Asia/Karachi', 'yyyy-MM-dd'); }

/** Sends the cost email for `night`. Skips if already sent for that night unless forced. */
function sendCostEmail_(night, force) {
  ensureSettings_();
  var swapped = alignBills_();
  var s = settings_();
  if (s.layout !== 'g6') return 'Cost email is not ready for the ' + s.layout + ' layout yet';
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
  try { sendCostEmail_(addDays(today_(), -1), false); } finally {
    try { billReminder_(); } catch (e) { /* reminder is optional */ }
  }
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
    layout: LAYOUTS[String(map['Layout'] || 'g6').trim().toLowerCase()] ? String(map['Layout'] || 'g6').trim().toLowerCase() : 'g6',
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
    billSite: String(map['Bill site'] || 'https://bill.pitc.com.pk/iescobill').trim(),
    billsN: n('Bills used for estimates', 6),
    billRates: String(map['Update rates from bills'] || 'yes').trim().toLowerCase() !== 'no',
    remind: String(map['Bill reminders'] || 'yes').trim().toLowerCase() !== 'no',
    billFolder: String(map['Bills folder ID'] || '').trim(),
    lastReminder: dateStr_(map['Last bill reminder'] || ''),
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
  var last = sh.getLastRow(), n = nRegs_();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, n + 8).getValues();
  var rows = [];
  vals.forEach(function (r, i) {
    var d = dateStr_(r[0]);
    if (!d) return;
    var v = [];
    for (var f = 0; f < n; f++) v.push(numOrNull(r[2 + f]));
    rows.push({
      row: i + 2, date: d, v: v,
      rooms: numOrNull(r[n + 2]), note: String(r[n + 3] || ''), flags: String(r[n + 4] || ''), time: timeStr_(r[n + 6])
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
  var sh = ss_().getSheetByName(TAB.A), s = settings_(), lay = layoutOf(s.layout), head = aHead(lay);
  var out = analysisRows(readRows_(), s, weatherMap_(), lay);
  var w = Math.max(head.length, sh.getLastColumn());
  if (sh.getLastRow() > 0) sh.getRange(1, 1, Math.max(1, sh.getLastRow()), w).clearContent();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setWrap(true);
  if (out.length) sh.getRange(2, 1, out.length, head.length).setValues(out);
}

function saveReading_(p) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) throw new Error('Bad date');
  ensureCols_();
  var sh = ss_().getSheetByName(TAB.R), head = head_();
  var regs = layoutRegs(layoutOf(layoutName_())), n = regs.length;
  var rows = readRows_();
  var now = new Date();
  var time = timeStr_(p.time);
  var v = regs.map(function (r) { return numOrNull(p[r.key]); });
  var rooms = numOrNull(p.rooms);
  var newVals = v.concat([rooms, String(p.note || ''), String(p.flags || '')])
    .map(function (x) { return x === null ? '' : x; });
  var existing = null;
  rows.forEach(function (r) { if (r.date === p.date) existing = r; });

  if (existing) {
    var old = existing.v.concat([existing.rooms, existing.note, existing.flags])
      .map(function (x) { return x === null ? '' : x; });
    var log = [];
    for (var i = 0; i < n + 2; i++) { // values, rooms and note (flags are not logged)
      if (String(old[i]) !== String(newVals[i])) log.push([now, p.date, head[i + 2], old[i], newVals[i]]);
    }
    if (time !== existing.time) log.push([now, p.date, head[n + 6], existing.time, time]);
    if (log.length) {
      var c = ss_().getSheetByName(TAB.C);
      c.getRange(c.getLastRow() + 1, 1, log.length, 5).setValues(log);
    }
    sh.getRange(existing.row, 2, 1, n + 4).setValues([[now].concat(newVals)]);
    sh.getRange(existing.row, n + 7).setValue(time);
  } else {
    sh.appendRow([p.date, now].concat(newVals).concat(['', time, now]));
    var last = sh.getLastRow();
    if (last > 2) sh.getRange(2, 1, last - 1, n + 8).sort(1);
  }
  linkPhotos_(p.date);
}

function photoRoot_() {
  var s = settings_(), folder = null;
  if (s.photoFolder) { try { folder = DriveApp.getFolderById(s.photoFolder); } catch (e) { folder = null; } }
  if (!folder) {
    folder = DriveApp.createFolder(ss_().getName() + ' - Photos');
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
      ss_().getSheetByName(TAB.R).getRange(rows[i].row, nRegs_() + 6).setValue(folder.getUrl());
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


/* ------------------------------ Bills ------------------------------ */

var BILL_TEXT_COLS = ['ref', 'month', 'meterNo', 'consumerId', 'tariff', 'category', 'checksText', 'qr'];

function ensureBillTabs_() {
  var b = tab_(TAB.B, BILL_COLS.map(function (c) { return c[0]; }));
  BILL_COLS.forEach(function (c, i) {
    if (BILL_TEXT_COLS.indexOf(c[1]) >= 0) b.getRange(1, i + 1, b.getMaxRows(), 1).setNumberFormat('@');
    if (/Date$/.test(c[1])) b.getRange(2, i + 1, b.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd');
  });
  var h = tab_(TAB.H, H_HEAD);
  h.getRange('A:B').setNumberFormat('@'); h.getRange('H:H').setNumberFormat('@');
  var n = tab_(TAB.N, ['Reference no', 'Nickname', 'Meter no', 'Last bill month', 'Next bill expected']);
  n.getRange('A:D').setNumberFormat('@');
  n.getRange('E:E').setNumberFormat('yyyy-mm-dd');
}

/** {ref: {row, nickname, meterNo}} from the Bill Accounts tab. Nicknames can be edited there. */
function accounts_() {
  var sh = ss_().getSheetByName(TAB.N), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r, i) {
    if (r[0]) out[String(r[0])] = { row: i + 2, nickname: String(r[1] || ''), meterNo: String(r[2] || '') };
  });
  return out;
}

function nickFor_(acc, ref, meterNo) { return (acc[ref] && acc[ref].nickname) || ('Meter ' + (meterNo || ref)); }

/** Rewrite Bill Accounts from the bills (keeps nicknames; sets this ref's nickname if given). */
function syncAccounts_(ref, nickname) {
  var sh = ss_().getSheetByName(TAB.N), acc = accounts_();
  if (ref && nickname) { acc[ref] = acc[ref] || { meterNo: '' }; acc[ref].nickname = nickname; }
  var rows = nextBills(readBills_(), today_()).map(function (n) {
    return [n.ref, (acc[n.ref] && acc[n.ref].nickname) || '', n.meterNo, n.lastMonth, n.expected];
  });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 5).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 5).setValues(rows);
}

function monthStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM');
  var m = String(v || '').match(/^(\d{4})-(\d{2})/);
  return m ? m[0] : '';
}

/** All bills on the Bills tab as records (same fields parseBill gives). */
function readBills_() {
  var sh = ss_().getSheetByName(TAB.B);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, BILL_COLS.length).getValues().map(function (r, i) {
    var b = { row: i + 2 };
    BILL_COLS.forEach(function (c, j) { b[c[1]] = r[j]; });
    b.ref = String(b.ref); b.meterNo = String(b.meterNo);
    b.month = monthStr_(b.month);
    ['readDate', 'issueDate', 'dueDate'].forEach(function (k) { b[k] = dateStr_(b[k]); });
    return b;
  }).filter(function (b) { return b.ref && b.month; });
}

function fmtRef_(r) { r = String(r); return r.length === 14 ? r.slice(0, 2) + ' ' + r.slice(2, 7) + ' ' + r.slice(7) : r; }

/** What the page shows before saving: the main figures and any checks. */
function billPreview_(p) {
  var r = parseBill(p.tokens, p.qr), b = r.bill;
  var old = readBills_().filter(function (x) { return x.ref === b.ref; });
  var same = old.filter(function (x) { return x.month === b.month; })[0];
  var prev = old.filter(function (x) { return x.month < b.month; }).sort(function (x, y) { return x.month < y.month ? 1 : -1; })[0];
  var acc = accounts_();
  return {
    ok: true, checks: r.checks, history: r.history.length,
    exists: !!same, cost: unitCostChange(prev, b), nickname: acc[b.ref] ? acc[b.ref].nickname : '',
    bill: {
      ref: fmtRef_(b.ref), month: b.month, meterNo: b.meterNo, readDate: b.readDate, dueDate: b.dueDate,
      payable: b.payable, units: b.units, unitsOff: b.unitsOff, unitsPeak: b.unitsPeak, mf: b.mf, netMeter: b.netMeter,
      expOff: b.expOff, expPeak: b.expPeak, exportOffUnits: b.exportOffUnits, exportPeakUnits: b.exportPeakUnits,
      allInOff: b.allInOff, allInPeak: b.allInPeak, fixed: b.fixed, taxPct: b.taxPct, hasQr: !!p.qr
    }
  };
}

function billFolder_() {
  var s = settings_(), folder = null;
  if (s.billFolder) { try { folder = DriveApp.getFolderById(s.billFolder); } catch (e) { folder = null; } }
  if (!folder) {
    folder = DriveApp.createFolder(ss_().getName() + ' - Bills');
    setSetting_('Bills folder ID', folder.getId());
  }
  return folder;
}

/** Save the PDF, the Bills row, the 12-month history; update rates; email a summary. */
function saveBill_(p) {
  ensureBillTabs_(); ensureSettings_();
  var r = parseBill(p.tokens, p.qr), b = r.bill;
  if (!b.ref || !b.month) throw new Error('This does not look like an IESCO bill (no reference number or bill month).');
  var all = readBills_();
  var prev = all.filter(function (x) { return x.ref === b.ref && x.month < b.month; })
    .sort(function (x, y) { return x.month < y.month ? 1 : -1; })[0];
  var cost = unitCostChange(prev, b);
  var acc = accounts_();
  var nick = String(p.nickname || '').replace(/[\/:*?"<>|]/g, ' ').trim() || nickFor_(acc, b.ref, b.meterNo);
  var name = '';

  if (p.data) {
    name = nick + ' - ' + b.month + ' - ' + fmtRef_(b.ref) + '.pdf';
    var file = billFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(p.data), 'application/pdf', name));
    b.pdf = file.getUrl();
  }
  b.uploadedAt = new Date();
  b.checksText = r.checks.join(' | ');
  var row = BILL_COLS.map(function (c) { var v = b[c[1]]; return v === undefined || v === null ? '' : v; });
  row = row.map(function (v) { return typeof v === 'string' && v.length > 45000 ? v.slice(0, 45000) : v; });

  var sh = ss_().getSheetByName(TAB.B);
  var same = all.filter(function (x) { return x.ref === b.ref && x.month === b.month; })[0];
  if (same) {
    if (!b.pdf) row[BILL_COLS.map(function (c) { return c[1]; }).indexOf('pdf')] = same.pdf || '';
    sh.getRange(same.row, 1, 1, row.length).setValues([row]);
  } else {
    sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  }
  if (sh.getLastRow() > 2) sh.getRange(2, 1, sh.getLastRow() - 1, BILL_COLS.length).sort([{ column: 2, ascending: true }, { column: 1, ascending: true }]);

  saveHistory_(b.ref, b.month, r.history);
  syncAccounts_(b.ref, nick);
  var updated = applyBillRates_(b);
  var waiting = nextBills(readBills_(), today_()).filter(function (n) { return n.due; });
  acc = accounts_();
  try { billEmail_(b, nick, cost, r.checks, waiting, acc); } catch (e) { /* email is optional */ }
  return { ok: true, saved: true, replaced: !!same, cost: cost, updated: updated, checks: r.checks, nickname: nick,
    fileName: name, missing: waiting.map(function (m) { return nickFor_(acc, m.ref, m.meterNo) + ' (' + fmtRef_(m.ref) + ')'; }),
    pdf: b.pdf || '' };
}

/** Upsert the 12-month history rows (key: reference + month). Newer bills win. */
function saveHistory_(ref, fromMonth, hist) {
  if (!hist.length) return;
  var sh = ss_().getSheetByName(TAB.H), at = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, H_HEAD.length).getValues().forEach(function (r, i) {
      at[String(r[0]) + '|' + monthStr_(r[1])] = { row: i + 2, from: monthStr_(r[7]) };
    });
  }
  var add = [];
  hist.forEach(function (h) {
    var vals = [ref, h.month, h.status, h.mdi, h.units, h.bill, h.paid, fromMonth];
    var cur = at[ref + '|' + h.month];
    if (cur) { if (cur.from <= fromMonth) sh.getRange(cur.row, 1, 1, vals.length).setValues([vals]); }
    else add.push(vals);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, H_HEAD.length).setValues(add);
  if (sh.getLastRow() > 2) sh.getRange(2, 1, sh.getLastRow() - 1, H_HEAD.length).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
}

/**
 * Settings follow the bills: each rate at its highest over the last N bill months.
 * The per-meter bill rows (used for the billing-period estimate) follow that meter's latest bill.
 * Returns lines like 'Tax %: 55.53 -> 63.83'.
 */
function applyBillRates_(b) {
  var s = settings_(), out = [];
  if (!s.billRates) return out;
  var bills = readBills_(), pr = planningRates(bills, s.billsN);
  var span = pr.months.length ? (pr.months[pr.months.length - 1] + (pr.months.length > 1 ? ' to ' + pr.months[0] : '')) : '';
  var note = 'From bills: highest of ' + pr.months.length + ' month' + (pr.months.length > 1 ? 's' : '') + ' (' + span + ').';
  var set = function (label, old, val, dp) {
    if (val === null || val === undefined) return;
    val = Math.round(val * Math.pow(10, dp)) / Math.pow(10, dp);
    if (old === null || Math.abs(old - val) > 1e-9) out.push(label + ': ' + (old === null ? 'blank' : old) + ' -> ' + val);
    setSetting_(label, val); setNote_(label, note);
  };
  set('Peak rate Rs per unit', s.peakRate, pr.peakRate, 2);
  set('Off-peak rate Rs per unit', s.offRate, pr.offRate, 2);
  set('Surcharges Rs per unit', s.surcharge, pr.surcharge, 2);
  set('Tax %', s.taxPct, pr.taxPct, 2);
  set('Fixed charge Rs per kW', s.perKw, pr.perKw, 0);
  set('Fuel adjustment Rs per unit', s.fpa, pr.fpa, 2);

  // Per-meter rows of the 2-meter estimate (G-6 layout): match by meter number.
  [1, 2].forEach(function (i) {
    var k = 'Meter ' + i + ' ', mine = s.bills[i - 1];
    if (!mine.no || String(mine.no).replace(/^0+/, '') !== String(b.meterNo).replace(/^0+/, '')) return;
    var latest = bills.filter(function (x) { return x.ref === b.ref; }).sort(function (x, y) { return x.readDate < y.readDate ? 1 : -1; })[0];
    if (!latest || latest.readDate < mine.date) return;
    var kw = planningRates(bills.filter(function (x) { return x.ref === b.ref; }).map(function (x) {
      return { month: x.month, readDate: x.readDate, perKw: x.billedKw };
    }), s.billsN).perKw;
    setSetting_(k + 'bill reading date', latest.readDate);
    setSetting_(k + 'bill off-peak reading', latest.impOff);
    setSetting_(k + 'bill peak reading', latest.impPeak);
    if (kw !== null && kw !== mine.kw) { out.push(k + 'max demand kW: ' + mine.kw + ' -> ' + kw); setSetting_(k + 'max demand kW', kw); }
    out.push(k + 'bill readings now from ' + latest.readDate);
  });
  return out;
}

function setNote_(label, note) {
  var sh = ss_().getSheetByName(TAB.S), vals = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === label) { sh.getRange(i + 1, 3).setValue(note); return; }
}

function reapplyBillRates() {
  var bills = readBills_();
  if (!bills.length) { SpreadsheetApp.getUi().alert('No bills uploaded yet.'); return; }
  var latest = bills.sort(function (x, y) { return x.readDate < y.readDate ? 1 : -1; })[0];
  var out = applyBillRates_(latest);
  SpreadsheetApp.getUi().alert(out.length ? 'Settings updated:\n\n' + out.join('\n') : 'Settings already match the bills.');
}

function rsN_(x) { return x === '' || x === null || x === undefined ? '-' : rs_(x); }

function billEmail_(b, nick, cost, checks, waiting, acc) {
  var s = settings_();
  if (!s.email) return;
  var tax = 1 + (numOrNull(b.taxPct) || 0) / 100;
  var L = [];
  L.push(nick + ' - bill for ' + b.month + ' (' + fmtRef_(b.ref) + ')');
  L.push('  Pay ' + rsN_(b.payable) + ' by ' + (b.dueDate ? nice_(b.dueDate) : '?') +
    (b.payableTill ? '  (after due date: ' + rsN_(b.payableTill) + ')' : ''));
  L.push('  Units: ' + b.units + ' (off-peak ' + b.unitsOff + ', peak ' + b.unitsPeak + ')');
  if (b.netMeter) L.push('  Solar exported: off-peak ' + b.exportOffUnits + ', peak ' + b.exportPeakUnits + ' units');
  L.push('');
  L.push('COST PER UNIT, everything included (rate, surcharges, fuel adjustment, taxes)');
  L.push('  ' + costLine_('Off-peak', cost.off, cost.prevOff, cost.offPct, cost.prevMonth));
  L.push('  ' + costLine_('Peak', cost.peak, cost.prevPeak, cost.peakPct, cost.prevMonth));
  if (b.fixed) L.push('  Plus the fixed monthly charge: ' + rsN_(b.fixed * tax) + ' with tax, whatever the units');
  if (cost.prevOff === undefined) L.push('  (First bill on file for this meter, so nothing to compare with yet.)');
  if (s.billRates && s.offRate !== null && s.peakRate !== null) {
    var ur = unitRates(s);
    L.push('');
    L.push('Daily estimates now use Rs ' + ur.off.toFixed(2) + ' off-peak and Rs ' + ur.peak.toFixed(2) +
      ' peak per unit (highest of the last ' + s.billsN + ' bill months).');
  }
  if (checks.length) { L.push(''); L.push('PLEASE CHECK'); checks.forEach(function (c) { L.push('  ! ' + c); }); }
  if (waiting.length) {
    L.push(''); L.push('Other bills that should be out by now:');
    waiting.forEach(function (m) { L.push('  ' + nickFor_(acc, m.ref, m.meterNo) + ': ' + m.ref); });
    L.push('  Download: ' + s.billSite); L.push('  Upload: ' + uploadUrl_(s));
  }
  var arrow = function (pct) { return pct === null || pct === undefined ? '' : pct > 0 ? ' (+' + pct + '%)' : pct < 0 ? ' (' + pct + '%)' : ''; };
  MailApp.sendEmail({ to: s.email,
    subject: nick + ' bill ' + b.month + ': ' + rsN_(b.payable) + ' due ' + (b.dueDate ? nice_(b.dueDate).slice(4) : '') +
      ' | off-peak Rs ' + (cost.off === null ? '?' : cost.off.toFixed(1)) + arrow(cost.offPct) +
      ', peak Rs ' + (cost.peak === null ? '?' : cost.peak.toFixed(1)) + arrow(cost.peakPct) + (checks.length ? ' | CHECK' : ''),
    body: L.join('\n') });
}

function uploadUrl_(s) { return (s.pageUrl || '').replace(/#.*$/, '') + '#bill'; }

/** From the reminder day, every other morning: which meters have no bill for this month yet. */
function billReminder_() {
  var s = settings_();
  if (!s.email || !s.remind) return;
  var today = today_();
  if (s.lastReminder === today) return;
  var acc = accounts_();
  // Each meter's next bill is expected a month after its last one was issued; remind every other day from then.
  var due = nextBills(readBills_(), today).filter(function (n) { return n.due && dayDiff(n.expected, today) % 2 === 0; });
  if (!due.length) return;
  var L = ['These electricity bills should be out by now and are not uploaded yet:', ''];
  due.forEach(function (m) {
    L.push(nickFor_(acc, m.ref, m.meterNo) + ' (expected ' + nice_(m.expected) + ')');
    L.push('   ' + m.ref + '   <- press and hold to copy');
    L.push('');
  });
  L.push('1. Open ' + s.billSite + ' and paste the reference number.');
  L.push('2. Download the bill as PDF.');
  L.push('3. Upload it here: ' + uploadUrl_(s));
  L.push('');
  L.push('Reminders for a meter stop once its new bill is uploaded. Turn them off in Settings > Bill reminders.');
  MailApp.sendEmail({ to: s.email, subject: 'Bill to upload: ' + due.map(function (m) { return nickFor_(acc, m.ref, m.meterNo); }).join(', '),
    body: L.join('\n') });
  setSetting_('Last bill reminder', today);
}

/** One line per reference: latest bill, for the sidebar and the page. */
function billSummary_() {
  var acc = accounts_(), today = today_();
  return nextBills(readBills_(), today).map(function (n) {
    return { ref: n.ref, refShow: fmtRef_(n.ref), meterNo: n.meterNo, nickname: nickFor_(acc, n.ref, n.meterNo),
      month: n.lastMonth, expected: n.expected, due: n.due };
  });
}

function showBills() {
  ensureBillTabs_(); ensureSettings_();
  var s = settings_(), list = billSummary_();
  var esc = function (x) { return String(x === undefined || x === null ? '' : x).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var rows = list.map(function (b) {
    return '<div class="b"><b>' + esc(b.nickname) + '</b><div class="r">' + esc(b.refShow) + '</div>' +
      '<div class="m">Last bill ' + esc(b.month) + ' &middot; next expected ' + esc(b.expected) + (b.due ? ' &middot; <b>due now</b>' : '') + '</div>' +
      '<button onclick="cp(\'' + esc(b.ref) + '\', this)">Copy reference</button></div>';
  }).join('');
  var html = '<style>body{font:14px system-ui,sans-serif;margin:12px}a{color:#0f5c55}.b{border-bottom:1px solid #ddd;padding:10px 0}' +
    '.r{font:600 18px ui-monospace,monospace;letter-spacing:.03em}.m{color:#555;margin:3px 0 6px}button{font:inherit;padding:6px 10px;cursor:pointer}' +
    '.go{display:block;margin:8px 0;padding:10px;border:1px solid #0f5c55;border-radius:8px;text-align:center;text-decoration:none;font-weight:600}</style>' +
    '<a class="go" href="' + esc(s.billSite) + '" target="_blank">1. Open IESCO bill site</a>' +
    '<p>2. Copy a reference, paste it on the site, download the PDF.</p>' +
    '<a class="go" href="' + esc(uploadUrl_(s)) + '" target="_blank">3. Upload the PDFs</a>' +
    (rows || '<p>No bills yet. Upload the first one and its reference shows here.</p>') +
    '<p style="color:#555">Nicknames can be changed in the Bill Accounts tab.</p>' +
    '<script>function cp(t,b){var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();' +
    'try{document.execCommand("copy");b.textContent="Copied";}catch(e){b.textContent=t;}a.remove();' +
    'if(navigator.clipboard)navigator.clipboard.writeText(t).catch(function(){});setTimeout(function(){b.textContent="Copy reference";},2000);}</script>';
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(html).setTitle('Bills'));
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

    if (p.action === 'billParse') return json_(billPreview_(p));
    if (p.action === 'billSave') {
      var bl = LockService.getScriptLock();
      bl.waitLock(30000);
      try { return json_(saveBill_(p)); } finally { bl.releaseLock(); }
    }
    if (p.action === 'billList') return json_({ ok: true, bills: billSummary_(), site: s.billSite });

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
    typicalFor: typicalFor, analysisRows: analysisRows, statusFor: statusFor, LAYOUTS: LAYOUTS, layoutOf: layoutOf,
    layoutRegs: layoutRegs, rHead: rHead, aHead: aHead, addMonths: addMonths, addDays: addDays,
    periodFor: periodFor, valueAt: valueAt, billsSwapped: billsSwapped, unitRates: unitRates,
    costReport: costReport, emailText: emailText, parseBill: parseBill, parseBillQR: parseBillQR,
    rateChanges: rateChanges, planningRates: planningRates, missingBills: missingBills, nextBills: nextBills,
    unitCostChange: unitCostChange, costLine_: costLine_ };
}