import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../src/asm/assembler.js';
import { Emulator } from '../src/cpu/emulator.js';
import { GateCpu } from '../src/cpu/gatecpu.js';
import { Bus } from '../src/cpu/bus.js';

function run(Cpu, source, steps = 5000) {
  const cpu = new Cpu(assemble(source).words, new Bus({ seed: 1 }));
  for (let i = 0; i < steps && !cpu.halted; i++) cpu.step();
  return cpu;
}
const both = [Emulator, GateCpu];

test('sums 1 to 10 with a loop', () => {
  for (const Cpu of both) {
    const cpu = run(Cpu, 'CLR r1\nLDI r2, 10\nloop: ADD r1, r1, r2\nDEC r2\nJNZ loop\nST r1, [0]\nHLT');
    assert.equal(cpu.bus.ram[0], 55, Cpu.name);
    assert.equal(cpu.halted, true);
  }
});

test('16-bit addition uses the carry flag', () => {
  // 0x12FF + 0x0001 = 0x1300
  for (const Cpu of both) {
    const cpu = run(Cpu, 'LDI r1, 0xFF\nLDI r2, 0x12\nLDI r3, 1\nADD r1, r1, r3\nADC r2, r2, r0\nHLT');
    assert.deepEqual(cpu.state().regs.slice(1, 3), [0x00, 0x13], Cpu.name);
  }
});

test('compare sets carry when there is no borrow', () => {
  for (const Cpu of both) {
    assert.deepEqual(run(Cpu, 'LDI r1, 5\nCMPI r1, 5\nHLT').state().flags, { z: 1, c: 1, n: 0 }, Cpu.name);
    assert.deepEqual(run(Cpu, 'LDI r1, 4\nCMPI r1, 5\nHLT').state().flags, { z: 0, c: 0, n: 1 }, Cpu.name);
  }
});

test('subroutines nest and return', () => {
  const src = 'CALL a\nST r1, [0]\nHLT\na: CALL b\nADDI r1, 1\nRET\nb: LDI r1, 40\nRET';
  for (const Cpu of both) assert.equal(run(Cpu, src).bus.ram[0], 41, Cpu.name);
});

test('register 0 cannot be written', () => {
  for (const Cpu of both) assert.equal(run(Cpu, 'LDI r0, 9\nST r0, [1]\nHLT').bus.ram[1], 0, Cpu.name);
});

test('gate CPU and emulator agree instruction by instruction on random programs', () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed; };
  let executed = 0;
  for (let program = 0; program < 40; program++) {
    const rom = Array.from({ length: 4096 }, () => {
      let word = (rnd() >>> 7) & 0xffff;
      if (word >>> 12 === 0xf) word &= 0x0fff; // no HLT, so that programs keep running
      return word;
    });
    const a = new Emulator(rom, new Bus({ seed: program + 1 }));
    const b = new GateCpu(rom, new Bus({ seed: program + 1 }));
    for (const bus of [a.bus, b.bus]) for (let k = 0; k < 50; k++) bus.pressKey(k + 1);
    for (let i = 0; i < 2000; i++) {
      a.step(); b.step(); executed++;
      const x = a.state(); const y = b.state();
      if (JSON.stringify(x) !== JSON.stringify(y)) assert.deepEqual(y, x, `program ${program} step ${i}`);
    }
    assert.deepEqual(b.bus.snapshot(), a.bus.snapshot(), `program ${program}`);
  }
  assert.equal(executed, 80000);
});
