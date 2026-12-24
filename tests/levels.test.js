import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, checkCircuit, checkProgram, check, library } from '../src/levels/levels.js';

test('there is a level for every stage, in order', () => {
  assert.ok(LEVELS.length >= 28);
  assert.equal(new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
  assert.deepEqual([...new Set(LEVELS.map((l) => l.chapter))], ['Gates', 'Arithmetic', 'Memory', 'Processor', 'Software']);
});

test('every shipped solution passes its own check', () => {
  for (const level of LEVELS) {
    const result = check(level, level.solution);
    assert.ok(result.pass, `${level.id}: ${result.message}`);
  }
});

test('the empty circuit or starter program fails every level', () => {
  for (const level of LEVELS) {
    const attempt = level.source || level.kind === 'program' ? level.starter : level.start || { parts: [], wires: [] };
    assert.equal(check(level, attempt).pass, false, level.id);
  }
});

test('a level only accepts the parts it offers', () => {
  const xor = LEVELS.find((l) => l.id === 'xor');
  const cheat = { parts: [{ id: 'p', chip: 'XOR' }], wires: [['a', 'p.a'], ['b', 'p.b'], ['p.out', 'out']] };
  const result = checkCircuit(xor, cheat);
  assert.equal(result.pass, false);
  assert.match(result.message, /not available/);
});

test('wrong circuits are told which input failed', () => {
  const and = LEVELS.find((l) => l.id === 'and');
  const nandOnly = { parts: [{ id: 'n', chip: 'NAND' }], wires: [['a', 'n.a'], ['b', 'n.b'], ['n.out', 'out']] };
  const result = checkCircuit(and, nandOnly);
  assert.equal(result.pass, false);
  assert.match(result.message, /a=0 b=0/);
  assert.match(result.message, /out should be 0, got 1/);
});

test('a ring of gates is reported, not looped on for ever', () => {
  const not = LEVELS.find((l) => l.id === 'not');
  const ring = { parts: [{ id: 'n', chip: 'NAND' }], wires: [['a', 'n.a'], ['n.out', 'n.b'], ['n.out', 'out']] };
  assert.match(checkCircuit(not, ring).message, /never settles/);
});

test('a program that never stops is reported', () => {
  const level = LEVELS.find((l) => l.kind === 'program');
  assert.match(checkProgram(level, 'loop: JMP loop').message, /did not reach HLT/);
  assert.match(checkProgram(level, 'LDI r9, 1').message, /line 1/);
});

test('every allowed part exists in the library', () => {
  for (const level of LEVELS) for (const name of level.parts || []) assert.ok(library.has(name), `${level.id}: ${name}`);
});
