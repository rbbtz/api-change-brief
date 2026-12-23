// Compares two versions of an OpenAPI 3 description. No page or network code.
(function (root) {
  const METHODS = ['get', 'put', 'post', 'delete', 'patch'];

  function resolve(spec, node) {
    let hops = 0;
    while (node && node.$ref && hops++ < 20) {
      node = node.$ref.replace(/^#\//, '').split('/')
        .reduce((at, key) => at && at[key.replace(/~1/g, '/').replace(/~0/g, '~')], spec);
    }
    return node || {};
  }

  // Folds allOf into one shape, so moving a field into a shared schema is not read as a removal.
  function shape(spec, node, depth = 0) {
    node = resolve(spec, node);
    if (!node.allOf || depth > 10) return node;
    const { allOf, ...own } = node;
    const out = { properties: {}, required: [] };
    for (const part of [...allOf.map((p) => shape(spec, p, depth + 1)), own]) {
      const { properties, required, ...rest } = part;
      Object.assign(out, rest);
      Object.assign(out.properties, properties);
      out.required.push(...(required || []));
    }
    if (!Object.keys(out.properties).length) delete out.properties;
    return out;
  }

  const typeOf = (s) => s.type || (s.properties ? 'object' : s.items ? 'array' : s.enum ? 'string' : 'any');
  const body = (spec, holder) => {
    const content = resolve(spec, holder).content || {};
    const json = content['application/json'];
    return json && json.schema;
  };

  function compareSchemas(oldSpec, newSpec, oldNode, newNode, side) {
    const found = [];
    const add = (kind, field, extra) => found.push({ side, kind, field: field || '(whole body)', ...extra });
    const maybe = (optional) => (optional ? { optional: true } : {});

    // optional is true when a correct request could leave this field, or an object around it, out.
    function walk(a, b, path, seen, optional) {
      const refs = `${(a && a.$ref) || ''}>${(b && b.$ref) || ''}`;
      if (refs !== '>' && seen.includes(refs)) return; // a schema that contains itself
      seen = refs === '>' ? seen : [...seen, refs];
      if (path.split('.').length > 14) return;
      a = shape(oldSpec, a); b = shape(newSpec, b);
      const ta = typeOf(a), tb = typeOf(b);
      if (ta !== tb && ta !== 'any' && tb !== 'any') return add('type', path, { from: ta, to: tb, ...maybe(optional) });

      if (!a.nullable && b.nullable) add('nullable-on', path);
      if (a.nullable && !b.nullable) add('nullable-off', path);

      if (a.enum && b.enum) {
        const gone = a.enum.filter((v) => v !== null && !b.enum.includes(v));
        const more = b.enum.filter((v) => v !== null && !a.enum.includes(v));
        if (gone.length) add('enum-removed', path, { values: gone });
        if (more.length) add('enum-added', path, { values: more });
      }

      if (a.items && b.items) walk(a.items, b.items, `${path}[]`, seen, optional);

      const pa = a.properties || {}, pb = b.properties || {};
      const ra = new Set(a.required), rb = new Set(b.required);
      const at = (key) => (path ? `${path}.${key}` : key);
      for (const key of Object.keys(pa)) {
        if (!(key in pb)) { add('removed', at(key), maybe(optional || !ra.has(key))); continue; }
        if (ra.has(key) && !rb.has(key)) add('required-off', at(key));
        if (!ra.has(key) && rb.has(key)) add('required-on', at(key), maybe(optional));
        walk(pa[key], pb[key], at(key), seen, optional || !ra.has(key));
      }
      for (const key of Object.keys(pb)) {
        if (!(key in pa)) add(rb.has(key) ? 'added-required' : 'added', at(key), rb.has(key) ? maybe(optional) : {});
      }
    }
    walk(oldNode, newNode, '', [], false);
    return found;
  }

  // must:  every customer on this endpoint has to act.
  // use:   only customers who send or read this field have to act.
  // watch: nothing was taken away, but strict code can fail on the new case.
  // safe:  nothing to do.
  function levelOf(c) {
    if (c.kind === 'endpoint-removed') return 'must';
    if (c.kind === 'deprecated') return 'watch';
    if (c.side === 'request') {
      if (['added-required', 'required-on', 'type', 'removed'].includes(c.kind)) return c.optional ? 'use' : 'must';
      if (['enum-removed', 'nullable-off'].includes(c.kind)) return 'use';
    }
    if (c.side === 'response') {
      if (['removed', 'type'].includes(c.kind)) return 'use';
      if (['enum-added', 'nullable-on', 'required-off'].includes(c.kind)) return 'watch';
    }
    return 'safe';
  }

  function endpoints(spec) {
    const out = {};
    for (const [path, item] of Object.entries(spec.paths || {})) {
      for (const m of METHODS) if (item[m]) out[METHODS.filter((x) => item[x]).length > 1 ? `${m.toUpperCase()} ${path}` : path] = item[m];
    }
    return out;
  }

  function parameters(spec, op) {
    return Object.fromEntries((op.parameters || []).map((p) => resolve(spec, p)).map((p) => [`${p.name} (${p.in})`, p]));
  }

  function compare(oldSpec, newSpec) {
    const before = endpoints(oldSpec), after = endpoints(newSpec), result = {};
    for (const name of Object.keys(before)) {
      if (!after[name]) { result[name] = [{ side: 'endpoint', kind: 'endpoint-removed', field: name }]; continue; }
      const a = before[name], b = after[name], list = [];
      const pa = parameters(oldSpec, a), pb = parameters(newSpec, b);
      for (const k of Object.keys(pa)) if (!pb[k]) list.push({ side: 'request', kind: 'removed', field: k });
      for (const k of Object.keys(pb)) {
        if (!pa[k]) list.push({ side: 'request', kind: pb[k].required ? 'added-required' : 'added', field: k });
        else if (!pa[k].required && pb[k].required) list.push({ side: 'request', kind: 'required-on', field: k });
      }
      const qa = body(oldSpec, a.requestBody), qb = body(newSpec, b.requestBody);
      if (qa && qb) list.push(...compareSchemas(oldSpec, newSpec, qa, qb, 'request'));
      const ok = (op) => Object.entries(op.responses || {}).find(([code]) => /^2/.test(code));
      const sa = ok(a) && body(oldSpec, ok(a)[1]), sb = ok(b) && body(newSpec, ok(b)[1]);
      if (sa && sb) list.push(...compareSchemas(oldSpec, newSpec, sa, sb, 'response'));
      if (!a.deprecated && b.deprecated) list.push({ side: 'endpoint', kind: 'deprecated', field: name });
      if (list.length) result[name] = list;
    }
    for (const name of Object.keys(after)) if (!before[name]) result[name] = [{ side: 'endpoint', kind: 'endpoint-added', field: name }];
    for (const list of Object.values(result)) for (const c of list) c.level = levelOf(c);
    return result;
  }

  const quote = (values = []) => {
    const shown = values.slice(0, 4).map((v) => `"${v}"`).join(', ');
    return values.length > 4 ? `${shown} and ${values.length - 4} more` : shown;
  };

  function explain(c, name) {
    const f = name || c.field;
    const words = {
      endpoint: {
        'endpoint-removed': 'This endpoint is no longer in the API description.',
        'endpoint-added': 'New endpoint.',
        deprecated: 'This endpoint is now marked as deprecated.',
      },
      request: {
        removed: `${f} is no longer listed as something you can send.`,
        type: `${f} must be sent as ${c.to}. It was ${c.from}.`,
        'enum-removed': `${f} no longer lists ${quote(c.values)}.`,
        'added-required': `${f} is new and required.`,
        'required-on': `${f} was optional and is now required.`,
        'nullable-off': `${f} can no longer be null.`,
      },
      response: {
        removed: `${f} is no longer in the response.`,
        type: `${f} comes back as ${c.to}. It was ${c.from}.`,
        'enum-added': `${f} can return ${c.values && c.values.length === 1 ? 'a new value' : 'new values'}: ${quote(c.values)}.`,
        'nullable-on': `${f} can now be null.`,
        'required-off': `${f} may now be missing.`,
      },
    };
    return words[c.side][c.kind] || `${f} changed.`;
  }

  // One change to a shared object shows up on every endpoint that returns it. This lists it once.
  function group(result, chosen, includeSafe) {
    const groups = new Map();
    for (const name of chosen) {
      for (const c of result[name] || []) {
        if (c.level === 'safe' && !includeSafe) continue;
        const tail = c.field.split('.').slice(-2).join('.');
        const key = [c.level, c.side, c.kind, c.values ? c.values.join() : c.side === 'endpoint' ? name : tail, c.to].join('|');
        if (!groups.has(key)) groups.set(key, { ...c, fields: [], endpoints: [] });
        const g = groups.get(key);
        if (!g.fields.includes(c.field)) g.fields.push(c.field);
        if (!g.endpoints.includes(name)) g.endpoints.push(name);
      }
    }
    const order = { must: 0, use: 1, watch: 2, safe: 3 };
    return [...groups.values()].sort((a, b) => order[a.level] - order[b.level] || b.endpoints.length - a.endpoints.length);
  }

  root.ApiDiff = { compare, explain, group, endpoints };
  if (typeof module !== 'undefined') module.exports = root.ApiDiff;
})(typeof window !== 'undefined' ? window : globalThis);
