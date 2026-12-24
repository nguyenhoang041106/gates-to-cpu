import test from 'node:test';
import assert from 'node:assert/strict';
import { standardLibrary } from '../src/sim/library.js';
import { flatten } from '../src/sim/flatten.js';
import { Compiled } from '../src/sim/compiled.js';
import { EventSim } from '../src/sim/event.js';

const lib = standardLibrary();
const sim = (name) => new Compiled(flatten(lib, name));

// Expected answers below come from JavaScript's own arithmetic, not from gates.
function exhaustive(name, spec) {
  const s = sim(name);
  const pins = s.net.inputs;
  const widths = Object.entries(pins).filter(([k]) => k !== 'clk').map(([k, v]) => [k, v.length]);
  const total = widths.reduce((n, [, w]) => n + w, 0);
  for (let row = 0; row < 2 ** total; row++) {
    const input = {};
    let shift = 0;
    for (const [k, w] of widths) { input[k] = (row >>> shift) & ((1 << w) - 1); s.set(k, input[k]); shift += w; }
    s.eval();
    for (const [out, value] of Object.entries(spec(input))) assert.equal(s.get(out), value, `${name} ${JSON.stringify(input)} ${out}`);
  }
}

test('basic gates, all input combinations', () => {
  exhaustive('NOT', ({ a }) => ({ out: a ^ 1 }));
  exhaustive('AND', ({ a, b }) => ({ out: a & b }));
  exhaustive('OR', ({ a, b }) => ({ out: a | b }));
  exhaustive('XOR', ({ a, b }) => ({ out: a ^ b }));
  exhaustive('MUX', ({ a, b, sel }) => ({ out: sel ? b : a }));
  exhaustive('HA', ({ a, b }) => ({ sum: (a + b) & 1, carry: (a + b) >> 1 }));
  exhaustive('FA', ({ a, b, cin }) => ({ sum: (a + b + cin) & 1, cout: (a + b + cin) >> 1 }));
});

test('8-bit adder, every a, b and carry in (131,072 cases)', () => {
  exhaustive('ADD8', ({ a, b, cin }) => ({ sum: (a + b + cin) & 255, cout: (a + b + cin) >> 8 }));
});

test('incrementer and zero detector', () => {
  exhaustive('INC12', ({ a }) => ({ out: (a + 1) & 4095 }));
  exhaustive('ISZERO8', ({ a }) => ({ out: a === 0 ? 1 : 0 }));
});

test('decoder raises exactly one of sixteen lines', () => {
  exhaustive('DEC4', ({ a }) => ({ out: 1 << a }));
});

function aluModel(a, b, op, cin) {
  let r; let c = 0;
  if (op < 4) {
    const bb = op & 2 ? b ^ 255 : b;
    const carry = op & 1 ? cin : (op >> 1) & 1;
    const t = a + bb + carry;
    r = t & 255; c = t >> 8;
  } else if (op === 4) r = a & b;
  else if (op === 5) r = a | b;
  else if (op === 6) r = a ^ b;
  else { r = a >> 1; c = a & 1; }
  return { out: r, carry: c, zero: r === 0 ? 1 : 0, neg: r >> 7 };
}

test('ALU matches JavaScript arithmetic for all 1,048,576 input cases', () => {
  const s = sim('ALU');
  const lanes = (values, width) => Array.from({ length: width }, (_, bit) => values.reduce((w, v, lane) => w | (((v >>> bit) & 1) << lane), 0));
  let checked = 0;
  for (let op = 0; op < 8; op++) {
    for (let cin = 0; cin < 2; cin++) {
      s.set('op', op); s.set('cin', cin);
      for (let base = 0; base < 65536; base += 32) {
        const as = []; const bs = [];
        for (let lane = 0; lane < 32; lane++) { const x = base + lane; as.push(x & 255); bs.push(x >> 8); }
        s.setLanes('a', lanes(as, 8)); s.setLanes('b', lanes(bs, 8));
        s.eval();
        const got = { out: s.getLanes('out'), carry: s.getLanes('carry'), zero: s.getLanes('zero'), neg: s.getLanes('neg') };
        for (let lane = 0; lane < 32; lane++) {
          const want = aluModel(as[lane], bs[lane], op, cin);
          for (const key of Object.keys(want)) {
            const value = got[key].reduce((v, word, bit) => v | (((word >>> lane) & 1) << bit), 0);
            if (value !== want[key]) assert.fail(`op ${op} a ${as[lane]} b ${bs[lane]} cin ${cin}: ${key} ${value} != ${want[key]}`);
          }
          checked++;
        }
      }
    }
  }
  assert.equal(checked, 1048576);
});

test('register file: writes land, register 0 stays zero', () => {
  const s = sim('REGFILE');
  const model = new Array(8).fill(0);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const waddr = rnd(8); const wdata = rnd(256); const we = rnd(2); const ra = rnd(8); const rb = rnd(8);
    s.set('waddr', waddr); s.set('wdata', wdata); s.set('we', we); s.set('raddrA', ra); s.set('raddrB', rb);
    s.eval();
    assert.equal(s.get('a'), model[ra]);
    assert.equal(s.get('b'), model[rb]);
    s.tick();
    if (we && waddr) model[waddr] = wdata;
  }
});

test('call stack pushes and pops eight deep', () => {
  const s = sim('STACK');
  const model = new Array(8).fill(0);
  let seed = 11;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const action = rnd(3); const value = rnd(4096);
    s.set('in', value); s.set('push', action === 1 ? 1 : 0); s.set('pop', action === 2 ? 1 : 0);
    s.eval();
    assert.equal(s.get('top'), model[0]);
    s.tick();
    if (action === 1) { model.pop(); model.unshift(value); }
    if (action === 2) { model.shift(); model.push(0); }
  }
});

test('the flip-flop built from NAND gates behaves like the primitive one', () => {
  const s = new EventSim(flatten(lib, 'DFF_NAND'));
  let q = null; let seed = 3;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed & 1; };
  s.set('clk', 0); s.eval();
  for (let i = 0; i < 200; i++) {
    const d = rnd();
    s.set('d', d); s.eval();
    if (q !== null) assert.equal(s.get('q'), q, 'output must not follow d while the clock is low');
    s.set('clk', 1); s.eval(); q = d;
    assert.equal(s.get('q'), q, 'takes d on the rising edge');
    s.set('d', d ^ 1); s.eval();
    assert.equal(s.get('q'), q, 'ignores d while the clock stays high');
    s.set('clk', 0); s.eval();
    assert.equal(s.get('q'), q, 'holds on the falling edge');
  }
});
