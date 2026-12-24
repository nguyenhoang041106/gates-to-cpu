// The processor with every flip-flop rebuilt from NAND gates, so that nothing in it
// is taken on trust. Slower, and simulated event by event.
import test from 'node:test';
import assert from 'node:assert/strict';
import { standardLibrary, withNandFlipFlops } from '../src/sim/library.js';
import { flatten } from '../src/sim/flatten.js';
import { EventSim } from '../src/sim/event.js';
import { Emulator } from '../src/cpu/emulator.js';
import { Bus } from '../src/cpu/bus.js';

const net = flatten(withNandFlipFlops(standardLibrary()), 'CPU', { probes: true });

function rng(seed) {
  let s = seed;
  return (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 16) % n; };
}

test('the processor is nothing but NAND gates and constants', () => {
  assert.equal(net.dffCount, 0);
  assert.equal(net.gateCount, 3964);
});

test('with no reset line, every bit of memory in the processor powers up as 1', () => {
  const sim = new EventSim(net);
  const bits = [...net.probes].filter(([path]) => path.endsWith('.ff'));
  assert.equal(bits.length, 167);
  assert.ok(bits.every(([, pins]) => sim.v[pins.q[0]] === 1));
});

test('it runs random programs exactly as the emulator does, from that same state', () => {
  for (let program = 1; program <= 3; program++) {
    const rnd = rng(program * 977);
    const rom = Array.from({ length: 4096 }, () => (rnd(15) << 12) | rnd(4096));
    const sim = new EventSim(net);
    const model = new Emulator(rom, new Bus());
    model.pc = 0xfff;
    model.regs = [0, 255, 255, 255, 255, 255, 255, 255];
    model.z = 1; model.c = 1; model.n = 1;
    model.stack = Array(8).fill(0xfff);
    const memory = new Bus();
    let write = null;
    const modelWrite = model.bus.write.bind(model.bus);
    model.bus.write = (addr, value) => { write = [addr, value]; modelWrite(addr, value); };
    for (let cycle = 0; cycle < 1500; cycle++) {
      const at = `program ${program}, cycle ${cycle}`;
      sim.set('clk', 0); sim.set('instr', rom[model.pc]);
      assert.ok(sim.eval().stable, at);
      assert.equal(sim.get('pc'), model.pc, at);
      if (sim.get('re')) { sim.set('rdata', memory.read(sim.get('addr'))); sim.eval(); }
      write = null;
      model.step();
      assert.equal(sim.get('we'), write ? 1 : 0, at);
      if (write) {
        assert.deepEqual([sim.get('addr'), sim.get('wdata')], write, at);
        memory.write(...write);
      }
      sim.set('clk', 1); sim.eval();
    }
  }
});
