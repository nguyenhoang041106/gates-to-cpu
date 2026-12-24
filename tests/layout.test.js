import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, library } from '../src/levels/levels.js';
import { layout, partSize } from '../src/ui/layout.js';
import { flatten } from '../src/sim/flatten.js';
import { Compiled } from '../src/sim/compiled.js';

test('solutions only use whole pins, which is all the editor can draw', () => {
  for (const level of LEVELS.filter((l) => !['program', 'encode'].includes(l.kind))) {
    for (const wire of level.solution.wires) assert.ok(!wire.join(' ').includes('['), `${level.id}: ${wire}`);
  }
});

function noOverlap(def, name) {
  const places = layout(library, def);
  const boxes = def.parts.map((p) => ({ id: p.id, ...places.parts[p.id], ...partSize(library.get(p.chip)) }));
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${name}: ${a.id} overlaps ${b.id}`);
    }
  }
  for (const p of [...def.inputs, ...def.outputs]) assert.ok(places.pins[p.name], `${name}: no place for pin ${p.name}`);
}

test('automatic layout places every part of every chip without overlaps', () => {
  for (const [name, def] of library) if (!def.primitive) noOverlap(def, name);
});

test('probes follow a bus down through the hierarchy', () => {
  const net = flatten(library, 'CPU', { probes: true });
  assert.deepEqual(net.probes.get('alu').a, net.probes.get('regs').a);
  assert.deepEqual(net.probes.get('alu.adder').a, net.probes.get('alu').a);
  const sim = new Compiled(net);
  sim.set('instr', 0x1234); sim.eval(); // LDI r1, 0x34
  const value = net.probes.get('writeback').out.reduce((v, n, i) => v | ((sim.v[n] & 1) << i), 0);
  assert.equal(value, 0x34);
});

test('hand-placed parts keep their positions and the pins stay clear of them', () => {
  const lib = library;
  const cpu = lib.get('CPU');
  const places = layout(lib, cpu);
  for (const part of cpu.parts) {
    assert.ok(part.x !== undefined, `${part.id} has a hand-picked position`);
    assert.deepEqual(places.parts[part.id], { x: part.x, y: part.y });
  }
  const left = Math.min(...cpu.parts.map((p) => p.x));
  const right = Math.max(...cpu.parts.map((p) => p.x + partSize(lib.get(p.chip)).w));
  for (const p of cpu.inputs) assert.ok(places.pins[p.name].x + 66 < left, `${p.name} is left of the parts`);
  for (const p of cpu.outputs) assert.ok(places.pins[p.name].x > right, `${p.name} is right of the parts`);
});

test('no chip is drawn as a tower too tall to read', () => {
  for (const [name, def] of library) {
    if (def.primitive) continue;
    const places = layout(library, def);
    const bottom = Math.max(...def.parts.map((p) => places.parts[p.id].y + partSize(library.get(p.chip)).h));
    assert.ok(bottom <= 900, `${name} is ${bottom} units tall`);
  }
});
