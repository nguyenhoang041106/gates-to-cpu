// Every chip of the computer, built from NAND gates and D flip-flops.
import { createLibrary, define } from './chip.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

export function standardLibrary() {
  const lib = createLibrary();
  const chip = (name, inputs, outputs, build) => define(lib, name, inputs, outputs, build);

  // ---- gates ----
  chip('NOT', { a: 1 }, { out: 1 }, (c) => c.out('out', c.gate('NAND', { a: c.in('a'), b: c.in('a') })));
  chip('AND', { a: 1, b: 1 }, { out: 1 }, (c) => {
    c.out('out', c.gate('NOT', { a: c.gate('NAND', { a: c.in('a'), b: c.in('b') }) }));
  });
  chip('OR', { a: 1, b: 1 }, { out: 1 }, (c) => {
    c.out('out', c.gate('NAND', { a: c.gate('NOT', { a: c.in('a') }), b: c.gate('NOT', { a: c.in('b') }) }));
  });
  chip('XOR', { a: 1, b: 1 }, { out: 1 }, (c) => {
    const n = c.gate('NAND', { a: c.in('a'), b: c.in('b') });
    c.out('out', c.gate('NAND', {
      a: c.gate('NAND', { a: c.in('a'), b: n }),
      b: c.gate('NAND', { a: c.in('b'), b: n }),
    }));
  });
  chip('MUX', { a: 1, b: 1, sel: 1 }, { out: 1 }, (c) => {
    const ns = c.gate('NOT', { a: c.in('sel') });
    c.out('out', c.gate('NAND', {
      a: c.gate('NAND', { a: c.in('a'), b: ns }),
      b: c.gate('NAND', { a: c.in('b'), b: c.in('sel') }),
    }));
  });

  // ---- arithmetic ----
  chip('HA', { a: 1, b: 1 }, { sum: 1, carry: 1 }, (c) => {
    c.out('sum', c.gate('XOR', { a: c.in('a'), b: c.in('b') }));
    c.out('carry', c.gate('AND', { a: c.in('a'), b: c.in('b') }));
  });
  chip('FA', { a: 1, b: 1, cin: 1 }, { sum: 1, cout: 1 }, (c) => {
    const first = c.part('HA', { a: c.in('a'), b: c.in('b') });
    const second = c.part('HA', { a: first.sum, b: c.in('cin') });
    c.out('sum', second.sum);
    c.out('cout', c.gate('OR', { a: first.carry, b: second.carry }));
  });
  chip('ADD8', { a: 8, b: 8, cin: 1 }, { sum: 8, cout: 1 }, (c) => {
    let carry = c.in('cin');
    const sum = range(8).map((i) => {
      const fa = c.part('FA', { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i), cin: carry });
      carry = fa.cout;
      return fa.sum;
    });
    c.out('sum', sum);
    c.out('cout', carry);
  });
  chip('INC12', { a: 12 }, { out: 12 }, (c) => {
    let carry = null;
    const out = range(12).map((i) => {
      const bit = c.bit(c.in('a'), i);
      if (i === 0) { carry = bit; return c.gate('NOT', { a: bit }); }
      const ha = c.part('HA', { a: bit, b: carry });
      carry = ha.carry;
      return ha.sum;
    });
    c.out('out', out);
  });
  chip('ISZERO8', { a: 8 }, { out: 1 }, (c) => {
    let any = c.bit(c.in('a'), 0);
    for (let i = 1; i < 8; i++) any = c.gate('OR', { a: any, b: c.bit(c.in('a'), i) });
    c.out('out', c.gate('NOT', { a: any }));
  });

  // ---- selecting ----
  for (const width of [3, 8, 12]) {
    chip(`MUX${width}B`, { a: width, b: width, sel: 1 }, { out: width }, (c) => {
      c.out('out', range(width).map((i) => c.gate('MUX', { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i), sel: c.in('sel') })));
    });
  }
  chip('MUX4W8', { d0: 8, d1: 8, d2: 8, d3: 8, sel: 2 }, { out: 8 }, (c) => {
    const s0 = c.bit(c.in('sel'), 0); const s1 = c.bit(c.in('sel'), 1);
    const low = c.gate('MUX8B', { a: c.in('d0'), b: c.in('d1'), sel: s0 });
    const high = c.gate('MUX8B', { a: c.in('d2'), b: c.in('d3'), sel: s0 });
    c.out('out', c.gate('MUX8B', { a: low, b: high, sel: s1 }));
  });
  const d8 = Object.fromEntries(range(8).map((i) => [`d${i}`, 8]));
  chip('MUX8W8', { ...d8, sel: 3 }, { out: 8 }, (c) => {
    const two = { d0: c.in('d0'), d1: c.in('d1'), d2: c.in('d2'), d3: c.in('d3'), sel: c.bits(c.in('sel'), 1, 0) };
    const four = { d0: c.in('d4'), d1: c.in('d5'), d2: c.in('d6'), d3: c.in('d7'), sel: c.bits(c.in('sel'), 1, 0) };
    c.out('out', c.gate('MUX8B', { a: c.gate('MUX4W8', two), b: c.gate('MUX4W8', four), sel: c.bit(c.in('sel'), 2) }));
  });
  chip('DEC2', { a: 2, en: 1 }, { out: 4 }, (c) => {
    const a0 = c.bit(c.in('a'), 0); const a1 = c.bit(c.in('a'), 1);
    const n0 = c.gate('NOT', { a: a0 }); const n1 = c.gate('NOT', { a: a1 });
    c.out('out', [[n0, n1], [a0, n1], [n0, a1], [a0, a1]].map(([x, y]) => c.gate('AND', { a: c.gate('AND', { a: x, b: y }), b: c.in('en') })));
  });
  chip('DEC3', { a: 3, en: 1 }, { out: 8 }, (c) => {
    const top = c.bit(c.in('a'), 2);
    const low = c.gate('AND', { a: c.gate('NOT', { a: top }), b: c.in('en') });
    const high = c.gate('AND', { a: top, b: c.in('en') });
    c.out('out', [c.gate('DEC2', { a: c.bits(c.in('a'), 1, 0), en: low }), c.gate('DEC2', { a: c.bits(c.in('a'), 1, 0), en: high })]);
  });
  chip('DEC4', { a: 4 }, { out: 16 }, (c) => {
    const bank = c.gate('DEC2', { a: c.bits(c.in('a'), 3, 2), en: c.high() });
    c.out('out', range(4).map((i) => c.gate('DEC2', { a: c.bits(c.in('a'), 1, 0), en: c.bit(bank, i) })));
  });


  // ---- wiring only: splitting and joining buses (no gates) ----
  for (const width of [2, 4, 16]) {
    const outs = Object.fromEntries(range(width).map((i) => [`b${i}`, 1]));
    chip(`SPLIT${width}`, { in: width }, outs, (c) => range(width).forEach((i) => c.out(`b${i}`, c.bit(c.in('in'), i))));
    if (width === 16) continue;
    chip(`JOIN${width}`, outs, { out: width }, (c) => c.out('out', range(width).map((i) => c.in(`b${i}`))));
  }
  chip('FIELDS', { instr: 16 }, { op: 4, rd: 3, rs: 3, rt: 3, addr: 12 }, (c) => {
    c.out('op', c.bits(c.in('instr'), 15, 12));
    c.out('rd', c.bits(c.in('instr'), 11, 9));
    c.out('rs', c.bits(c.in('instr'), 8, 6));
    c.out('rt', c.bits(c.in('instr'), 5, 3));
    c.out('addr', c.bits(c.in('instr'), 11, 0));
  });

  // ---- four-bit parts used in the levels ----
  chip('ADD4', { a: 4, b: 4, cin: 1 }, { sum: 4, cout: 1 }, (c) => {
    let carry = c.in('cin');
    const sum = range(4).map((i) => {
      const fa = c.part('FA', { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i), cin: carry });
      carry = fa.cout;
      return fa.sum;
    });
    c.out('sum', sum);
    c.out('cout', carry);
  });
  chip('INC4', { a: 4 }, { out: 4 }, (c) => c.out('out', c.part('ADD4', { a: c.in('a'), cin: c.high() }).sum));
  for (const op of ['AND', 'OR', 'XOR']) {
    chip(`${op}4`, { a: 4, b: 4 }, { out: 4 }, (c) => {
      c.out('out', range(4).map((i) => c.gate(op, { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i) })));
    });
  }
  chip('MUX4B', { a: 4, b: 4, sel: 1 }, { out: 4 }, (c) => {
    c.out('out', range(4).map((i) => c.gate('MUX', { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i), sel: c.in('sel') })));
  });

  // ---- memory ----
  // D latch: follows d while en is high, remembers when en goes low.
  chip('DLATCH', { d: 1, en: 1 }, { q: 1, nq: 1 }, (c) => {
    const set = c.gate('NAND', { a: c.in('d'), b: c.in('en') });
    const reset = c.gate('NAND', { a: set, b: c.in('en') });
    const q = c.part('NAND', { a: set });
    const nq = c.part('NAND', { a: reset, b: q.out });
    c.connect(nq.out, q.pin('b'));
    c.out('q', q.out);
    c.out('nq', nq.out);
  });
  // Two latches in a row make a flip-flop that only listens at the clock edge.
  chip('DFF_NAND', { d: 1, clk: 1 }, { q: 1 }, (c) => {
    const master = c.part('DLATCH', { d: c.in('d'), en: c.gate('NOT', { a: c.in('clk') }) });
    const slave = c.part('DLATCH', { d: master.q, en: c.in('clk') });
    c.out('q', slave.q);
  });
  chip('BIT', { d: 1, load: 1, clk: 1 }, { q: 1 }, (c) => {
    const ff = c.part('DFF', { clk: c.in('clk') }, 'ff');
    c.connect(c.gate('MUX', { a: ff.q, b: c.in('d'), sel: c.in('load') }), ff.pin('d'));
    c.out('q', ff.q);
  });
  for (const width of [3, 4, 8, 12]) {
    chip(`REG${width}`, { d: width, load: 1, clk: 1 }, { q: width }, (c) => {
      c.out('q', range(width).map((i) => c.gate('BIT', { d: c.bit(c.in('d'), i), load: c.in('load'), clk: c.in('clk') }, `b${i}`)));
    });
  }
  chip('REGFILE', { waddr: 3, wdata: 8, we: 1, raddrA: 3, raddrB: 3, clk: 1 }, { a: 8, b: 8 }, (c) => {
    const select = c.gate('DEC3', { a: c.in('waddr'), en: c.in('we') });
    const zero = c.low();
    const d0 = range(8).map(() => zero);
    const regs = [d0];
    for (let r = 1; r < 8; r++) regs.push(c.gate('REG8', { d: c.in('wdata'), load: c.bit(select, r), clk: c.in('clk') }, `r${r}`));
    for (const [port, addr] of [['a', 'raddrA'], ['b', 'raddrB']]) {
      const conn = { sel: c.in(addr) };
      regs.forEach((value, r) => { conn[`d${r}`] = value; });
      c.out(port, c.gate('MUX8W8', conn));
    }
  });

  // The same gate on each of eight bits.
  for (const gate of ['AND', 'OR', 'XOR']) {
    chip(`${gate}8`, { a: 8, b: 8 }, { out: 8 }, (c) => {
      c.out('out', range(8).map((i) => c.gate(gate, { a: c.bit(c.in('a'), i), b: c.bit(c.in('b'), i) })));
    });
  }

  // ---- arithmetic and logic unit ----
  // op: 0 ADD, 1 ADC, 2 SUB, 3 SBC, 4 AND, 5 OR, 6 XOR, 7 SHR
  chip('ALU', { a: 8, b: 8, op: 3, cin: 1 }, { out: 8, carry: 1, zero: 1, neg: 1 }, (c) => {
    const useCarry = c.bit(c.in('op'), 0);
    const subtract = c.bit(c.in('op'), 1);
    const logic = c.bit(c.in('op'), 2);
    // Subtracting is adding with every bit of b turned over.
    const b = c.gate('XOR8', { a: c.in('b'), b: range(8).map(() => subtract) }, 'invert');
    const carryIn = c.gate('MUX', { a: subtract, b: c.in('cin'), sel: useCarry });
    const adder = c.part('ADD8', { a: c.in('a'), b, cin: carryIn }, 'adder');
    const ands = c.gate('AND8', { a: c.in('a'), b: c.in('b') });
    const ors = c.gate('OR8', { a: c.in('a'), b: c.in('b') });
    const xors = c.gate('XOR8', { a: c.in('a'), b: c.in('b') });
    const zero = c.low();
    const shifted = [c.bits(c.in('a'), 7, 1), zero];
    const logicOut = c.gate('MUX4W8', { d0: ands, d1: ors, d2: xors, d3: shifted, sel: c.bits(c.in('op'), 1, 0) });
    const result = c.gate('MUX8B', { a: adder.sum, b: logicOut, sel: logic });
    const isShift = c.gate('AND', { a: useCarry, b: subtract });
    const shiftOut = c.gate('AND', { a: isShift, b: c.bit(c.in('a'), 0) });
    c.out('out', result);
    c.out('carry', c.gate('MUX', { a: adder.cout, b: shiftOut, sel: logic }));
    c.out('zero', c.gate('ISZERO8', { a: result }));
    c.out('neg', c.bit(result, 7));
  });

  // ---- control ----
  const oneBit = ['useRd', 'isST', 'imm8', 'imm6', 'regWrite', 'wbImm', 'wbMem', 'flagWrite',
    'memWrite', 'memRead', 'jmp', 'jz', 'jnz', 'jc', 'jnc', 'jn', 'call', 'ret', 'halt'];
  chip('CONTROL', { instr: 16 }, { aluOp: 3, ...Object.fromEntries(oneBit.map((n) => [n, 1])) }, (c) => {
    const lines = c.gate('DEC4', { a: c.bits(c.in('instr'), 15, 12) }, 'opcode');
    const [alu, ldi, addi, cmpi, ld, st, jmp, jz, jnz, jc, jnc, jn, call, ret, andi, hlt] = range(16).map((i) => c.bit(lines, i));
    const any = (...list) => list.reduce((x, y) => c.gate('OR', { a: x, b: y }));
    const funct = range(3).map((i) => c.bit(c.in('instr'), i));
    const fromInstr = funct.map((f) => c.gate('AND', { a: alu, b: f }));
    c.out('aluOp', [fromInstr[0], any(fromInstr[1], cmpi), any(fromInstr[2], andi)]);
    c.out('useRd', any(addi, cmpi, andi));
    c.out('isST', st);
    c.out('imm8', any(addi, cmpi, andi));
    c.out('imm6', any(ld, st));
    c.out('regWrite', any(alu, ldi, addi, ld, andi));
    c.out('wbImm', ldi);
    c.out('wbMem', ld);
    c.out('flagWrite', any(alu, addi, cmpi, andi));
    c.out('memWrite', st);
    c.out('memRead', ld);
    for (const [name, line] of Object.entries({ jmp, jz, jnz, jc, jnc, jn, call, ret, halt: hlt })) c.out(name, line);
  });

  // Picks the ALU's second input: a register, an 8-bit constant or a signed 6-bit offset.
  chip('BSELECT', { reg: 8, instr: 16, imm8: 1, imm6: 1 }, { out: 8 }, (c) => {
    const sign = c.bit(c.in('instr'), 5);
    const offset = [c.bits(c.in('instr'), 5, 0), sign, sign];
    const first = c.gate('MUX8B', { a: c.in('reg'), b: c.bits(c.in('instr'), 7, 0), sel: c.in('imm8') });
    c.out('out', c.gate('MUX8B', { a: first, b: offset, sel: c.in('imm6') }));
  });
  // Picks what gets written back to the register file.
  chip('WBSELECT', { alu: 8, mem: 8, instr: 16, wbImm: 1, wbMem: 1 }, { out: 8 }, (c) => {
    const first = c.gate('MUX8B', { a: c.in('alu'), b: c.bits(c.in('instr'), 7, 0), sel: c.in('wbImm') });
    c.out('out', c.gate('MUX8B', { a: first, b: c.in('mem'), sel: c.in('wbMem') }));
  });
  // flags: bit 0 zero, bit 1 carry, bit 2 negative.
  chip('BRANCH', { flags: 3, jmp: 1, jz: 1, jnz: 1, jc: 1, jnc: 1, jn: 1, call: 1 }, { take: 1 }, (c) => {
    const [z, cy, n] = range(3).map((i) => c.bit(c.in('flags'), i));
    const and = (x, y) => c.gate('AND', { a: x, b: y });
    const or = (...list) => list.reduce((x, y) => c.gate('OR', { a: x, b: y }));
    c.out('take', or(
      c.in('jmp'), c.in('call'),
      and(c.in('jz'), z), and(c.in('jnz'), c.gate('NOT', { a: z })),
      and(c.in('jc'), cy), and(c.in('jnc'), c.gate('NOT', { a: cy })),
      and(c.in('jn'), n),
    ));
  });
  // Three flip-flops that remember what the last calculation looked like.
  chip('FLAGS', { zero: 1, carry: 1, neg: 1, load: 1, clk: 1 }, { flags: 3, cy: 1 }, (c) => {
    const reg = c.part('REG3', { d: [c.in('zero'), c.in('carry'), c.in('neg')], load: c.in('load'), clk: c.in('clk') }, 'reg');
    c.out('flags', reg.q);
    c.out('cy', c.bit(reg.q, 1));
  });
  // Eight 12-bit registers in a line: push shifts down, pop shifts up.
  chip('STACK', { in: 12, push: 1, pop: 1, clk: 1 }, { top: 12 }, (c) => {
    const move = c.gate('OR', { a: c.in('push'), b: c.in('pop') });
    const zero = c.low();
    const levels = range(8).map((i) => c.part('REG12', { load: move, clk: c.in('clk') }, `s${i}`));
    levels.forEach((level, i) => {
      const above = i === 0 ? c.in('in') : levels[i - 1].q;
      const below = i === 7 ? range(12).map(() => zero) : levels[i + 1].q;
      c.connect(c.gate('MUX12B', { a: below, b: above, sel: c.in('push') }), level.pin('d'));
    });
    c.out('top', levels[0].q);
  });
  chip('NEXTPC', { pc: 12, inc: 12, target: 12, top: 12, take: 1, ret: 1, halt: 1 }, { next: 12 }, (c) => {
    const a = c.gate('MUX12B', { a: c.in('inc'), b: c.in('target'), sel: c.in('take') });
    const b = c.gate('MUX12B', { a, b: c.in('top'), sel: c.in('ret') });
    c.out('next', c.gate('MUX12B', { a: b, b: c.in('pc'), sel: c.in('halt') }));
  });

  // ---- the processor ----
  chip('CPU', { clk: 1, instr: 16, rdata: 8 }, { pc: 12, addr: 8, wdata: 8, we: 1, re: 1, halted: 1 }, (c) => {
    const instr = c.in('instr');
    const clk = c.in('clk');
    const f = c.part('FIELDS', { instr }, 'fields');
    const ctl = c.part('CONTROL', { instr }, 'control');
    const asel = c.part('MUX3B', { a: f.rs, b: f.rd, sel: ctl.useRd }, 'asel');
    const bsel = c.part('MUX3B', { a: f.rt, b: f.rd, sel: ctl.isST }, 'bsel');
    const regs = c.part('REGFILE', { waddr: f.rd, we: ctl.regWrite, raddrA: asel.out, raddrB: bsel.out, clk }, 'regs');
    const operand = c.part('BSELECT', { reg: regs.b, instr, imm8: ctl.imm8, imm6: ctl.imm6 }, 'operand');
    const alu = c.part('ALU', { a: regs.a, b: operand.out, op: ctl.aluOp }, 'alu');
    const flags = c.part('FLAGS', { zero: alu.zero, carry: alu.carry, neg: alu.neg, load: ctl.flagWrite, clk }, 'flags');
    c.connect(flags.cy, alu.pin('cin'));
    const wb = c.part('WBSELECT', { alu: alu.out, mem: c.in('rdata'), instr, wbImm: ctl.wbImm, wbMem: ctl.wbMem }, 'writeback');
    c.connect(wb.out, regs.pin('wdata'));

    const pc = c.part('REG12', { load: c.high(), clk }, 'pc');
    const inc = c.part('INC12', { a: pc.q }, 'inc');
    const branch = c.part('BRANCH', {
      flags: flags.flags, jmp: ctl.jmp, jz: ctl.jz, jnz: ctl.jnz, jc: ctl.jc, jnc: ctl.jnc, jn: ctl.jn, call: ctl.call,
    }, 'branch');
    const stack = c.part('STACK', { in: inc.out, push: ctl.call, pop: ctl.ret, clk }, 'stack');
    const next = c.part('NEXTPC', {
      pc: pc.q, inc: inc.out, target: f.addr, top: stack.top, take: branch.take, ret: ctl.ret, halt: ctl.halt,
    }, 'nextpc');
    c.connect(next.next, pc.pin('d'));

    c.out('pc', pc.q);
    c.out('addr', alu.out);
    c.out('wdata', regs.b);
    c.out('we', ctl.memWrite);
    c.out('re', ctl.memRead);
    c.out('halted', ctl.halt);
  });

  // Where the processor's blocks are drawn: data flows left to right along the
  // top, and the program counter and its helpers sit underneath.
  const places = {
    fields: [130, 0], control: [130, 160], asel: [330, 10], bsel: [330, 120], regs: [480, 40],
    flags: [480, 240], operand: [640, 190], alu: [790, 110], writeback: [940, 30],
    branch: [330, 420], stack: [500, 500], nextpc: [690, 420], pc: [880, 440],
    inc: [500, 640], 'high1': [730, 620],
  };
  for (const part of lib.get('CPU').parts) {
    if (places[part.id]) [part.x, part.y] = places[part.id];
  }

  return lib;
}

// The same library with the flip-flop inside every stored bit built from NAND
// gates. Circuits made with it need the event-driven simulator.
export function withNandFlipFlops(lib) {
  const bit = lib.get('BIT');
  return new Map(lib).set('BIT', { ...bit, parts: bit.parts.map((p) => (p.chip === 'DFF' ? { ...p, chip: 'DFF_NAND' } : p)) });
}
