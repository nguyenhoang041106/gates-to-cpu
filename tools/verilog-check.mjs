// An outside referee: runs the exported netlist in Icarus Verilog and compares
// every clock cycle with the JavaScript emulator. Needs iverilog on the PATH.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { toVerilog } from './verilog.mjs';
import { cpuNetlist } from '../src/cpu/gatecpu.js';
import { Emulator } from '../src/cpu/emulator.js';
import { Bus } from '../src/cpu/bus.js';
import { assemble } from '../src/asm/assembler.js';

if (spawnSync('iverilog', ['-V']).error) {
  console.log('SKIPPED: iverilog is not installed');
  process.exit(0);
}

const net = cpuNetlist();
const dir = new URL('../build/verilog/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}cpu.v`, toVerilog(net));

const flip = (path) => net.dffs.findIndex((f) => f.path === path);
const register = (path, width) => Array.from({ length: width }, (_, i) => `dut.ff${flip(`${path}.b${i}.ff`)}`).reverse().join(', ');

function testbench(cycles) {
  const dumps = [register('pc', 12), ...[1, 2, 3, 4, 5, 6, 7].map((r) => register(`regs.r${r}`, 8)), register('flags.reg', 3),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((s) => register(`stack.s${s}`, 12))];
  return `\`timescale 1ns/1ns
module tb;
  reg clk = 0; reg [15:0] instr = 0; reg [7:0] rdata = 0;
  wire [11:0] pc; wire [7:0] addr; wire [7:0] wdata; wire we, re, halted;
  cpu dut (.clk(clk), .instr(instr), .rdata(rdata), .pc(pc), .addr(addr), .wdata(wdata), .we(we), .re(re), .halted(halted));
  reg [15:0] rom [0:4095]; reg [7:0] ram [0:255]; reg [7:0] devices [0:1048575];
  integer i, used = 0, out;
  initial begin
    $readmemh("rom.hex", rom);
    $readmemh("devices.hex", devices);
    for (i = 0; i < 256; i = i + 1) ram[i] = 0;
    out = $fopen("trace.txt", "w");
    for (i = 0; i < ${cycles}; i = i + 1) begin
      instr = rom[pc]; #1;
      if (re) begin
        if (addr >= 8'hF0) begin rdata = devices[used]; used = used + 1; end else rdata = ram[addr];
        #1;
      end
      $fdisplay(out, "%0d %b %b %0d %0d", pc, re, we, (re | we) ? addr : 8'd0, we ? wdata : 8'd0);
      if (we && addr < 8'hF0) ram[addr] = wdata;
      clk = 1; #1; clk = 0; #1;
    end
${dumps.map((d) => `    $fdisplay(out, "%0d", {${d}});`).join('\n')}
    $finish;
  end
endmodule
`;
}

// Records what the emulator does, including every value a device handed back.
function emulate(rom, cycles, keys, seed) {
  const devices = []; const trace = [];
  let access = null;
  const bus = new Bus({ seed });
  const read = bus.read.bind(bus); const write = bus.write.bind(bus);
  bus.read = (addr) => {
    const value = read(addr);
    access = [1, 0, addr, 0];
    if (addr >= 0xf0) devices.push(value);
    return value;
  };
  bus.write = (addr, value) => { access = [0, 1, addr, value]; write(addr, value); };
  const cpu = new Emulator(rom, bus);
  for (let i = 0; i < cycles; i++) {
    for (const [when, code] of keys) if (when === i) bus.pressKey(code);
    access = [0, 0, 0, 0];
    const { pc } = cpu;
    cpu.step();
    trace.push([pc, ...access].join(' '));
  }
  const s = cpu.state();
  trace.push(...[s.pc, ...s.regs.slice(1), s.flags.z + 2 * s.flags.c + 4 * s.flags.n, ...s.stack].map(String));
  return { devices, trace };
}

function check(name, rom, cycles, keys = [], seed = 1) {
  const { devices, trace } = emulate(rom, cycles, keys, seed);
  const hex = (list, width) => list.map((v) => v.toString(16).padStart(width, '0')).join('\n') + '\n';
  writeFileSync(`${dir}rom.hex`, hex(Array.from({ length: 4096 }, (_, i) => rom[i] || 0), 4));
  writeFileSync(`${dir}devices.hex`, hex(devices.length ? devices : [0], 2));
  writeFileSync(`${dir}tb.v`, testbench(cycles));
  execFileSync('iverilog', ['-o', 'sim', 'cpu.v', 'tb.v'], { cwd: dir });
  execFileSync('vvp', ['-n', 'sim'], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
  const got = readFileSync(`${dir}trace.txt`, 'utf8').trim().split('\n');
  const bad = trace.findIndex((line, i) => line !== got[i]);
  if (bad >= 0 || got.length !== trace.length) {
    console.log(`FAIL ${name}: line ${bad}: verilog "${got[bad]}" emulator "${trace[bad]}"`);
    process.exitCode = 1;
  } else console.log(`ok   ${name}: ${cycles} clock cycles identical (${devices.length} device reads)`);
}

let seed = 999;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed; };
for (let p = 1; p <= 4; p++) {
  const rom = Array.from({ length: 4096 }, () => {
    const word = (rnd() >>> 7) & 0xffff;
    return word >>> 12 === 0xf ? word & 0x0fff : word;
  });
  check(`random program ${p}`, rom, 5000, [], p);
}

const programs = new URL('../src/programs/', import.meta.url).pathname;
if (existsSync(programs)) {
  const keys = [...'12*34+5=c99/7=', 'w', 'a', 's', 'd'].map((ch, i) => [500 + i * 1500, ch.charCodeAt(0)]);
  for (const file of readdirSync(programs).filter((f) => f.endsWith('.asm')).sort()) {
    check(file, assemble(readFileSync(programs + file, 'utf8')).words, 30000, keys);
  }
}
