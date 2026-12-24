import test from 'node:test';
import assert from 'node:assert/strict';
import { define, createLibrary } from '../src/sim/chip.js';
import { flatten } from '../src/sim/flatten.js';
import { Compiled } from '../src/sim/compiled.js';
import { EventSim } from '../src/sim/event.js';

const lib = createLibrary();
define(lib, 'NOT', { a: 1 }, { out: 1 }, (c) => c.out('out', c.gate('NAND', { a: c.in('a'), b: c.in('a') })));
define(lib, 'AND', { a: 1, b: 1 }, { out: 1 }, (c) => c.out('out', c.gate('NOT', { a: c.gate('NAND', { a: c.in('a'), b: c.in('b') }) })));
define(lib, 'NOT4', { a: 4 }, { out: 4 }, (c) => c.out('out', [0, 1, 2, 3].map((i) => c.gate('NOT', { a: c.bit(c.in('a'), i) }))));
define(lib, 'SR', { s: 1, r: 1 }, { q: 1, nq: 1 }, (c) => {
  const q = c.part('NAND', { a: c.in('s') });
  const nq = c.part('NAND', { a: c.in('r'), b: q.out });
  c.connect(nq.out, q.pin('b'));
  c.out('q', q.out);
  c.out('nq', nq.out);
});
define(lib, 'TOGGLE', { clk: 1 }, { q: 1 }, (c) => {
  const ff = c.part('DFF', { clk: c.in('clk') });
  c.connect(c.gate('NOT', { a: ff.q }), ff.pin('d'));
  c.out('q', ff.q);
});
define(lib, 'RING', { en: 1 }, { out: 1 }, (c) => {
  const g = c.part('NAND', { a: c.in('en') });
  c.connect(g.out, g.pin('b'));
  c.out('out', g.out);
});

test('flatten reduces every chip to NAND gates', () => {
  const net = flatten(lib, 'AND');
  assert.equal(net.gateCount, 2);
  assert.equal(net.dffCount, 0);
});

test('compiled engine: AND truth table', () => {
  const sim = new Compiled(flatten(lib, 'AND'));
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    sim.set('a', a); sim.set('b', b); sim.eval();
    assert.equal(sim.get('out'), a & b, `${a} AND ${b}`);
  }
});

test('buses: bit order is least significant first', () => {
  for (const Engine of [Compiled, EventSim]) {
    const sim = new Engine(flatten(lib, 'NOT4'));
    sim.set('a', 0b0001); sim.eval();
    assert.equal(sim.get('out'), 0b1110, Engine.name);
  }
});

test('event engine: a cross-coupled NAND latch remembers', () => {
  const sim = new EventSim(flatten(lib, 'SR'));
  const apply = (s, r) => { sim.set('s', s); sim.set('r', r); sim.eval(); return [sim.get('q'), sim.get('nq')]; };
  assert.deepEqual(apply(0, 1), [1, 0]);
  assert.deepEqual(apply(1, 1), [1, 0]);
  assert.deepEqual(apply(1, 0), [0, 1]);
  assert.deepEqual(apply(1, 1), [0, 1]);
});

test('compiled engine refuses a combinational loop', () => {
  assert.throws(() => new Compiled(flatten(lib, 'SR')), /loop/i);
});

test('event engine reports oscillation instead of hanging', () => {
  const sim = new EventSim(flatten(lib, 'RING'));
  sim.set('en', 1);
  assert.equal(sim.eval().stable, false);
  sim.set('en', 0);
  assert.equal(sim.eval().stable, true);
});

test('flip-flop toggles once per clock in both engines', () => {
  for (const Engine of [Compiled, EventSim]) {
    const sim = new Engine(flatten(lib, 'TOGGLE'), { clock: 'clk' });
    const seen = [];
    for (let i = 0; i < 4; i++) { sim.tick(); seen.push(sim.get('q')); }
    assert.deepEqual(seen, [1, 0, 1, 0], Engine.name);
  }
});

test('a wire driven twice is an error', () => {
  const bad = createLibrary();
  define(bad, 'BAD', { a: 1, b: 1 }, { out: 1 }, (c) => { c.out('out', c.in('a')); c.out('out', c.in('b')); });
  assert.throws(() => flatten(bad, 'BAD'), /driven/i);
});

test('compiled engine runs 32 input cases at once', () => {
  const sim = new Compiled(flatten(lib, 'AND'));
  sim.setLanes('a', [0xffff0000 | 0]);
  sim.setLanes('b', [0xff00ff00 | 0]);
  sim.eval();
  assert.equal(sim.getLanes('out')[0] >>> 0, 0xff000000);
});
