const test = require('node:test');
const assert = require('node:assert/strict');
const { compare, explain, group } = require('../src/diff.js');

const S = { string: { type: 'string' }, number: { type: 'number' } };
const spec = (request, response, extra = {}) => ({
  openapi: '3.0.0', components: extra.components || {},
  paths: { '/pay': { post: {
    requestBody: { content: { 'application/json': { schema: request } } },
    responses: { 200: { content: { 'application/json': { schema: response } } } },
  } }, ...extra.paths },
});
const obj = (properties, required = []) => ({ type: 'object', properties, required });
const one = (a, b) => (compare(a, b)['/pay'] || []).map((c) => `${c.level} ${c.side} ${c.kind} ${c.field}`);

test('identical versions have no changes', () => assert.deepEqual(compare(spec(obj({ a: S.string }), obj({})), spec(obj({ a: S.string }), obj({}))), {}));
test('a new required field means every customer must act', () => assert.deepEqual(one(spec(obj({}), obj({})), spec(obj({ key: S.string }, ['key']), obj({}))), ['must request added-required key']));
test('a new required field inside an optional object matters only if it is used', () => {
  assert.deepEqual(one(spec(obj({ opt: obj({}) }), obj({})), spec(obj({ opt: obj({ key: S.string }, ['key']) }), obj({}))), ['use request added-required opt.key']);
});
test('a new optional field is safe', () => assert.deepEqual(one(spec(obj({}), obj({})), spec(obj({ note: S.string }), obj({}))), ['safe request added note']));
test('a removed response field matters if it is read', () => assert.deepEqual(one(spec(obj({}), obj({ id: S.string })), spec(obj({}), obj({}))), ['use response removed id']));
test('direction matters for lists of allowed values', () => {
  const e = (...v) => obj({ s: { type: 'string', enum: v } });
  assert.deepEqual(one(spec(e('a', 'b'), e('a', 'b')), spec(e('a'), e('a'))), ['use request enum-removed s', 'safe response enum-removed s']);
  assert.deepEqual(one(spec(e('a'), e('a')), spec(e('a', 'b'), e('a', 'b'))), ['safe request enum-added s', 'watch response enum-added s']);
});
test('a type change inside a list is found', () => assert.deepEqual(one(spec(obj({}), obj({ l: { type: 'array', items: obj({ n: S.string }) } })), spec(obj({}), obj({ l: { type: 'array', items: obj({ n: S.number }) } }))), ['use response type l[].n']));
test('moving a field into a shared schema is not a change', () => {
  const extra = { components: { schemas: { Base: obj({ id: S.string }, ['id']) } } };
  assert.deepEqual(one(spec(obj({}), obj({ id: S.string }, ['id'])), spec(obj({}), { allOf: [{ $ref: '#/components/schemas/Base' }] }, extra)), []);
});
test('a schema that contains itself does not loop', () => {
  const extra = (p) => ({ components: { schemas: { Node: obj({ child: { $ref: '#/components/schemas/Node' }, ...p }) } } });
  assert.deepEqual(one(spec(obj({}), { $ref: '#/components/schemas/Node' }, extra({ x: S.string })), spec(obj({}), { $ref: '#/components/schemas/Node' }, extra({}))), ['use response removed x']);
});
test('a removed endpoint means every customer must act', () => {
  const r = compare(spec(obj({}), obj({}), { paths: { '/old': { post: {} } } }), spec(obj({}), obj({})));
  assert.equal(r['/old'][0].level, 'must'); assert.match(explain(r['/old'][0]), /no longer/);
});
test('one shared change is listed once for all its endpoints', () => {
  const c = { level: 'watch', side: 'response', kind: 'nullable-on' };
  const g = group({ '/a': [{ ...c, field: 'item.name' }], '/b': [{ ...c, field: 'list[].item.name' }] }, ['/a', '/b']);
  assert.equal(g.length, 1); assert.deepEqual(g[0].endpoints, ['/a', '/b']);
});
