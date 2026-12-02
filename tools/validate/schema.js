// @ts-check
/**
 * A small JSON Schema checker for the toolkit's own schemas (draft 2020-12, the keywords they
 * use): type, const, enum, required, properties, additionalProperties, propertyNames, items,
 * prefixItems, min/maxItems, uniqueItems, min/maxLength, pattern, minimum, maximum, not, oneOf,
 * anyOf, allOf, $ref to "#/$defs/...", and format "uri" (an https or http address).
 *
 * No dependency: the validator runs in CI, in the deploy repository and on a maintainer's
 * laptop with Node alone. A keyword it does not know is reported, never silently ignored, so a
 * schema that grows a new keyword fails loudly here instead of passing everything.
 */

const KNOWN = new Set([
  '$schema',
  '$id',
  '$comment',
  '$defs',
  '$ref',
  'title',
  'description',
  'default',
  'examples',
  'type',
  'const',
  'enum',
  'required',
  'properties',
  'additionalProperties',
  'propertyNames',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'not',
  'oneOf',
  'anyOf',
  'allOf',
  'format',
]);

/** @typedef {{ path: string, message: string }} SchemaError */

/** @param {unknown} v */
function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Checks `value` against `schema`. Returns every problem found, with its place in the value
 * ("/languages/default"); an empty list means the value is valid.
 * @param {any} schema
 * @param {unknown} value
 * @returns {SchemaError[]}
 */
export function validate(schema, value) {
  /** @type {SchemaError[]} */
  const errors = unknownKeywords(schema);
  if (errors.length) return errors;
  check(schema, value, '', schema, errors);
  return errors;
}

/**
 * Keywords this checker does not implement, wherever they appear in the schema.
 * @param {any} schema
 * @param {string} [path]
 * @returns {SchemaError[]}
 */
function unknownKeywords(schema, path = '#') {
  if (!schema || typeof schema !== 'object') return [];
  /** @type {SchemaError[]} */
  const out = [];
  for (const [key, v] of Object.entries(schema)) {
    if (!KNOWN.has(key)) out.push({ path, message: `schema keyword "${key}" is not supported` });
    else if (key === 'properties' || key === '$defs')
      for (const [name, s] of Object.entries(v))
        out.push(...unknownKeywords(s, `${path}/${key}/${name}`));
    else if (['prefixItems', 'oneOf', 'anyOf', 'allOf'].includes(key))
      v.forEach((/** @type {any} */ s, /** @type {number} */ i) =>
        out.push(...unknownKeywords(s, `${path}/${key}/${i}`)),
      );
    else if (['items', 'additionalProperties', 'propertyNames', 'not'].includes(key))
      out.push(...unknownKeywords(v, `${path}/${key}`));
  }
  return out;
}

/**
 * @param {any} schema
 * @param {unknown} value
 * @param {string} path
 * @param {any} root
 * @param {SchemaError[]} errors
 */
function check(schema, value, path, root, errors) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push({ path, message: 'is not allowed here' });
    return;
  }
  const at = path || '/';

  if (schema.$ref !== undefined) {
    const ref = String(schema.$ref);
    if (!ref.startsWith('#/$defs/') || !root.$defs?.[ref.slice(8)]) {
      errors.push({ path: at, message: `schema reference ${ref} not found` });
    } else check(root.$defs[ref.slice(8)], value, path, root, errors);
  }

  const t = typeOf(value);
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = types.some(
      (/** @type {string} */ x) => x === t || (x === 'number' && t === 'integer'),
    );
    if (!ok) {
      errors.push({ path: at, message: `should be ${types.join(' or ')}, not ${t}` });
      return;
    }
  }
  if ('const' in schema && !same(schema.const, value))
    errors.push({ path: at, message: `should be ${JSON.stringify(schema.const)}` });
  if (schema.enum && !schema.enum.some((/** @type {unknown} */ x) => same(x, value)))
    errors.push({
      path: at,
      message: `should be one of ${schema.enum.map((/** @type {unknown} */ x) => JSON.stringify(x)).join(', ')}`,
    });

  if (t === 'string') {
    const s = /** @type {string} */ (value);
    const length = Array.from(s).length;
    if (schema.minLength !== undefined && length < schema.minLength)
      errors.push({ path: at, message: `should have at least ${schema.minLength} characters` });
    if (schema.maxLength !== undefined && length > schema.maxLength)
      errors.push({ path: at, message: `should have at most ${schema.maxLength} characters` });
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(s))
      errors.push({ path: at, message: `"${s}" does not have the expected form` });
    if (schema.format === 'uri' && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s))
      errors.push({ path: at, message: `"${s}" is not a web address (https://…)` });
  }

  if (t === 'integer' || t === 'number') {
    const n = /** @type {number} */ (value);
    if (schema.minimum !== undefined && n < schema.minimum)
      errors.push({ path: at, message: `should be at least ${schema.minimum}` });
    if (schema.maximum !== undefined && n > schema.maximum)
      errors.push({ path: at, message: `should be at most ${schema.maximum}` });
  }

  if (t === 'array') {
    const a = /** @type {unknown[]} */ (value);
    if (schema.minItems !== undefined && a.length < schema.minItems)
      errors.push({ path: at, message: `should have at least ${schema.minItems} entries` });
    if (schema.maxItems !== undefined && a.length > schema.maxItems)
      errors.push({ path: at, message: `should have at most ${schema.maxItems} entries` });
    if (schema.uniqueItems && new Set(a.map((x) => JSON.stringify(x))).size !== a.length)
      errors.push({ path: at, message: 'has the same entry twice' });
    const prefix = Array.isArray(schema.prefixItems) ? schema.prefixItems : [];
    a.forEach((x, i) => {
      if (i < prefix.length) check(prefix[i], x, `${path}/${i}`, root, errors);
      else if (schema.items !== undefined) check(schema.items, x, `${path}/${i}`, root, errors);
    });
  }

  if (t === 'object') {
    const o = /** @type {Record<string, unknown>} */ (value);
    for (const k of schema.required ?? [])
      if (!Object.hasOwn(o, k)) errors.push({ path: at, message: `"${k}" is missing` });
    const props = schema.properties ?? {};
    for (const [k, x] of Object.entries(o)) {
      if (schema.propertyNames !== undefined) {
        /** @type {SchemaError[]} */
        const nameErrors = [];
        check(schema.propertyNames, k, `${path}/${k}`, root, nameErrors);
        if (nameErrors.length)
          errors.push({ path: `${path}/${k}`, message: `"${k}" is not an allowed name` });
      }
      if (Object.hasOwn(props, k)) check(props[k], x, `${path}/${k}`, root, errors);
      else if (schema.additionalProperties === false)
        errors.push({ path: `${path}/${k}`, message: `"${k}" is not a known field` });
      else if (typeof schema.additionalProperties === 'object')
        check(schema.additionalProperties, x, `${path}/${k}`, root, errors);
    }
  }

  if (schema.not !== undefined && sub(schema.not, value, root).length === 0)
    errors.push({ path: at, message: `${JSON.stringify(value)} is reserved or not allowed` });
  for (const s of schema.allOf ?? []) check(s, value, path, root, errors);
  if (schema.anyOf) {
    const passes = schema.anyOf.some((/** @type {any} */ s) => sub(s, value, root).length === 0);
    if (!passes) errors.push({ path: at, message: 'does not match any of the allowed forms' });
  }
  if (schema.oneOf) {
    const passes = schema.oneOf.filter((/** @type {any} */ s) => sub(s, value, root).length === 0);
    if (passes.length !== 1)
      errors.push({
        path: at,
        message: passes.length
          ? 'matches more than one allowed form'
          : 'does not match any of the allowed forms',
      });
  }
}

/** @param {any} schema @param {unknown} value @param {any} root */
function sub(schema, value, root) {
  /** @type {SchemaError[]} */
  const errors = [];
  check(schema, value, '', root, errors);
  return errors;
}
