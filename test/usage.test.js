const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const U = require('../src/usage.js'), D = require('../src/diff.js');
const ends = ['/users/{id}', '/users/{id}/orders', '/users/me', '/items'];

test('matches real paths to the described ones', () => { const f = U.matcher(ends); assert.deepEqual(['/users/8841', '/v2/users/8841/orders', '/users/me', '/api/v1/items', '/nope'].map(f), ['/users/{id}', '/users/{id}/orders', '/users/me', '/items', null]); });
test('reads CSV, JSON lines and HAR', () => {
  assert.deepEqual(U.rows('Customer,Method,Path,Calls\n"Acme, Inc",GET,https://api.x.com/items?page=2,40'), [{ customer: 'Acme, Inc', path: '/items', count: 40 }]);
  assert.deepEqual(U.rows('{"client_id":"a","url":"/items"}\n{"client_id":"b","url":"/items/"}').map((r) => r.customer), ['a', 'b']);
  assert.equal(U.rows(JSON.stringify({ log: { entries: [{ request: { url: 'https://x.co/items?a=1' } }] } }))[0].path, '/items');
});
test('puts the customer who breaks first at the top', () => {
  const r = U.read('customer,path,count\nQuiet,/items,900\nLoud,/users/4,10\nLoud,/other,5', ends), changes = { '/users/{id}': [{ level: 'must', side: 'response', kind: 'removed', field: 'name' }], '/items': [{ level: 'watch', side: 'response', kind: 'nullable-on', field: 'price' }] };
  const l = U.rank(r.customers, changes, D.group); assert.deepEqual(l.map((c) => [c.name, c.must, c.watch]), [['Loud', 1, 0], ['Quiet', 0, 1]]); assert.equal(l[0].risk, 10); assert.deepEqual(r.unknown, ['/other']);
});
test('explains a log it cannot use', () => { assert.throws(() => U.read('a,b\n1,2', ends), /No requests/); assert.throws(() => U.read('customer,path\nA,/zzz', ends), /None of the paths/); });
test('the command writes notes and can stop a release', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-')), spec = (props) => JSON.stringify({ openapi: '3.0.0', info: { title: 'Shop' }, paths: { '/items': { get: { responses: { 200: { description: '', content: { 'application/json': { schema: { type: 'object', properties: props } } } } } } } } });
  fs.writeFileSync(`${dir}/a.json`, spec({ id: { type: 'string' }, price: { type: 'number' } })); fs.writeFileSync(`${dir}/b.json`, spec({ id: { type: 'string' } })); fs.writeFileSync(`${dir}/u.csv`, 'customer,path\nAcme,/items');
  const go = (...a) => spawnSync(process.execPath, [path.join(__dirname, '../bin/api-change-brief.js'), `${dir}/a.json`, `${dir}/b.json`, `${dir}/u.csv`, ...a], { encoding: 'utf8' }), r = go('--notes', `${dir}/n`, '--fail-on', 'use');
  assert.match(r.stdout, /Acme: \d must fix/); assert.equal(r.status, 1, r.stdout + r.stderr); assert.equal(go().status, 0); assert.match(fs.readFileSync(`${dir}/n/Acme.txt`, 'utf8'), /price/);
});
