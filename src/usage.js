// Works out which endpoints each customer really calls, from the logs a company already has. No page code.
(function (root) {
  const split = (l, sep) => { const out = ['']; let q = false; for (const c of l) { if (c === '"') q = !q; else if (c === sep && !q) out.push(''); else out[out.length - 1] += c; } return out.map((c) => c.trim()); };
  const pathOf = (s) => { const m = /(?:https?:\/\/[^/\s"]+)?(\/[^\s"?#]*)/.exec(String(s)); return m ? m[1].replace(/\/+$/, '') || '/' : ''; };

  // Every request in the log, as { customer, path, count }. Reads CSV, JSON lines and browser HAR files.
  function rows(text) {
    const s = text.trim(), out = [];
    const pick = (o, ...names) => { for (const n of names) for (const k of Object.keys(o)) if (k.toLowerCase().replace(/[^a-z]/g, '') === n && o[k] !== null && o[k] !== '') return o[k]; };
    const add = (o) => { const p = pathOf(pick(o, 'endpoint', 'path', 'url', 'route', 'uri', 'requestpath', 'requesturl')); if (p) out.push({ customer: String(pick(o, 'customer', 'customername', 'client', 'clientid', 'account', 'accountid', 'tenant', 'org', 'apikey', 'company') ?? 'This customer'), path: p, count: +pick(o, 'count', 'calls', 'requests', 'hits') || 1 }); };
    if (s[0] === '{' && /"log"\s*:/.test(s.slice(0, 200))) { for (const e of JSON.parse(s).log.entries) out.push({ customer: 'This customer', path: pathOf(e.request.url), count: 1 }); return out; }
    if (s[0] === '[') { JSON.parse(s).forEach(add); return out; }
    if (s[0] === '{') { s.split(/\r?\n/).forEach((l) => { if (l.trim()) add(JSON.parse(l)); }); return out; }
    const lines = s.split(/\r?\n/), sep = lines[0].includes('\t') ? '\t' : ',', head = split(lines[0], sep);
    lines.slice(1).forEach((l) => { if (l.trim()) { const c = split(l, sep); add(Object.fromEntries(head.map((h, i) => [h, c[i] ?? '']))); } }); return out;
  }

  // "/v2/users/8841/orders" in a log is "/users/{id}/orders" in the description.
  function matcher(endpoints) {
    const exact = new Set(endpoints), shapes = endpoints.filter((e) => e.includes('{')).map((e) => [e, new RegExp(`^${e.replace(/\s.*$/, '').replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}$`)]).sort((a, b) => (a[0].match(/\{/g).length - b[0].match(/\{/g).length));
    const seen = new Map();
    return (path) => {
      if (seen.has(path)) return seen.get(path);
      let hit = null; const parts = path.split('/').filter(Boolean);
      for (let drop = 0; drop <= Math.min(2, parts.length - 1) && !hit; drop++) { const p = `/${parts.slice(drop).join('/')}`; hit = exact.has(p) ? p : (shapes.find(([, re]) => re.test(p)) || [null])[0]; }
      seen.set(path, hit); return hit;
    };
  }

  function read(text, endpoints) {
    const list = rows(text); if (!list.length) throw new Error('No requests found. The log needs a column for the customer and one for the path.');
    const find = matcher(endpoints), customers = new Map(), unknown = new Map();
    for (const r of list) { const e = find(r.path); if (!e) { unknown.set(r.path, (unknown.get(r.path) || 0) + r.count); continue; } if (!customers.has(r.customer)) customers.set(r.customer, new Map()); const m = customers.get(r.customer); m.set(e, (m.get(e) || 0) + r.count); }
    if (!customers.size) throw new Error('None of the paths in that log appear in this API description.');
    return { customers: [...customers].map(([name, m]) => ({ name, calls: Object.fromEntries(m) })), unknown: [...unknown].sort((a, b) => b[1] - a[1]).map(([p]) => p) };
  }

  // Who to call first: the most forced changes, then the most traffic running through them.
  function rank(customers, changes, group) {
    return customers.map((c) => {
      const used = Object.keys(c.calls), groups = group(changes, used), n = { must: 0, use: 0, watch: 0 }; for (const g of groups) if (g.level in n) n[g.level]++;
      const hot = new Set(groups.filter((g) => g.level === 'must').flatMap((g) => g.endpoints)), total = Object.values(c.calls).reduce((a, b) => a + b, 0), risk = [...hot].reduce((a, e) => a + c.calls[e], 0);
      return { ...c, ...n, used, groups, total, risk };
    }).sort((a, b) => b.must - a.must || b.risk - a.risk || b.use - a.use || b.watch - a.watch || b.total - a.total);
  }

  root.Usage = { rows, read, rank, matcher, pathOf };
  if (typeof module !== 'undefined') module.exports = root.Usage;
})(typeof window !== 'undefined' ? window : globalThis);
