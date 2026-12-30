/* Node tests for Renewal Radar core logic. Run: node test.js */
const R = require('./radar.js');
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('FAIL', name, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want)); }
}
const today = R.parseDate('2026-12-30');

check('parseDate valid', R.fmt(R.parseDate('2026-09-15')), '2026-09-15');
check('parseDate invalid month', R.parseDate('2026-13-01'), null);
check('parseDate wrong format', R.parseDate('15/09/2026'), null);
check('parseDate impossible day', R.parseDate('2026-02-30'), null);
check('addDays across year end', R.fmt(R.addDays(R.parseDate('2026-12-30'), 3)), '2027-01-02');
check('daysBetween', R.daysBetween(today, R.parseDate('2027-01-13')), 14);

const csv = [
  'client,service,amount,start_date,cycle_days,notes',
  'Northline Interiors,Website maintenance,4500,2026-09-15,90,quarterly',
  'Kaya Studio,Catalog refresh,9000,2026-11-30,30,due today',
  'Ravi Textiles,Domain + hosting,1200,2026-12-29,365,starts yesterday',
  'Mira Design,Landing page care,3500,2027-01-20,30,next month',
  'Bad Row,No amount,,2026-11-01,30,',
  '"Sharma, Mehta & Co",Brand retainer,"12,000",2026-12-20,45,quoted commas'
].join('\n');
const parsed = R.parseCsv(csv);
check('csv row count', parsed.rows.length, 6);
check('csv header ok', parsed.errors, []);
check('quoted comma client', parsed.rows[5].client, 'Sharma, Mehta & Co');
check('quoted comma amount', parsed.rows[5].amount, 12000);
check('blank amount is null', parsed.rows[4].amount, null);
check('bad row flagged', parsed.rows[4].problems.length > 0, true);

const list = R.analyse(parsed.rows, today);
const s = R.summarise(list, 30);
check('Northline due 2026-12-14', R.fmt(list[0].due), '2026-12-14');
check('Northline slipped 16 days', [list[0].status, list[0].daysSinceLast], ['slipped', 16]);
check('Northline at risk', list[0].atRisk, 4500);
check('Kaya due today', [list[1].status, list[1].daysLeft], ['due', 0]);
check('Ravi renews 2027-12-29, later', [list[2].status, R.fmt(list[2].due)], ['later', '2027-12-29']);
check('Mira renews 2027-02-19, later', [list[3].status, list[3].daysLeft, R.fmt(list[3].due)], ['later', 51, '2027-02-19']);
check('Sharma renews 2027-02-03', R.fmt(list[5].due), '2027-02-03');
check('at risk = slipped + due in horizon', s.atRisk, 4500 + 9000);
check('slipped total', s.slipped, 4500);
check('slipped count', s.slippedCount, 1);
check('due count', s.dueCount, 1);
check('later count', s.laterCount, 3);
check('incomplete count', s.incompleteCount, 1);
check('top risk is the largest amount at risk', s.top && s.top.client, 'Kaya Studio');
check('sorted: slipped first', R.sortByDays(list)[0].status, 'slipped');
check('sorted: incomplete last', R.sortByDays(list).slice(-1)[0].status, 'incomplete');
check('message starts with client', R.message(list[0]).indexOf('Hi Northline Interiors') === 0, true);
check('message has due date', R.message(list[0]).indexOf('2026-12-14') > 0, true);
check('message has amount', R.message(list[0]).indexOf('4,500') > 0, true);
check('incomplete row has no message', R.message(list[4]), '');
check('catch-up arithmetic: 16 days over a 90-day cycle', Math.floor((today.getTime() - list[0].start.getTime()) / (90 * R.DAY)), 1);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
