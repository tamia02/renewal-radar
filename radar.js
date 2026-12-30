/* Renewal Radar - core logic. No DOM, no dependencies, testable in Node. */

const DAY = 24 * 60 * 60 * 1000;

function parseDate(s) {
  // Accepts YYYY-MM-DD only. Returns a Date at UTC midnight, or null.
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return null;
  const [y, m, d] = s.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function fmt(d) {
  if (!d) return '';
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  return new Date(d.getTime() + n * DAY);
}

/* Next renewal on or after `today`, rolling forward by whole cycles from start_date. */
function nextRenewal(startDate, cycleDays, today) {
  if (!startDate || !cycleDays || cycleDays <= 0) return null;
  if (startDate.getTime() >= today.getTime()) return startDate;
  const elapsed = Math.floor((today.getTime() - startDate.getTime()) / (cycleDays * DAY));
  let next = addDays(startDate, elapsed * cycleDays);
  while (next.getTime() < today.getTime()) next = addDays(next, cycleDays);
  return next;
}

/* Most recent renewal on or before `today`. This is the date that may have slipped. */
function lastRenewal(startDate, cycleDays, today) {
  if (!startDate || !cycleDays || cycleDays <= 0) return null;
  if (startDate.getTime() > today.getTime()) return null;
  const elapsed = Math.floor((today.getTime() - startDate.getTime()) / (cycleDays * DAY));
  return addDays(startDate, elapsed * cycleDays);
}

function daysBetween(a, b) {
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

function parseCsv(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim() !== '');
  if (!lines.length) return { rows: [], errors: ['The file is empty.'] };
  const header = splitLine(lines[0]).map(h => h.trim().toLowerCase());
  const need = ['client', 'service', 'amount', 'start_date', 'cycle_days'];
  const missing = need.filter(k => !header.includes(k));
  if (missing.length) return { rows: [], errors: ['Missing column(s): ' + missing.join(', ')] };
  const idx = {};
  need.forEach(k => { idx[k] = header.indexOf(k); });
  idx.notes = header.indexOf('notes');
  const rows = [];
  const errors = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitLine(lines[i]);
    const get = k => (idx[k] >= 0 && cells[idx[k]] != null ? cells[idx[k]].trim() : '');
    const row = {
      line: i + 1,
      client: get('client'),
      service: get('service'),
      amountRaw: get('amount'),
      startRaw: get('start_date'),
      cycleRaw: get('cycle_days'),
      notes: get('notes'),
      problems: []
    };
    const amount = Number(row.amountRaw.replace(/[,\s₹$]/g, ''));
    if (!row.client) row.problems.push('no client name');
    if (!row.service) row.problems.push('no service');
    if (row.amountRaw === '' ) row.problems.push('no amount');
    else if (!isFinite(amount) || amount <= 0) row.problems.push('amount is not a positive number');
    row.amount = (row.amountRaw !== '' && isFinite(amount) && amount > 0) ? amount : null;
    const start = parseDate(row.startRaw);
    if (!start) row.problems.push('start_date is not YYYY-MM-DD');
    row.start = start;
    const cycle = Number(row.cycleRaw);
    if (!isFinite(cycle) || cycle <= 0) row.problems.push('cycle_days is not a positive number');
    row.cycle = isFinite(cycle) && cycle > 0 ? Math.round(cycle) : null;
    rows.push(row);
  }
  return { rows, errors };
}

function splitLine(line) {
  // Minimal CSV: supports quoted fields with commas and doubled quotes.
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/* Build the per-client view. dueDate = start_date + one cycle: the renewal that should have happened.
   Negative daysLeft means that date has passed without being marked renewed (money already at risk). */
function analyse(rows, today, horizonDays = 30) {
  return rows.map(r => {
    const complete = r.problems.length === 0;
    const due = complete ? addDays(r.start, r.cycle) : null;
    const daysLeft = due ? daysBetween(today, due) : null;
    let status = 'incomplete';
    let atRisk = 0;
    let slippedAmount = 0;
    if (complete) {
      if (daysLeft < 0) { status = 'slipped'; atRisk = r.amount; slippedAmount = r.amount; }
      else if (daysLeft <= horizonDays) { status = 'due'; atRisk = r.amount; }
      else { status = 'later'; }
    }
    return Object.assign({}, r, {
      complete, due, next: due, daysLeft, daysSinceLast: daysLeft == null ? null : (daysLeft < 0 ? -daysLeft : 0),
      status, atRisk, slippedAmount
    });
  });
}

function sortByDays(list) {
  // Money at risk first (soonest first), then everything else by next date, then incomplete rows.
  return list.slice().sort((a, b) => {
    const ra = a.atRisk > 0 ? 0 : 1;
    const rb = b.atRisk > 0 ? 0 : 1;
    if (ra !== rb) return ra - rb;
    if (a.daysLeft == null && b.daysLeft == null) return a.client.localeCompare(b.client);
    if (a.daysLeft == null) return 1;
    if (b.daysLeft == null) return -1;
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return a.client.localeCompare(b.client);
  });
}

function summarise(list, horizonDays = 30) {
  const valid = list.filter(r => r.complete);
  const atRisk = valid.reduce((s, r) => s + r.atRisk, 0);
  const slipped = valid.reduce((s, r) => s + r.slippedAmount, 0);
  const due = valid.filter(r => r.status === 'due').length;
  const slippedCount = valid.filter(r => r.status === 'slipped').length;
  const later = valid.filter(r => r.status === 'later').length;
  const incomplete = list.filter(r => !r.complete).length;
  return {
    horizonDays, atRisk, slipped, dueCount: due, slippedCount, laterCount: later,
    incompleteCount: incomplete, totalClients: list.length,
    top: valid.filter(r => r.atRisk > 0).sort((a, b) => b.amount - a.amount)[0] || null
  };
}

/* Renewal message: every value comes from the row. Nothing is invented. */
function message(r, currency = '₹') {
  if (!r.complete) return '';
  const date = fmt(r.next);
  const amount = currency + r.amount.toLocaleString('en-IN');
  return 'Hi ' + r.client + ', quick reminder that your ' + r.service + ' renews on ' + date +
    ' for ' + amount + '. Shall I send the invoice for the next cycle?';
}

const API = { parseDate, fmt, addDays, nextRenewal, lastRenewal, daysBetween, parseCsv, analyse, sortByDays, summarise, message, DAY };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.RR = API;
