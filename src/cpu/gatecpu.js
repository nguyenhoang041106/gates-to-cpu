// Runs programs on the NAND-gate processor. Only the program memory, the data
// memory and the devices are outside the gates.
import { standardLibrary } from '../sim/library.js';
import { flatten } from '../sim/flatten.js';
import { Compiled } from '../sim/compiled.js';
import { Bus } from './bus.js';

let netlist = null;
export function cpuNetlist() {
  netlist ||= flatten(standardLibrary(), 'CPU', { probes: true });
  return netlist;
}

export class GateCpu {
  constructor(rom, bus = new Bus()) {
    this.rom = rom;
    this.bus = bus;
    this.net = cpuNetlist();
    this.sim = new Compiled(this.net);
    const index = new Map(this.net.dffs.map((f) => [f.path, f.q]));
    const register = (path, width) => Array.from({ length: width }, (_, i) => {
      const net = index.get(`${path}.b${i}.ff`);
      if (net === undefined) throw new Error(`no flip-flop ${path}.b${i}`);
      return net;
    });
    this.probe = {
      pc: register('pc', 12),
      regs: [1, 2, 3, 4, 5, 6, 7].map((r) => register(`regs.r${r}`, 8)),
      flags: register('flags.reg', 3),
      stack: [0, 1, 2, 3, 4, 5, 6, 7].map((s) => register(`stack.s${s}`, 12)),
    };
    this.pins = { ...this.net.inputs, ...this.net.outputs };
    this.halted = false;
  }

  reset() {
    this.sim.reset();
    this.halted = false;
  }

  // Reads the value held on a group of wires.
  value(nets) {
    const { v } = this.sim;
    let out = 0;
    for (let i = 0; i < nets.length; i++) out |= (v[nets[i]] & 1) << i;
    return out;
  }

  get pc() { return this.value(this.probe.pc); }

  state() {
    const [z, c, n] = [0, 1, 2].map((i) => this.sim.v[this.probe.flags[i]] & 1);
    return {
      pc: this.pc,
      regs: [0, ...this.probe.regs.map((nets) => this.value(nets))],
      flags: { z, c, n },
      stack: this.probe.stack.map((nets) => this.value(nets)),
    };
  }

  // Puts the current instruction on the wires and lets the signals settle.
  settle() {
    const { sim, pins, bus } = this;
    sim.set('instr', this.rom[this.pc] || 0);
    sim.eval();
    if (this.value(pins.re)) {
      sim.set('rdata', bus.read(this.value(pins.addr)));
      sim.evalFrom('rdata');
    }
  }

  // For drawings: shows the signals of the instruction about to run, without
  // touching memory or the devices.
  preview() {
    this.sim.set('instr', this.rom[this.pc] || 0);
    this.sim.eval();
  }

  // One clock cycle.
  step() {
    this.settle();
    const { pins } = this;
    if (this.value(pins.we)) this.bus.write(this.value(pins.addr), this.value(pins.wdata));
    this.halted = this.value(pins.halted) === 1;
    this.sim.latch();
    this.bus.cycles++;
  }
}
