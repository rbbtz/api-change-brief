// Downloads versions of Plaid's public API description and saves what changed between them.
// Usage: node scripts/get_plaid.js
const fs = require('fs');
const path = require('path');
const yaml = require('../vendor/js-yaml.min.js');
const ApiDiff = require('../src/diff.js');

// Commits in https://github.com/plaid/plaid-openapi
const NEWEST = ['549cec4', '2026-12-18'];
const EARLIER = [['7a4402b', '2025-12-11'], ['92814f5', '2026-03-04'], ['5c2920e', '2026-06-10'], ['7d1446f', '2026-09-01'], ['a40a661', '2026-11-17']];
const cache = path.join(__dirname, '..', '.cache');

async function load(commit) {
  const file = path.join(cache, `${commit}.yml`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(cache, { recursive: true });
    const res = await fetch(`https://raw.githubusercontent.com/plaid/plaid-openapi/${commit}/2020-09-14.yml`);
    if (!res.ok) throw new Error(`${commit}: ${res.status}`);
    fs.writeFileSync(file, await res.text());
  }
  return yaml.load(fs.readFileSync(file, 'utf8'), { schema: yaml.JSON_SCHEMA });
}

(async () => {
  const newest = await load(NEWEST[0]);
  const out = { source: 'https://github.com/plaid/plaid-openapi', to: { commit: NEWEST[0], date: NEWEST[1], version: newest.info.version }, from: [] };
  for (const [commit, date] of EARLIER) {
    const old = await load(commit);
    const result = ApiDiff.compare(old, newest);
    const changes = {}; let added = 0;
    const total = ApiDiff.group(result, Object.keys(result), true).length;
    for (const [name, list] of Object.entries(result)) {
      if (list[0].kind === 'endpoint-added') { added++; continue; }
      const keep = list.filter((c) => c.level !== 'safe');
      if (keep.length) changes[name] = keep;
    }
    out.from.push({ commit, date, version: old.info.version, endpoints: Object.keys(ApiDiff.endpoints(old)), total, added, changes });
  }
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'plaid.js'), `window.PLAID = ${JSON.stringify(out)};\n`);
  for (const f of out.from) console.log(f.date, f.version, f.endpoints.length, 'endpoints', f.total, 'distinct changes', Object.keys(f.changes).length, 'to look at');
})();
