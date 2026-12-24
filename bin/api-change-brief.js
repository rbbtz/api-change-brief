#!/usr/bin/env node
// Usage: node bin/api-change-brief.js old.yml new.yml [usage.csv] [--notes folder] [--fail-on must]
// With --fail-on must, a release stops when a customer would be broken by it.
const fs = require('node:fs'), path = require('node:path'), D = require('../src/diff.js'), N = require('../src/note.js'), U = require('../src/usage.js'), yaml = require('../vendor/js-yaml.min.js');
const all = process.argv.slice(2), opt = {}, files = []; for (let i = 0; i < all.length; i++) all[i].startsWith('--') ? (opt[all[i].slice(2)] = all[++i]) : files.push(all[i]);
if (files.length < 2) { console.error('Usage: api-change-brief old.yml new.yml [usage.csv] [--notes folder] [--fail-on must|use|watch]'); process.exit(2); }
const load = (f) => { const t = fs.readFileSync(f, 'utf8'), s = /^\s*\{/.test(t) ? JSON.parse(t) : yaml.load(t, { schema: yaml.JSON_SCHEMA }); if (!s || !s.paths || !/^3/.test(s.openapi)) { console.error(`${f} is not an OpenAPI 3 file.`); process.exit(2); } return s; };
const old = load(files[0]), now = load(files[1]), changes = D.compare(old, now), ends = Object.keys(D.endpoints(old)), api = (now.info || {}).title || 'API';
const customers = files[2] ? U.read(fs.readFileSync(files[2], 'utf8'), ends).customers : [{ name: 'Anyone', calls: Object.fromEntries(ends.map((e) => [e, 1])) }], list = U.rank(customers, changes, D.group);
for (const c of list) console.log(`${c.name}: ${c.must} must fix, ${c.use} to check, ${c.watch} new cases, on ${c.used.length} endpoints`);
if (opt.notes) { fs.mkdirSync(opt.notes, { recursive: true }); for (const c of list) fs.writeFileSync(path.join(opt.notes, `${c.name.replace(/[^\w -]+/g, '_')}.txt`), `${N.write({ api, checked: c.used.length, groups: c.groups })}\n`); console.log(`Wrote ${list.length} notes to ${opt.notes}`); }
const order = ['must', 'use', 'watch'], stop = order.slice(0, order.indexOf(opt['fail-on']) + 1);
process.exit(stop.length && list.some((c) => stop.some((l) => c[l])) ? 1 : 0);
