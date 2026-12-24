{
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const CUSTOMERS = {
    'Budgeting app': ['/link/token/create', '/item/public_token/exchange', '/item/get', '/item/remove', '/transactions/sync', '/transactions/recurring/get', '/accounts/balance/get'],
    'Bank payments platform': ['/link/token/create', '/item/public_token/exchange', '/auth/get', '/identity/match', '/signal/evaluate', '/transfer/authorization/create', '/transfer/create', '/transfer/get', '/transfer/event/sync'],
    'Online lender': ['/link/token/create', '/user/create', '/cra/check_report/create', '/cra/check_report/base_report/get', '/cra/check_report/income_insights/get', '/cra/check_report/partner_insights/get', '/cra/check_report/verification/pdf/get'],
    'Business onboarding tool': ['/link/token/create', '/business_verification/create', '/business_verification/get', '/watchlist_screening/entity/create', '/watchlist_screening/entity/get'],
  };
  const TITLES = { must: 'Every customer on this endpoint must act', use: 'Act only if you use the field', watch: 'Handle a new case' };
  let names = Object.keys(CUSTOMERS), traffic = null; // traffic: calls by customer, once a log is loaded
  const plaid = window.PLAID;
  let own = null;      // a comparison made from the visitor's own files
  let view = plaid.from[0];
  let customer = names[0];
  let chosen = new Set(CUSTOMERS[customer]);
  const off = new Set();
  let only = null;     // one endpoint picked from the row of plugs
  let last = new Set(); // cables already drawn, so only new ones animate

  const source = () => own || view;
  const key = (g) => [g.level, g.side, g.kind, g.field].join('|');
  const worst = (list = []) => ['must', 'use', 'watch'].find((l) => list.some((c) => c.level === l)) || '';
  const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

  function draw() {
    const src = source();
    const used = src.endpoints.filter((e) => chosen.has(e));
    if (!chosen.has(only)) only = null;
    const groups = ApiDiff.group(src.changes, used);
    const active = groups.filter((g) => !off.has(key(g)));
    $('headline').textContent = `${own ? 'This' : 'Plaid’s'} API description changed ${plural(src.total, 'time')}. ${own ? 'You have' : 'This customer has'} ${plural(active.length, 'change')} to check.`;
    panel(used); untangle(used); plugs(used);
    const seen = only ? groups.filter((g) => g.endpoints.includes(only)) : groups;
    $('listhead').innerHTML = only ? `What to check on <code>${esc(only)}</code>` : 'What to check';
    $('intro').innerHTML = only ? '<button type="button" class="link" data-all>Show every endpoint</button>'
      : groups.length ? 'A change to a shared object appears once, however many endpoints return it. Mark a change if it does not apply and the note rewrites itself.' : '';
    $('list').innerHTML = seen.length ? ['must', 'use', 'watch'].map((level) => {
      const mine = seen.filter((g) => g.level === level);
      return mine.length ? `<div class="level ${level}"><h3><b>${mine.length}</b> ${TITLES[level]}</h3>${mine.map((g) => {
        const k = key(g), text = ApiDiff.explain(g, '\u0001');
        const html = esc(text).replace('\u0001', `<code>${esc(g.field)}</code>`);
        const more = g.fields.length > 1 ? ` Also in ${plural(g.fields.length - 1, 'similar field')}.` : '';
        return `<div class="row${off.has(k) ? ' off' : ''}"><div>${html}<small>${g.side === 'request' ? 'Sent to' : g.side === 'response' ? 'Returned by' : 'Endpoint'} ${g.endpoints.map(esc).join(', ')}.${more}</small></div><button type="button" data-k="${esc(k)}" aria-pressed="${off.has(k)}">${off.has(k) ? 'Put back' : 'Does not apply'}</button></div>`;
      }).join('')}</div>` : '';
    }).join('') : `<p class="none">${used.length ? 'Nothing to check here.' : 'Plug in at least one endpoint above.'}</p>`;
    $('note').textContent = used.length ? Note.write({ api: own ? own.title : 'Plaid API', since: own ? null : view.date, until: plaid.to.date, checked: used.length, groups: active }) : '';
    $('say').textContent = `${used.length} of ${src.endpoints.length} endpoints plugged in. Choose any socket to add or remove one.`;
    hits(); cables(used); ranks();
  }

  // The same comparison for every customer at once, so the first call goes to whoever breaks first.
  const book = () => Usage.rank(traffic || Object.entries(CUSTOMERS).map(([name, l]) => ({ name, calls: Object.fromEntries(l.filter((e) => source().endpoints.includes(e)).map((e) => [e, 1])) })), source().changes, ApiDiff.group);
  function ranks() {
    const l = own && !traffic ? [] : book(), hurt = l.filter((c) => c.must).length;
    $('ranksay').textContent = !l.length ? 'Load a log to see which of your customers call the endpoints that changed.' : `${hurt ? `${hurt} of ${l.length} ${hurt === 1 ? 'has' : 'have'} a change that will break them.` : `None of these ${l.length} has a change that will break them.`}${traffic ? '' : ' These customers are invented. Load a log with a customer and a path on each line to see your own.'}`;
    $('ranks').innerHTML = l.slice(0, 30).map((c) => `<button type="button" data-w="${esc(c.name)}" aria-pressed="${c.name === customer}"><b>${esc(c.name)}</b><span>${[c.must && `<i class="must">${c.must} must fix</i>`, c.use && `<i class="use">${c.use} to check</i>`, c.watch && `<i class="watch">${plural(c.watch, 'new case')}</i>`].filter(Boolean).join('') || 'Nothing to do'}</span>${traffic ? `<small>${plural(c.total, 'call')}${c.risk ? `, ${Math.round((100 * c.risk) / c.total)}% through something that breaks` : ''}</small>` : ''}</button>`).join('') + (l.length > 30 ? `<p>${l.length - 30} more in the download.</p>` : '');
    $('allnotes').hidden = !l.length;
  }

  // Endpoints sit in modules by the first part of their path. Small families share one module.
  function panel(used) {
    const src = source(), fam = {};
    for (const e of src.endpoints) (fam[e.split('/')[1] || 'root'] ||= []).push(e);
    const big = Object.entries(fam).filter(([, l]) => l.length >= 4).sort((a, b) => b[1].length - a[1].length);
    const small = Object.entries(fam).filter(([, l]) => l.length < 4).flatMap(([, l]) => l);
    if (small.length) big.push(['everything else', small]);
    $('panel').innerHTML = big.map(([name, list]) => `<div class="mod"><div class="jacks">${list.sort().map((e) => `<i data-e="${esc(e)}" class="${worst(src.changes[e])}${chosen.has(e) ? ' on' : ''}" title="${esc(e)}"></i>`).join('')}</div><span>${esc(name.replace(/_/g, ' '))}</span></div>`).join('');
    $('panel').setAttribute('aria-label', `${src.endpoints.length} endpoints grouped by the first part of their path. ${Object.keys(src.changes).length} have a change to check. ${used.length} are plugged in for this customer.`);
  }

  // Plugs follow the left-to-right order of their sockets, so the cables cross as little as possible.
  function untangle(used) {
    const x = new Map([...$('panel').querySelectorAll('.on')].map((i) => [i.dataset.e, i.getBoundingClientRect().left]));
    if (used.length > MAX) { const rank = { must: 0, use: 1, watch: 2, '': 3 }; const of = (e) => rank[worst(source().changes[e])]; used.sort((a, b) => of(a) - of(b)); }
    const show = used.splice(0, MAX); if (innerWidth > 820) show.sort((a, b) => x.get(a) - x.get(b));
    used.unshift(...show);
  }

  const MAX = 14; // past this many the row of plugs stops being readable
  function plugs(used) {
    const src = source();
    $('ends').innerHTML = used.length ? used.slice(0, MAX).map((e) => {
      const n = ApiDiff.group(src.changes, [e]).filter((g) => !off.has(key(g))).length;
      return `<button type="button" data-p="${esc(e)}" class="${worst(src.changes[e]) || 'quiet'}" aria-pressed="${only === e}"><code>${esc(e).replace(/([/_])/g, '<wbr>$1')}</code><span>${n ? plural(n, 'change') : 'No change'}</span></button>`;
    }).join('') + (used.length > MAX ? `<p>${used.length - MAX} more are plugged in.</p>` : '') : '<p>No endpoint is plugged in.</p>';
  }

  function cables(used) {
    const box = $('rack').getBoundingClientRect(), svg = $('cables'), stacked = innerWidth <= 820;
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const jack = new Map([...$('panel').querySelectorAll('.on')].map((i) => [i.dataset.e, i]));
    const order = [...$('ends').querySelectorAll('[data-p]')].map((b) => b.dataset.p);
    svg.innerHTML = order.map((e, i) => {
      const a = jack.get(e).getBoundingClientRect(), b = $('ends').children[i].getBoundingClientRect();
      const x1 = a.left - box.left + a.width / 2, y1 = a.top - box.top + a.height / 2;
      const x2 = b.left - box.left + (stacked ? 0 : 15), y2 = b.top - box.top + (stacked ? b.height / 2 : 0);
      const drop = y2 - y1;
      const d = stacked ? `M${x1} ${y1}C${x1} ${y1 + 90} ${x2 - 26} ${y1 + 60} ${x2 - 17} ${Math.min(y2 - 10, y1 + 230)}S${x2 - 24} ${y2} ${x2} ${y2}`
        : `M${x1} ${y1}C${x1} ${y1 + drop * 0.75} ${x2} ${y2 - drop * 0.55} ${x2} ${y2}`;
      const c = worst(source().changes[e]) || 'quiet';
      return `<g class="${c}${only && only !== e ? ' dim' : ''}${last.has(e) ? '' : ' new'}"><path class="sh" d="${d}"/><path pathLength="1" d="${d}"/><circle cx="${x1}" cy="${y1}" r="${stacked ? 6 : 8}"/><circle class="tip" cx="${x2}" cy="${y2}" r="5"/></g>`;
    }).join('');
    last = new Set(used);
  }

  function hits() {
    const q = $('find').value.trim().toLowerCase();
    for (const i of $('panel').querySelectorAll('i')) i.classList.toggle('miss', !!q && !i.dataset.e.toLowerCase().includes(q));
    const all = q ? source().endpoints.filter((e) => e.toLowerCase().includes(q)) : [];
    $('hits').innerHTML = all.slice(0, 12).map((e) => `<button type="button" data-h="${esc(e)}" aria-pressed="${chosen.has(e)}">${esc(e)}</button>`).join('') + (all.length > 12 ? `<span>${all.length - 12} more</span>` : q && !all.length ? '<span>No endpoint matches.</span>' : '');
  }

  function menus() {
    $('customer').innerHTML = (own ? ['Every endpoint', ...(traffic ? names : []), 'Custom'] : [...names, 'Custom']).map((n) => `<option${n === customer ? ' selected' : ''}>${n}</option>`).join('');
    $('sincebox').hidden = !!own;
    $('sincebox').style.display = own ? 'none' : '';
    $('since').innerHTML = plaid.from.map((f, i) => `<option value="${i}">${Note.day(f.date)}</option>`).join('');
  }

  $('customer').onchange = (e) => {
    customer = e.target.value;
    if (customer === 'Every endpoint') chosen = new Set(own.endpoints);
    else choose(customer);
    off.clear(); only = null; draw();
  };
  function choose(name) { const t = traffic && traffic.find((c) => c.name === name); if (t) chosen = new Set(Object.keys(t.calls)); else if (CUSTOMERS[name]) chosen = new Set(CUSTOMERS[name]); }
  $('ranks').onclick = (e) => { const b = e.target.closest('[data-w]'); if (!b) return; customer = b.dataset.w; choose(customer); off.clear(); only = null; menus(); draw(); $('rack').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  $('log').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = Usage.read(await f.text(), source().endpoints); traffic = r.customers; names = book().map((c) => c.name); customer = names[0]; choose(customer); off.clear(); only = null; menus(); draw();
      $('logsay').textContent = `${plural(traffic.length, 'customer')} found in ${f.name}.${r.unknown.length ? ` ${plural(r.unknown.length, 'path')} not in this API: ${r.unknown.slice(0, 3).join(', ')}${r.unknown.length > 3 ? ' and others' : ''}.` : ''}`;
    } catch (err) { $('logsay').textContent = err instanceof SyntaxError ? 'That log could not be read. Use CSV, JSON lines or a HAR file.' : err.message; }
  };
  $('allnotes').onclick = () => {
    const text = book().map((c) => `${c.name}\n${'='.repeat(c.name.length)}\n\n${Note.write({ api: own ? own.title : 'Plaid API', since: own ? null : view.date, until: plaid.to.date, checked: c.used.length, groups: c.groups })}`).join('\n\n\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'customer-notes.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('since').onchange = (e) => { view = plaid.from[+e.target.value]; off.clear(); draw(); };
  const plug = (e) => { chosen.has(e) ? chosen.delete(e) : chosen.add(e); customer = 'Custom'; $('customer').value = 'Custom'; draw(); };
  $('find').oninput = () => { hits(); cables(source().endpoints.filter((e) => chosen.has(e))); };
  $('hits').onclick = (e) => { const h = e.target.dataset.h; if (!h) return; plug(h); [...document.querySelectorAll('[data-h]')].find((b) => b.dataset.h === h)?.focus({ preventScroll: true }); };
  $('panel').onclick = (e) => { if (e.target.dataset.e) plug(e.target.dataset.e); };
  $('panel').onpointerover = (e) => { if (e.target.dataset.e) $('say').textContent = e.target.dataset.e; };
  $('panel').onpointerleave = () => { $('say').textContent = `${source().endpoints.filter((e) => chosen.has(e)).length} of ${source().endpoints.length} endpoints plugged in. Choose any socket to add or remove one.`; };
  $('ends').onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; const p = b.dataset.p; only = only === p ? null : p; draw(); [...document.querySelectorAll('[data-p]')].find((x) => x.dataset.p === p)?.focus({ preventScroll: true }); };
  $('intro').onclick = (e) => { if ('all' in e.target.dataset) { only = null; draw(); } };
  $('list').onclick = (e) => {
    const k = e.target.dataset.k; if (!k) return;
    off.has(k) ? off.delete(k) : off.add(k); draw();
    [...document.querySelectorAll('[data-k]')].find((b) => b.dataset.k === k)?.focus({ preventScroll: true });
  };
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('note').textContent); $('copied').textContent = 'Copied.'; }
    catch { getSelection().selectAllChildren($('note')); $('copied').textContent = 'The note is selected. Copy it from here.'; }
    setTimeout(() => { $('copied').textContent = ''; }, 4000);
  };

  async function compareFiles() {
    const a = $('fileold').files[0], b = $('filenew').files[0];
    if (!a || !b) { $('filestatus').textContent = 'Choose the other version too.'; return; }
    try {
      const [old, now] = await Promise.all([a, b].map(async (f) => {
        const text = await f.text();
        const spec = /^\s*\{/.test(text) ? JSON.parse(text) : jsyaml.load(text, { schema: jsyaml.JSON_SCHEMA });
        if (!spec || !spec.paths || !/^3/.test(spec.openapi)) throw new Error(`${f.name} is not an OpenAPI 3 file.`);
        return spec;
      }));
      const result = ApiDiff.compare(old, now), changes = {};
      for (const [name, list] of Object.entries(result)) {
        const keep = list.filter((c) => c.level !== 'safe');
        if (keep.length) changes[name] = keep;
      }
      own = { title: String((now.info || {}).title || 'API'), endpoints: Object.keys(ApiDiff.endpoints(old)), total: ApiDiff.group(result, Object.keys(result), true).length, changes };
      traffic = null; $('logsay').textContent = ''; customer = 'Every endpoint'; chosen = new Set(own.endpoints); off.clear();
      menus(); draw(); scrollTo(0, 0);
      $('filestatus').textContent = 'Showing your files. Reload the page to go back to the Plaid example.';
    } catch (err) { $('filestatus').textContent = `That did not work. ${err.message}`; }
  }
  $('fileold').onchange = $('filenew').onchange = compareFiles;

  menus(); draw();
  let width = 0;
  new ResizeObserver(() => { const w = $('rack').clientWidth; if (w !== width) { width = w; cables(source().endpoints.filter((e) => chosen.has(e))); } }).observe($('rack'));
  document.fonts?.ready.then(() => cables(source().endpoints.filter((e) => chosen.has(e))));
}
