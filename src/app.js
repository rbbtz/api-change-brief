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
  const names = Object.keys(CUSTOMERS);
  const plaid = window.PLAID;
  let own = null;      // a comparison made from the visitor's own files
  let view = plaid.from[0];
  let customer = names[0];
  let chosen = new Set(CUSTOMERS[customer]);
  const off = new Set();

  const source = () => own || view;
  const key = (g) => [g.level, g.side, g.kind, g.field].join('|');
  const worst = (list = []) => ['must', 'use', 'watch'].find((l) => list.some((c) => c.level === l)) || '';
  const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

  function draw() {
    const src = source();
    const used = src.endpoints.filter((e) => chosen.has(e));
    const groups = ApiDiff.group(src.changes, used);
    const active = groups.filter((g) => !off.has(key(g)));
    $('headline').textContent = `${own ? 'This' : 'Plaid’s'} API description changed ${plural(src.total, 'time')}. ${own ? 'You have' : 'This customer has'} ${plural(active.length, 'change')} to check.`;
    $('map').innerHTML = src.endpoints.map((e) => `<i class="${worst(src.changes[e])}${chosen.has(e) ? ' on' : ''}" title="${esc(e)}"></i>`).join('');
    $('map').setAttribute('aria-label', `One square for each of the ${src.endpoints.length} endpoints. ${Object.keys(src.changes).length} have a change to check. ${used.length} are used by this customer.`);
    $('key').innerHTML = `<span>One square per endpoint</span><span><i class="on"></i>Used by this customer</span><span><i class="must"></i>Must act</span><span><i class="use"></i>Act if used</span><span><i class="watch"></i>New case</span><span><i></i>Nothing to check</span>`;

    $('intro').textContent = groups.length
      ? `Changes to a shared object appear once, however many endpoints return it. Mark a change if it does not apply to this customer.`
      : '';
    $('list').innerHTML = groups.length ? ['must', 'use', 'watch'].map((level) => {
      const mine = groups.filter((g) => g.level === level);
      return mine.length ? `<div class="level ${level}"><h3><b>${mine.length}</b> ${TITLES[level]}</h3>${mine.map((g) => {
        const k = key(g), text = ApiDiff.explain(g, '\u0001');
        const html = esc(text).replace('\u0001', `<code>${esc(g.field)}</code>`);
        const more = g.fields.length > 1 ? ` Also in ${plural(g.fields.length - 1, 'similar field')}.` : '';
        return `<div class="row${off.has(k) ? ' off' : ''}"><div>${html}<small>${g.side === 'request' ? 'Sent to' : g.side === 'response' ? 'Returned by' : 'Endpoint'} ${g.endpoints.map(esc).join(', ')}.${more}</small></div><button type="button" data-k="${esc(k)}" aria-pressed="${off.has(k)}">${off.has(k) ? 'Put back' : 'Does not apply'}</button></div>`;
      }).join('')}</div>` : '';
    }).join('') : `<p class="none">${used.length ? 'Nothing to check on these endpoints.' : 'Choose at least one endpoint below.'}</p>`;

    $('note').textContent = used.length ? Note.write({ api: own ? own.title : 'Plaid API', since: own ? null : view.date, until: plaid.to.date, checked: used.length, groups: active }) : '';
    $('usecount').textContent = `${used.length} of ${src.endpoints.length} chosen.`;
    ends();
  }

  function ends() {
    const q = $('find').value.trim().toLowerCase();
    const all = source().endpoints.filter((e) => e.toLowerCase().includes(q));
    all.sort((a, b) => chosen.has(b) - chosen.has(a) || a.localeCompare(b));
    $('ends').innerHTML = all.slice(0, 80).map((e) => `<label><input type="checkbox" value="${esc(e)}"${chosen.has(e) ? ' checked' : ''}><code>${esc(e)}</code></label>`).join('')
      + (all.length > 80 ? `<p>${all.length - 80} more. Search to narrow the list.</p>` : all.length ? '' : '<p>No endpoint matches.</p>');
  }

  function menus() {
    $('customer').innerHTML = (own ? ['Every endpoint', 'Custom'] : [...names, 'Custom']).map((n) => `<option${n === customer ? ' selected' : ''}>${n}</option>`).join('');
    $('sincebox').hidden = !!own;
    $('sincebox').style.display = own ? 'none' : '';
    $('since').innerHTML = plaid.from.map((f, i) => `<option value="${i}">${Note.day(f.date)}</option>`).join('');
  }

  $('customer').onchange = (e) => {
    customer = e.target.value;
    if (customer === 'Every endpoint') chosen = new Set(own.endpoints);
    else if (CUSTOMERS[customer]) chosen = new Set(CUSTOMERS[customer]);
    off.clear(); draw();
  };
  $('since').onchange = (e) => { view = plaid.from[+e.target.value]; off.clear(); draw(); };
  $('find').oninput = ends;
  $('ends').onchange = (e) => {
    chosen[e.target.checked ? 'add' : 'delete'](e.target.value);
    customer = 'Custom'; $('customer').value = 'Custom'; draw();
  };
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
      customer = 'Every endpoint'; chosen = new Set(own.endpoints); off.clear();
      menus(); draw(); scrollTo(0, 0);
      $('filestatus').textContent = 'Showing your files. Reload the page to go back to the Plaid example.';
    } catch (err) { $('filestatus').textContent = `That did not work. ${err.message}`; }
  }
  $('fileold').onchange = $('filenew').onchange = compareFiles;

  menus(); draw();
}
