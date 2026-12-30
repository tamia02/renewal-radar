/* Renewal Radar - UI. Reads a CSV in the browser, renders the pipeline, keeps "renewed" clicks in localStorage. */
(function () {
  const SAMPLE = [
    'client,service,amount,start_date,cycle_days,notes',
    'Northline Interiors,Website maintenance,4500,2026-09-15,90,quarterly retainer',
    'Kaya Studio,Catalog refresh,9000,2026-11-01,60,',
    'Ravi Textiles,Domain + hosting,1200,2026-12-29,365,renews yearly',
    '"Sharma, Mehta & Co",Brand retainer,"12,000",2026-12-20,45,quoted commas test',
    'Old Client Co,Monthly retainer,6000,2026-11-30,30,cycle lands today',
    'Mira Design,Landing page care,3500,2027-01-20,30,starts next month',
    'Incomplete Example,No amount here,,2026-11-01,30,should be flagged'
  ].join('\n');

  const STORE = 'renewalRadar.renewed.v1';
  const state = { rows: [], today: todayUtc(), horizon: 30 };

  const $ = id => document.getElementById(id);

  function todayUtc() {
    const n = new Date();
    return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
  }

  function loadRenewed() {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { return {}; }
  }
  function saveRenewed(obj) { localStorage.setItem(STORE, JSON.stringify(obj)); }
  function rowKey(r) { return r.client + '|' + r.service; }

  function money(n) { return '₹' + Number(n).toLocaleString('en-IN'); }

  function render() {
    const renewed = loadRenewed();
    // Apply "mark renewed" clicks: each click pushes that row's start date forward by whole cycles.
    const adjusted = state.rows.map(r => {
      const extra = renewed[rowKey(r)] || 0;
      if (!extra || !r.start || !r.cycle) return r;
      return Object.assign({}, r, { start: RR.addDays(r.start, extra * r.cycle) });
    });

    const list = RR.analyse(adjusted, state.today, state.horizon);
    const s = RR.summarise(list, state.horizon);

    $('summary').hidden = false;
    $('s-risk').textContent = money(s.atRisk);
    $('s-risk-note').textContent = s.top ? 'Largest: ' + s.top.client + ' (' + money(s.top.amount) + ')' : 'Nothing due in this window.';
    $('s-slipped').textContent = String(s.slippedCount);
    $('s-slipped-note').textContent = s.slipped ? money(s.slipped) + ' already past its date' : 'No date has passed unrenewed.';
    $('s-due').textContent = String(s.dueCount);
    $('s-due-note').textContent = s.laterCount + ' renew later than ' + s.horizonDays + ' days.';
    $('s-bad').textContent = String(s.incompleteCount);

    const tbody = $('rows');
    tbody.innerHTML = '';
    const sorted = RR.sortByDays(list);
    sorted.forEach((r, i) => {
      const tr = document.createElement('tr');
      const status = r.complete ? r.status : 'incomplete';
      const days = r.daysLeft == null ? '—' : (r.daysLeft === 0 ? 'today' : String(r.daysLeft));
      tr.innerHTML =
        '<td>' + esc(r.client || '(no name)') + '</td>' +
        '<td>' + esc(r.service || '—') + '</td>' +
        '<td class="num">' + (r.amount == null ? '—' : money(r.amount)) + '</td>' +
        '<td>' + (r.next ? RR.fmt(r.next) : '—') + '</td>' +
        '<td class="num">' + days + '</td>' +
        '<td><span class="chip ' + status + '">' + labelFor(r) + '</span></td>' +
        '<td class="num"></td>';
      const cell = tr.lastElementChild;
      if (r.complete) {
        const msgBtn = document.createElement('button');
        msgBtn.className = 'act';
        msgBtn.textContent = 'Message';
        msgBtn.addEventListener('click', () => showMessage(r));
        const renewBtn = document.createElement('button');
        renewBtn.className = 'act';
        renewBtn.textContent = 'Mark renewed';
        renewBtn.addEventListener('click', () => markRenewed(r));
        cell.appendChild(msgBtn);
        cell.appendChild(renewBtn);
      }
      tbody.appendChild(tr);
    });

    $('tablewrap').hidden = false;
    $('asof').textContent = 'As of ' + RR.fmt(state.today) + '. Sorted by money at risk first.';

    const problems = list.filter(r => !r.complete);
    if (problems.length) {
      $('errors').hidden = false;
      $('errorlist').innerHTML = problems.map(r =>
        '<li>Line ' + r.line + ' — ' + esc(r.client || '(no name)') + ': ' + esc(r.problems.join(', ')) + '</li>'
      ).join('');
    } else {
      $('errors').hidden = true;
    }
  }

  function labelFor(r) {
    if (!r.complete) return 'needs fixing';
    if (r.status === 'slipped') return 'passed ' + r.daysSinceLast + 'd ago';
    if (r.status === 'due') return r.daysLeft === 0 ? 'due today' : 'due in ' + r.daysLeft + 'd';
    return 'later';
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function showMessage(r) {
    $('msgbox').hidden = false;
    $('msgtext').textContent = RR.message(r);
    $('copied').hidden = true;
    $('msgbox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function markRenewed(r) {
    // Catch the row up to the latest cycle boundary on or before today, so its next renewal is in the future.
    const k = rowKey(r);
    const elapsed = Math.floor((state.today.getTime() - r.start.getTime()) / (r.cycle * RR.DAY));
    const cyclesToAdd = elapsed + 1;
    const renewed = loadRenewed();
    renewed[k] = (renewed[k] || 0) + cyclesToAdd;
    saveRenewed(renewed);
    render();
  }

  function ingest(text) {
    const parsed = RR.parseCsv(text);
    if (parsed.errors.length) {
      $('errors').hidden = false;
      $('errorlist').innerHTML = parsed.errors.map(e => '<li>' + esc(e) + '</li>').join('');
      return;
    }
    state.rows = parsed.rows;
    render();
  }

  $('sample').addEventListener('click', () => ingest(SAMPLE));
  $('file').addEventListener('change', ev => {
    const f = ev.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => ingest(String(reader.result));
    reader.readAsText(f);
  });
  $('parse').addEventListener('click', () => ingest($('csvtext').value));
  $('reset').addEventListener('click', () => { localStorage.removeItem(STORE); render(); });
  if (location.hash === '#sample') ingest(SAMPLE);

  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('msgtext').textContent);
      $('copied').hidden = false;
    } catch (e) {
      const range = document.createRange();
      range.selectNodeContents($('msgtext'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      $('copied').textContent = 'Selected — press Ctrl/Cmd+C';
      $('copied').hidden = false;
    }
  });
})();
