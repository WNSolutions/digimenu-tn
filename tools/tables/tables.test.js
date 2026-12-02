// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { updateTables, expandLabels, newCode, CODE } from './tables.js';

test('codes are 6 Crockford base32 characters, never I, L, O or U', () => {
  for (let i = 0; i < 200; i += 1) assert.match(newCode(), CODE);
  assert.equal(
    newCode(() => new Uint8Array([0, 1, 31, 32, 63, 255])),
    '01Z0ZZ',
  );
  assert.doesNotMatch('ILOU00', CODE);
  const demo = readFileSync(new URL('../../cafes/demo/tables.csv', import.meta.url), 'utf8');
  for (const line of demo.trim().split('\n').slice(1)) assert.match(line.split(';')[1], CODE);
});

test('ranges keep their prefix', () => {
  assert.deepEqual(expandLabels('1-3, T1-T2, Bar'), ['1', '2', '3', 'T1', 'T2', 'Bar']);
  assert.throws(() => expandLabels('5-1'), /range/);
});

test('adding tables gives each a new code; existing codes never change', () => {
  let n = 0;
  const codes = ['AAAAAA', 'AAAAAA', 'BBBBBB', 'CCCCCC'];
  const code = () => codes[n++];
  const r = updateTables('label;code\n1;7QF3K2\n2;\n', { add: ['3'], fill: true }, code);
  assert.equal(r.text, 'label;code\n1;7QF3K2\n2;AAAAAA\n3;BBBBBB\n');
  assert.deepEqual(r.filled, ['2']);
  assert.deepEqual(r.added, ['3']);
  assert.throws(() => updateTables(r.text, { add: ['3'] }), /already in the list/);
  assert.throws(() => updateTables(r.text, { add: ['table 4'] }), /not a table label/);
  assert.throws(() => updateTables('name;code\n', { fill: true }), /label;code/);
  assert.equal(updateTables('', { add: ['T1'] }, () => 'ZZZZZZ').text, 'label;code\nT1;ZZZZZZ\n');
});
