// The guided course. Every circuit level has a specification written in ordinary
// JavaScript; your circuit is simulated and compared with it.
import { define } from '../sim/chip.js';
import { standardLibrary } from '../sim/library.js';
import { flatten } from '../sim/flatten.js';
import { EventSim } from '../sim/event.js';
import { assemble, AsmError } from '../asm/assembler.js';
import { disassemble, OP } from '../cpu/isa.js';
import { GateCpu } from '../cpu/gatecpu.js';
import { Emulator } from '../cpu/emulator.js';
import { Bus } from '../cpu/bus.js';

export const library = standardLibrary();

const roll = (n) => Math.floor(Math.random() * n);
const range = (n) => Array.from({ length: n }, (_, i) => i);
const rng = (seed) => (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };

// Writes a solution with the same builder that makes the library.
const solve = (inputs, outputs, build) => {
  const scratch = new Map(library);
  const def = define(scratch, 'solution', inputs, outputs, build);
  return { parts: def.parts, wires: def.wires };
};

const widths = (list) => Object.fromEntries(list.map((p) => [p.name, p.width]));
const pins = (spec) => Object.entries(spec).map(([name, width]) => ({ name, width }));

// ---------------------------------------------------------------- circuit levels

const levels = [];
function circuit(id, chapter, title, o) {
  const inputs = pins(o.in);
  const outputs = pins(o.out);
  levels.push({
    id, chapter, title, kind: o.kind || (o.steps ? 'steps' : 'truth'),
    brief: o.brief, hint: o.hint, inputs, outputs, parts: o.parts,
    spec: o.spec, steps: o.steps, start: o.start,
    solution: solve(widths(inputs), widths(outputs), o.solution),
  });
}

circuit('not', 'Gates', 'NOT from NAND', {
  brief: 'A NAND gate gives 0 only when both inputs are 1. It is the only gate you start with: everything in this computer is made from it.\n\nBuild NOT: the output is the opposite of the input.',
  hint: 'What does NAND do when both of its inputs carry the same signal?',
  in: { a: 1 }, out: { out: 1 }, parts: ['NAND'],
  spec: ({ a }) => ({ out: a ^ 1 }),
  solution: (c) => c.out('out', c.gate('NAND', { a: c.in('a'), b: c.in('a') })),
});

circuit('and', 'Gates', 'AND', {
  brief: 'The output is 1 only when both inputs are 1.',
  hint: 'NAND means "not AND". Undo the "not".',
  in: { a: 1, b: 1 }, out: { out: 1 }, parts: ['NAND', 'NOT'],
  spec: ({ a, b }) => ({ out: a & b }),
  solution: (c) => c.out('out', c.gate('NOT', { a: c.gate('NAND', { a: c.in('a'), b: c.in('b') }) })),
});

circuit('or', 'Gates', 'OR', {
  brief: 'The output is 1 when at least one input is 1.',
  hint: '"a or b" is the same as "not both (not a) and (not b)".',
  in: { a: 1, b: 1 }, out: { out: 1 }, parts: ['NAND', 'NOT', 'AND'],
  spec: ({ a, b }) => ({ out: a | b }),
  solution: (c) => c.out('out', c.gate('NAND', { a: c.gate('NOT', { a: c.in('a') }), b: c.gate('NOT', { a: c.in('b') }) })),
});

circuit('xor', 'Gates', 'XOR: one or the other', {
  brief: 'The output is 1 when the two inputs differ. This gate is the heart of binary addition.',
  hint: 'You want "a or b" but "not both". That sentence is two gates joined by a third.',
  in: { a: 1, b: 1 }, out: { out: 1 }, parts: ['NAND', 'NOT', 'AND', 'OR'],
  spec: ({ a, b }) => ({ out: a ^ b }),
  solution: (c) => c.out('out', c.gate('AND', { a: c.gate('OR', { a: c.in('a'), b: c.in('b') }), b: c.gate('NAND', { a: c.in('a'), b: c.in('b') }) })),
});

circuit('mux', 'Gates', 'Multiplexer: a choice', {
  brief: 'A multiplexer is how hardware says "if". The output copies a when sel is 0, and b when sel is 1. The processor uses dozens of them to decide where data comes from.',
  hint: 'Let a through only when sel is 0, let b through only when sel is 1, then combine.',
  in: { a: 1, b: 1, sel: 1 }, out: { out: 1 }, parts: ['NAND', 'NOT', 'AND', 'OR'],
  spec: ({ a, b, sel }) => ({ out: sel ? b : a }),
  solution: (c) => {
    const x = c.gate('AND', { a: c.in('a'), b: c.gate('NOT', { a: c.in('sel') }) });
    const y = c.gate('AND', { a: c.in('b'), b: c.in('sel') });
    c.out('out', c.gate('OR', { a: x, b: y }));
  },
});

circuit('decoder', 'Gates', 'Decoder: one line out of four', {
  brief: 'Given a two-bit number (hi, lo), switch on exactly one of four outputs: y0 for 0, y1 for 1, y2 for 2, y3 for 3. This is how a processor turns an instruction number into "do this".',
  hint: 'Each output is an AND of hi or NOT hi with lo or NOT lo.',
  in: { lo: 1, hi: 1 }, out: { y0: 1, y1: 1, y2: 1, y3: 1 }, parts: ['NOT', 'AND'],
  spec: ({ lo, hi }) => Object.fromEntries(range(4).map((i) => [`y${i}`, lo + 2 * hi === i ? 1 : 0])),
  solution: (c) => {
    const nl = c.gate('NOT', { a: c.in('lo') }); const nh = c.gate('NOT', { a: c.in('hi') });
    c.out('y0', c.gate('AND', { a: nl, b: nh }));
    c.out('y1', c.gate('AND', { a: c.in('lo'), b: nh }));
    c.out('y2', c.gate('AND', { a: nl, b: c.in('hi') }));
    c.out('y3', c.gate('AND', { a: c.in('lo'), b: c.in('hi') }));
  },
});

circuit('half-adder', 'Arithmetic', 'Half adder', {
  brief: 'Add two bits. 1 + 1 is two, which in binary is 10: a sum bit of 0 and a carry of 1.',
  hint: 'Look at the sum column of the truth table. You built that gate already.',
  in: { a: 1, b: 1 }, out: { sum: 1, carry: 1 }, parts: ['NAND', 'NOT', 'AND', 'OR', 'XOR'],
  spec: ({ a, b }) => ({ sum: (a + b) & 1, carry: (a + b) >> 1 }),
  solution: (c) => {
    c.out('sum', c.gate('XOR', { a: c.in('a'), b: c.in('b') }));
    c.out('carry', c.gate('AND', { a: c.in('a'), b: c.in('b') }));
  },
});

circuit('full-adder', 'Arithmetic', 'Full adder', {
  brief: 'Add three bits: two numbers and the carry from the column to the right.',
  hint: 'Add a and b, then add the carry in to that sum. A carry out happens if either addition carried.',
  in: { a: 1, b: 1, cin: 1 }, out: { sum: 1, cout: 1 }, parts: ['HA', 'OR', 'XOR', 'AND'],
  spec: ({ a, b, cin }) => ({ sum: (a + b + cin) & 1, cout: (a + b + cin) >> 1 }),
  solution: (c) => {
    const x = c.part('HA', { a: c.in('a'), b: c.in('b') });
    const y = c.part('HA', { a: x.sum, b: c.in('cin') });
    c.out('sum', y.sum);
    c.out('cout', c.gate('OR', { a: x.carry, b: y.carry }));
  },
});

circuit('adder4', 'Arithmetic', 'Add four-bit numbers', {
  brief: 'Thick wires carry several bits at once; bit 0 is worth 1, bit 3 is worth 8. SPLIT4 takes a bus apart and JOIN4 puts one together.\n\nChain four full adders so that the carry ripples from bit 0 to bit 3.',
  hint: 'The first carry in is 0: an unconnected pin reads as 0. Each cout feeds the next cin.',
  in: { a: 4, b: 4 }, out: { sum: 4, cout: 1 }, parts: ['FA', 'SPLIT4', 'JOIN4', 'LOW'],
  spec: ({ a, b }) => ({ sum: (a + b) & 15, cout: (a + b) >> 4 }),
  solution: (c) => {
    const a = c.part('SPLIT4', { in: c.in('a') }); const b = c.part('SPLIT4', { in: c.in('b') });
    let carry = c.low();
    const bits = range(4).map((i) => {
      const fa = c.part('FA', { a: a[`b${i}`], b: b[`b${i}`], cin: carry });
      carry = fa.cout;
      return fa.sum;
    });
    c.out('sum', c.gate('JOIN4', { b0: bits[0], b1: bits[1], b2: bits[2], b3: bits[3] }));
    c.out('cout', carry);
  },
});

circuit('add-sub', 'Arithmetic', 'Subtract with the same adder', {
  brief: 'When sub is 1 the output must be a - b; when it is 0, a + b. In two\'s complement, -b is "flip every bit of b and add 1", so one adder does both jobs.\n\nAnswers wrap around: 2 - 3 is 15.',
  hint: 'XOR with 1 flips a bit, XOR with 0 leaves it. The carry in supplies the "add 1".',
  in: { a: 4, b: 4, sub: 1 }, out: { out: 4 }, parts: ['ADD4', 'XOR', 'XOR4', 'SPLIT4', 'JOIN4'],
  spec: ({ a, b, sub }) => ({ out: (sub ? a - b : a + b) & 15 }),
  solution: (c) => {
    const s = c.in('sub');
    const mask = c.gate('JOIN4', { b0: s, b1: s, b2: s, b3: s });
    const b = c.gate('XOR4', { a: c.in('b'), b: mask });
    c.out('out', c.part('ADD4', { a: c.in('a'), b, cin: s }).sum);
  },
});

circuit('zero', 'Arithmetic', 'Is it zero?', {
  brief: 'Output 1 when all four bits of the input are 0. "Jump if the answer was zero" depends on this circuit.',
  hint: 'First ask whether any bit is 1.',
  in: { a: 4 }, out: { zero: 1 }, parts: ['OR', 'NOT', 'SPLIT4'],
  spec: ({ a }) => ({ zero: a === 0 ? 1 : 0 }),
  solution: (c) => {
    const s = c.part('SPLIT4', { in: c.in('a') });
    const any = c.gate('OR', { a: c.gate('OR', { a: s.b0, b: s.b1 }), b: c.gate('OR', { a: s.b2, b: s.b3 }) });
    c.out('zero', c.gate('NOT', { a: any }));
  },
});

// Steps: set some inputs, then expect outputs. State carries over between steps.
const step = (set, expect = {}) => ({ set, expect });

circuit('sr-latch', 'Memory', 'The first memory: a latch', {
  brief: 'So far outputs depend only on the inputs. Now feed two NAND gates into each other and the circuit remembers.\n\nBoth inputs rest at 1. Pulse s to 0: q becomes 1 and stays. Pulse r to 0: q becomes 0 and stays. nq is always the opposite of q. (Never pull both low.)',
  hint: 'Each NAND takes one outside input and the other gate\'s output.',
  in: { s: 1, r: 1 }, out: { q: 1, nq: 1 }, parts: ['NAND'],
  steps: [
    step({ s: 0, r: 1 }, { q: 1, nq: 0 }), step({ s: 1, r: 1 }, { q: 1, nq: 0 }),
    step({ s: 1, r: 0 }, { q: 0, nq: 1 }), step({ s: 1, r: 1 }, { q: 0, nq: 1 }),
    step({ s: 0, r: 1 }, { q: 1, nq: 0 }), step({ s: 1, r: 1 }, { q: 1, nq: 0 }),
  ],
  solution: (c) => {
    const q = c.part('NAND', { a: c.in('s') });
    const nq = c.part('NAND', { a: c.in('r'), b: q.out });
    c.connect(nq.out, q.pin('b'));
    c.out('q', q.out); c.out('nq', nq.out);
  },
});

circuit('d-latch', 'Memory', 'D latch: remember this bit', {
  brief: 'While en is 1, q follows d. When en drops to 0, q keeps the last value, whatever d does.',
  hint: 'Put two NAND gates in front of your latch, so that s and r can only drop when en is 1. Feed r from the opposite of d.',
  in: { d: 1, en: 1 }, out: { q: 1 }, parts: ['NAND', 'NOT'],
  steps: [
    step({ d: 1, en: 1 }, { q: 1 }), step({ en: 0 }, { q: 1 }), step({ d: 0 }, { q: 1 }),
    step({ en: 1 }, { q: 0 }), step({ d: 1 }, { q: 1 }), step({ d: 0 }, { q: 0 }),
    step({ en: 0 }, { q: 0 }), step({ d: 1 }, { q: 0 }), step({ d: 0 }, { q: 0 }),
  ],
  solution: (c) => {
    const s = c.gate('NAND', { a: c.in('d'), b: c.in('en') });
    const r = c.gate('NAND', { a: c.gate('NOT', { a: c.in('d') }), b: c.in('en') });
    const q = c.part('NAND', { a: s });
    const nq = c.part('NAND', { a: r, b: q.out });
    c.connect(nq.out, q.pin('b'));
    c.out('q', q.out);
  },
});

function clocked(seed, count, inputs, model) {
  const rnd = rng(seed);
  const steps = [];
  let state = model.initial;
  for (let i = 0; i < count; i++) {
    const set = inputs(rnd, i);
    steps.push(step({ ...set, clk: 0 }, model.out(state)));
    state = model.next(state, set);
    steps.push(step({ clk: 1 }, model.out(state)));
  }
  return steps;
}

circuit('flip-flop', 'Memory', 'D flip-flop: act on the edge', {
  brief: 'A latch listens for as long as en is 1. A computer needs memory that listens at one instant: the moment the clock rises from 0 to 1.\n\nq takes the value of d at that instant and holds it until the next rising edge.',
  hint: 'Two latches in a row, enabled on opposite halves of the clock.',
  in: { d: 1, clk: 1 }, out: { q: 1 }, parts: ['DLATCH', 'NOT'],
  steps: (() => {
    const rnd = rng(5);
    let q = rnd(2);
    const steps = [step({ clk: 0, d: q }), step({ clk: 1 }, { q })];
    for (let i = 0; i < 24; i++) {
      steps.push(step({ clk: 0 }, { q }), step({ d: rnd(2) }, { q }));
      const d = rnd(2);
      steps.push(step({ d }, { q }));
      q = d;
      steps.push(step({ clk: 1 }, { q }), step({ d: d ^ 1 }, { q }));
    }
    return steps;
  })(),
  solution: (c) => {
    const master = c.part('DLATCH', { d: c.in('d'), en: c.gate('NOT', { a: c.in('clk') }) });
    c.out('q', c.part('DLATCH', { d: master.q, en: c.in('clk') }).q);
  },
});

circuit('register-bit', 'Memory', 'A bit that stays until told', {
  brief: 'A flip-flop takes a new value on every clock edge. Make one that only takes d when load is 1, and otherwise keeps what it has. DFF is the flip-flop you just built, as a ready-made part.',
  hint: 'A multiplexer in front chooses between the old value and the new one.',
  in: { d: 1, load: 1, clk: 1 }, out: { q: 1 }, parts: ['DFF', 'MUX', 'NOT', 'AND', 'OR'],
  steps: clocked(9, 30, (rnd) => ({ d: rnd(2), load: rnd(2) }), { initial: 0, out: (q) => ({ q }), next: (q, s) => (s.load ? s.d : q) }),
  solution: (c) => {
    const ff = c.part('DFF', { clk: c.in('clk') });
    c.connect(c.gate('MUX', { a: ff.q, b: c.in('d'), sel: c.in('load') }), ff.pin('d'));
    c.out('q', ff.q);
  },
});

circuit('counter', 'Memory', 'A counter', {
  brief: 'On every rising clock edge, add 1 to the stored number. If reset is 1 at the edge, store 0 instead. This is nearly a program counter.',
  hint: 'Register output goes into INC4; a multiplexer picks INC4 or zero; that goes back into the register. Keep load at 1.',
  in: { reset: 1, clk: 1 }, out: { out: 4 }, parts: ['REG4', 'INC4', 'MUX4B', 'HIGH', 'LOW', 'JOIN4'],
  steps: clocked(13, 50, (rnd) => ({ reset: rnd(12) === 0 ? 1 : 0 }), { initial: 0, out: (v) => ({ out: v }), next: (v, s) => (s.reset ? 0 : (v + 1) & 15) }),
  solution: (c) => {
    const reg = c.part('REG4', { load: c.high(), clk: c.in('clk') });
    const inc = c.part('INC4', { a: reg.q });
    const z = c.low();
    const zero = c.gate('JOIN4', { b0: z, b1: z, b2: z, b3: z });
    c.connect(c.gate('MUX4B', { a: inc.out, b: zero, sel: c.in('reset') }), reg.pin('d'));
    c.out('out', reg.q);
  },
});

circuit('mini-alu', 'Processor', 'A small ALU', {
  brief: 'An arithmetic and logic unit computes several answers at once and passes on the one asked for. With op = 0 give a + b, with 1 give a AND b, with 2 give a OR b, with 3 give a XOR b.',
  hint: 'Split op into its two bits. Two multiplexers choose within pairs, a third chooses the pair.',
  in: { a: 4, b: 4, op: 2 }, out: { out: 4 }, parts: ['ADD4', 'AND4', 'OR4', 'XOR4', 'MUX4B', 'SPLIT2'],
  spec: ({ a, b, op }) => ({ out: [(a + b) & 15, a & b, a | b, a ^ b][op] }),
  solution: (c) => {
    const a = c.in('a'); const b = c.in('b');
    const op = c.part('SPLIT2', { in: c.in('op') });
    const sum = c.part('ADD4', { a, b }).sum;
    const low = c.gate('MUX4B', { a: sum, b: c.gate('AND4', { a, b }), sel: op.b0 });
    const high = c.gate('MUX4B', { a: c.gate('OR4', { a, b }), b: c.gate('XOR4', { a, b }), sel: op.b0 });
    c.out('out', c.gate('MUX4B', { a: low, b: high, sel: op.b1 }));
  },
});

circuit('registers', 'Processor', 'A tiny register file', {
  brief: 'Two 8-bit registers. At a clock edge, if we is 1, store wdata in the register chosen by waddr. The output always shows the register chosen by raddr. The processor has eight of these, built the same way.',
  hint: 'Each register loads only when we is 1 and waddr points at it. A multiplexer picks the one to read.',
  in: { waddr: 1, wdata: 8, we: 1, raddr: 1, clk: 1 }, out: { rdata: 8 }, parts: ['REG8', 'MUX8B', 'AND', 'NOT'],
  steps: clocked(17, 40, (rnd) => ({ waddr: rnd(2), wdata: rnd(256), we: rnd(2), raddr: rnd(2) }), {
    initial: { r: [0, 0], raddr: 0 },
    out: () => ({}),
    next: (s, set) => ({ r: s.r.map((v, i) => (set.we && set.waddr === i ? set.wdata : v)), raddr: set.raddr }),
  }),
  solution: (c) => {
    const r0 = c.part('REG8', { d: c.in('wdata'), load: c.gate('AND', { a: c.in('we'), b: c.gate('NOT', { a: c.in('waddr') }) }), clk: c.in('clk') });
    const r1 = c.part('REG8', { d: c.in('wdata'), load: c.gate('AND', { a: c.in('we'), b: c.in('waddr') }), clk: c.in('clk') });
    c.out('rdata', c.gate('MUX8B', { a: r0.q, b: r1.q, sel: c.in('raddr') }));
  },
});
// The expected read values depend on the address, so work them out step by step.
{
  const level = levels.at(-1);
  const stored = [0, 0];
  let held = {};
  for (const s of level.steps) {
    const rising = held.clk === 0 && s.set.clk === 1;
    held = { ...held, ...s.set };
    if (rising && held.we) stored[held.waddr] = held.wdata;
    s.expect = { rdata: stored[held.raddr] };
  }
}

circuit('decode', 'Processor', 'The control unit', {
  brief: 'The top four bits of an instruction say what kind it is. Turn them into control signals:\n\nregWrite: a register is written (opcodes 0, 1, 2, 4 and 14)\nmemWrite: memory is written (opcode 5)\nmemRead: memory is read (opcode 4)\njump: the program jumps (opcodes 6 and 12)',
  hint: 'DEC4 turns the number into 16 separate lines, SPLIT16 gives you each one, and OR gates collect them.',
  in: { op: 4 }, out: { regWrite: 1, memWrite: 1, memRead: 1, jump: 1 }, parts: ['DEC4', 'SPLIT16', 'OR'],
  spec: ({ op }) => ({
    regWrite: [0, 1, 2, 4, 14].includes(op) ? 1 : 0, memWrite: op === 5 ? 1 : 0, memRead: op === 4 ? 1 : 0, jump: op === 6 || op === 12 ? 1 : 0,
  }),
  solution: (c) => {
    const lines = c.part('SPLIT16', { in: c.gate('DEC4', { a: c.in('op') }) });
    const or = (...list) => list.reduce((x, y) => c.gate('OR', { a: x, b: y }));
    c.out('regWrite', or(lines.b0, lines.b1, lines.b2, lines.b4, lines.b14));
    c.out('memWrite', lines.b5);
    c.out('memRead', lines.b4);
    c.out('jump', or(lines.b6, lines.b12));
  },
});

circuit('program-counter', 'Processor', 'The program counter', {
  brief: 'The program counter holds the address of the current instruction. At each clock edge it moves to the next one, or, if jump is 1, to target.',
  hint: 'Like the counter, but the multiplexer chooses between "plus one" and the target.',
  in: { jump: 1, target: 12, clk: 1 }, out: { pc: 12 }, parts: ['REG12', 'INC12', 'MUX12B', 'HIGH'],
  steps: clocked(19, 40, (rnd) => ({ jump: rnd(4) === 0 ? 1 : 0, target: rnd(4096) }), { initial: 0, out: (v) => ({ pc: v }), next: (v, s) => (s.jump ? s.target : (v + 1) & 4095) }),
  solution: (c) => {
    const reg = c.part('REG12', { load: c.high(), clk: c.in('clk') });
    const inc = c.part('INC12', { a: reg.q });
    c.connect(c.gate('MUX12B', { a: inc.out, b: c.in('target'), sel: c.in('jump') }), reg.pin('d'));
    c.out('pc', reg.q);
  },
});

// ---------------------------------------------------------------- processor levels

const cpu = library.get('CPU');
const DATAPATH = ['fields', 'control', 'asel', 'bsel', 'regs', 'operand', 'alu', 'flags', 'writeback'];
const partName = (end) => (end.includes('.') ? end.split('.')[0] : null);

// The datapath is the top half of the real processor: same parts, same wires.
function datapath() {
  const inside = (end) => partName(end) === null || DATAPATH.includes(partName(end));
  const wires = cpu.wires.filter(([from, to]) => inside(from) && inside(to) && !['wdata', 'we', 're', 'halted', 'addr', 'pc'].includes(to));
  return {
    parts: cpu.parts.filter((p) => DATAPATH.includes(p.id)),
    wires: [...wires, ['writeback.out', 'value'], ['alu.out', 'addr'], ['regs.b', 'wdata'], ['flags.flags', 'flags']],
  };
}

const DATAPATH_PARTS = ['FIELDS', 'CONTROL', 'MUX3B', 'REGFILE', 'BSELECT', 'ALU', 'FLAGS', 'WBSELECT'];

levels.push({
  id: 'datapath', chapter: 'Processor', title: 'The datapath', kind: 'datapath',
  brief: 'Join the control unit, the registers and the ALU so that instructions can be carried out. Outputs: value is what is being written to the register file, addr is the ALU result (used as a memory address), wdata is what a store would write, and flags shows zero, carry and negative. rdata is what memory sends back.\n\n- FIELDS cuts the instruction into its pieces.\n- CONTROL says what this instruction needs.\n- One MUX3B picks the first register to read: rs, or rd when useRd is 1. The other picks rt, or rd when isST is 1.\n- BSELECT picks the ALU\'s second input, a register or a number from the instruction.\n- WBSELECT picks what is written back.\n- FLAGS remembers zero, carry and negative, and feeds the carry back into the ALU.',
  hint: 'Work from left to right: instruction, then FIELDS and CONTROL, then REGFILE, then BSELECT, ALU and WBSELECT, and finally back into wdata. Flip-flops need clk.',
  inputs: pins({ clk: 1, instr: 16, rdata: 8 }), outputs: pins({ value: 8, addr: 8, wdata: 8, flags: 3 }), parts: DATAPATH_PARTS,
  solution: datapath(),
});

levels.push({
  id: 'cpu', chapter: 'Processor', title: 'The whole processor', kind: 'cpu',
  brief: 'The datapath is already wired. Add the part that decides which instruction comes next: a program counter (REG12), INC12, BRANCH, STACK and NEXTPC. Then connect the pins that talk to memory: pc, addr (from the ALU), wdata (register b), we, re and halted.\n\nWhen this passes, your circuit runs real programs.',
  hint: 'PC output goes to the pc pin, to INC12 and to NEXTPC. BRANCH needs the flags and the jump signals from CONTROL. CALL pushes PC + 1 on the STACK; RET pops it.',
  inputs: cpu.inputs, outputs: cpu.outputs,
  parts: [...DATAPATH_PARTS, 'REG12', 'INC12', 'BRANCH', 'STACK', 'NEXTPC', 'HIGH'],
  start: { parts: datapath().parts, wires: datapath().wires.filter(([, to]) => !['value', 'addr', 'wdata', 'flags'].includes(to)) },
  solution: { parts: cpu.parts, wires: cpu.wires },
});

// ---------------------------------------------------------------- software levels

// `random` makes further test values at check time, so that a program cannot pass
// by having the expected answers typed into it.
function software(id, title, o) {
  levels.push({ id, chapter: 'Software', title, kind: 'program', ...o });
}

// One program to turn into machine words by hand, the job of the assembler.
const TO_ENCODE = [
  ['start: LDI r1, 5'], ['LDI r2, 255'], ['ADD r3, r1, r2'], ['ST r3, [4]'],
  ['again: DEC r5'], ['JNZ again'], ['CALL sub'], ['sub: RET'],
].map(([line]) => line);
const encodeWords = assemble(TO_ENCODE.join('\n')).words;
const encodeSheet = (word) => `${TO_ENCODE.map((line, i) => `${line.padEnd(18)} = ${word(i)}`).join('\n')}\n`;

levels.push({
  id: 'asm-encode', chapter: 'Software', title: 'Be the assembler', kind: 'encode',
  brief: 'The processor only reads 16-bit numbers. An assembler turns each line of a program into one of them. Do its job for these eight lines: write each word after its "= 0x", in hexadecimal.\n\nBits 15 to 12 are the opcode. The first register goes in bits 11 to 9, the second in bits 8 to 6, the third in bits 5 to 3. A number or an address fills the low bits, and any bit left over is 0.\n\n- ADD 0 (bits 2 to 0 are 0 for ADD)\n- LDI 1, ADDI 2, both with an 8-bit number\n- ST 5: ST r3, [4] has r0 as its address register and 4 in bits 5 to 0\n- JNZ 8, CALL 12, both with a 12-bit address\n- RET 13, all other bits 0\n\nThere is no DEC in the processor: DEC r5 is written as ADDI r5, 255. A label stands for the address of its line, and the first line is address 0.',
  hint: 'LDI r1, 5 is opcode 0001, register 001, a zero, then 00000101: 0x1205.',
  starter: encodeSheet(() => '0x'),
  solution: encodeSheet((i) => `0x${encodeWords[i].toString(16).padStart(4, '0').toUpperCase()}`),
  source: TO_ENCODE,
});

const addCase = (a, b) => ({ ram: { 0: a, 1: b }, expect: { ram: { 2: (a + b) & 255 } } });
software('asm-add', 'Your first program', {
  brief: 'The processor is built. Now tell it what to do.\n\nAdd the numbers at memory addresses 0 and 1, store the result at address 2, and stop with HLT.\n\nLD r1, [0] loads, ST r1, [2] stores, ADD r3, r1, r2 adds.',
  hint: 'Four instructions and HLT: load, load, add, store.',
  starter: '; add RAM[0] and RAM[1], store the result in RAM[2]\n\nHLT\n',
  solution: 'LD r1, [0]\nLD r2, [1]\nADD r3, r1, r2\nST r3, [2]\nHLT\n',
  cases: [[3, 4], [100, 55], [200, 100], [0, 9]].map(([a, b]) => addCase(a, b)),
  random: () => addCase(roll(256), roll(256)),
});

const productCase = (a, b) => ({ ram: { 0: a, 1: b }, expect: { ram: { 2: a * b } } });
software('asm-loop', 'Multiply with a loop', {
  brief: 'There is no multiply instruction. Store RAM[0] times RAM[1] in RAM[2] by adding in a loop. Either number may be 0, and the answer is below 256.\n\nDEC r2 subtracts one and sets the zero flag; JNZ jumps while the result was not zero.',
  hint: 'Start the total at 0. Check for a zero count before the first addition.',
  starter: '; RAM[2] = RAM[0] * RAM[1]\nLD r1, [0]\nLD r2, [1]\nCLR r3\n\nloop:\n\nHLT\n',
  solution: 'LD r1, [0]\nLD r2, [1]\nCLR r3\nloop: CMPI r2, 0\nJEQ done\nADD r3, r3, r1\nDEC r2\nJMP loop\ndone: ST r3, [2]\nHLT\n',
  cases: [[3, 4], [0, 7], [7, 0], [1, 255], [15, 17], [50, 5]].map(([a, b]) => productCase(a, b)),
  random: () => { const a = roll(256); return productCase(a, roll(Math.floor(255 / Math.max(a, 1)) + 1)); },
});

const wideCase = (a, b) => ({
  ram: { 0: a & 255, 1: a >> 8, 2: b & 255, 3: b >> 8 },
  expect: { ram: { 4: (a + b) & 255, 5: ((a + b) >> 8) & 255 } },
});
software('asm-16bit', 'Numbers bigger than 255', {
  brief: 'Two 16-bit numbers are stored low byte first: one at addresses 0 and 1, one at 2 and 3. Store their sum at 4 and 5.\n\nADC adds with the carry left over from the previous ADD.',
  hint: 'ADD the low bytes first, then ADC the high bytes. Do nothing in between that changes the carry.',
  starter: '; RAM[5:4] = RAM[1:0] + RAM[3:2]\n\nHLT\n',
  solution: 'LD r1, [0]\nLD r2, [1]\nLD r3, [2]\nLD r4, [3]\nADD r5, r1, r3\nADC r6, r2, r4\nST r5, [4]\nST r6, [5]\nHLT\n',
  cases: [[0x00ff, 0x0001], [0x1234, 0x0fff], [40000, 20000], [1, 2]].map(([a, b]) => wideCase(a, b)),
  random: () => wideCase(roll(65536), roll(65536)),
});

const listCase = (list) => ({
  ram: Object.fromEntries(list.map((v, i) => [64 + i, v])),
  expect: { ram: { 0: list.reduce((a, b) => a + b) } },
});
software('asm-array', 'A list in memory', {
  brief: 'Eight numbers are stored at addresses 64 to 71. Store their sum (below 256) at address 0.\n\nA register can hold an address: LD r2, [r1] loads from wherever r1 points.',
  hint: 'Keep a pointer in one register, a total in another, and add 1 to the pointer until it reaches 72.',
  starter: '; RAM[0] = RAM[64] + ... + RAM[71]\n\nHLT\n',
  solution: 'LDI r1, 64\nCLR r3\nloop: LD r2, [r1]\nADD r3, r3, r2\nINC r1\nCMPI r1, 72\nJNE loop\nST r3, [0]\nHLT\n',
  cases: [[1, 2, 3, 4, 5, 6, 7, 8], [30, 30, 30, 30, 30, 30, 30, 30], [0, 0, 0, 0, 0, 0, 0, 9]].map(listCase),
  random: () => listCase(Array.from({ length: 8 }, () => roll(32))),
});

const tenCase = (list) => ({
  ram: Object.fromEntries(list.map((v, i) => [i, v])),
  expect: { ram: Object.fromEntries(list.map((v, i) => [i, v * 10])) },
});
software('asm-call', 'Subroutines', {
  brief: 'Write a subroutine that multiplies r1 by 10, then use it on each of the values at addresses 0, 1 and 2, storing each result back where it came from. Results are below 256.\n\nCALL jumps and remembers where it came from; RET goes back.',
  hint: 'x * 10 = x * 8 + x * 2, and SHL doubles. Put the subroutine after HLT.',
  starter: '; multiply RAM[0], RAM[1] and RAM[2] by 10\n\nHLT\n\ntimes10:\n\nRET\n',
  solution: 'LD r1, [0]\nCALL times10\nST r1, [0]\nLD r1, [1]\nCALL times10\nST r1, [1]\nLD r1, [2]\nCALL times10\nST r1, [2]\nHLT\ntimes10: SHL r2, r1\nSHL r3, r2\nSHL r3\nADD r1, r2, r3\nRET\n',
  cases: [[1, 2, 3], [25, 0, 10], [7, 13, 24]].map(tenCase),
  random: () => tenCase([roll(26), roll(26), roll(26)]),
  calls: 3,
});

const echoCase = (keys) => ({ keys, expect: { text: keys.slice(0, -1).toUpperCase() } });
software('asm-keys', 'Talk to the keyboard', {
  brief: 'Devices look like memory. Reading KEY gives the next key pressed, or 0 if there is none. Writing CHAR prints a character.\n\nPrint every key in capital letters (the keys are all small letters) until the key is a full stop, then halt.',
  hint: 'Wait while KEY gives 0. A capital letter is 32 less than the small one.',
  starter: '; echo keys in capitals until "."\nwait:\n    LD r1, [KEY]\n\n    HLT\n',
  solution: 'wait: LD r1, [KEY]\nCMPI r1, 0\nJEQ wait\nCMPI r1, \'.\'\nJEQ done\nSUBI r1, 32\nST r1, [CHAR]\nJMP wait\ndone: HLT\n',
  cases: ['hello.', 'gates.', '.'].map(echoCase),
  random: () => echoCase(`${Array.from({ length: 1 + roll(8) }, () => String.fromCharCode(97 + roll(26))).join('')}.`),
});

software('asm-screen', 'Draw on the screen', {
  brief: 'The screen is 16 by 16. Write a position to SCREEN_XY (row times 16, plus column), then a colour 1 to 7 to SCREEN.\n\nDraw a diagonal line in colour 2 from the top left corner to the bottom right.',
  hint: 'Going one row down and one column right adds 17 to the position.',
  starter: '; draw a diagonal line\n\nHLT\n',
  solution: 'CLR r1\nLDI r2, 2\nloop: ST r1, [SCREEN_XY]\nST r2, [SCREEN]\nCMPI r1, 255\nJEQ done\nADDI r1, 17\nJMP loop\ndone: HLT\n',
  cases: [{ expect: { screen: Object.fromEntries(range(256).map((i) => [i, i % 17 === 0 ? 2 : 0])) } }],
});

export const LEVELS = levels;

// ---------------------------------------------------------------- checking

const fail = (message) => ({ pass: false, message });
const pass = (message) => ({ pass: true, message });
const show = (values) => Object.entries(values).map(([k, v]) => `${k}=${v}`).join(' ');

// Turns a drawn circuit into a netlist, refusing parts the level does not offer.
export function build(level, drawn) {
  const offered = new Set([...level.parts, 'NAND']);
  for (const part of drawn.parts) {
    if (!offered.has(part.chip)) throw new Error(`${part.chip} is not available in this level`);
  }
  const def = { name: 'your circuit', inputs: level.inputs, outputs: level.outputs, parts: drawn.parts, wires: drawn.wires };
  return flatten(library, def);
}

function unconnected(level, drawn) {
  return level.outputs.filter((o) => !drawn.wires.some(([, to]) => to === o.name || to.startsWith(`${o.name}[`))).map((o) => o.name);
}

function truthRows(level) {
  const total = level.inputs.reduce((n, p) => n + p.width, 0);
  const row = (bits) => {
    let shift = 0;
    return Object.fromEntries(level.inputs.map((p) => {
      const value = Math.floor(bits / 2 ** shift) % 2 ** p.width;
      shift += p.width;
      return [p.name, value];
    }));
  };
  return range(2 ** total).map(row);
}

function compare(sim, expected) {
  for (const [name, want] of Object.entries(expected)) {
    const got = sim.get(name);
    if (got !== want) return `${name} should be ${want}, got ${got}`;
  }
  return null;
}

export function checkCircuit(level, drawn) {
  let net;
  try {
    net = build(level, drawn);
  } catch (e) {
    return fail(e.message);
  }
  const missing = unconnected(level, drawn);
  if (missing.length) return fail(`Nothing is connected to ${missing.join(', ')}.`);
  const sim = new EventSim(net);
  if (level.kind === 'cpu') return checkProcessor(sim);
  if (level.kind === 'datapath') return checkDatapath(sim);

  const set = (values) => {
    for (const [name, value] of Object.entries(values)) sim.set(name, value);
    return sim.eval().stable;
  };
  if (level.kind === 'truth') {
    const rows = truthRows(level);
    for (const inputs of rows) {
      if (!set(inputs)) return fail(`With ${show(inputs)} the circuit never settles: it is chasing its own tail.`);
      const wrong = compare(sim, level.spec(inputs));
      if (wrong) return fail(`With ${show(inputs)}: ${wrong}.`);
    }
    return pass(`All ${rows.length} input combinations are correct.`);
  }
  const held = {};
  for (const [i, s] of level.steps.entries()) {
    // One input at a time, so that the order of changes is well defined.
    for (const [name, value] of Object.entries(s.set)) {
      if (name === 'clk') continue;
      held[name] = value;
      if (!set({ [name]: value })) return fail(`Step ${i + 1}: the circuit never settles.`);
    }
    if ('clk' in s.set) {
      held.clk = s.set.clk;
      if (!set({ clk: s.set.clk })) return fail(`Step ${i + 1}: the circuit never settles.`);
    }
    const wrong = compare(sim, s.expect);
    if (wrong) return fail(`Step ${i + 1} (${show(held)}): ${wrong}.`);
  }
  return pass(`All ${level.steps.length} steps are correct.`);
}

const TEST_PROGRAMS = [
  'LDI r1, 7\nLDI r2, 250\nADD r3, r1, r2\nADC r4, r0, r0\nSUB r5, r1, r2\nSBC r6, r2, r0\nAND r3, r1, r2\nOR r4, r1, r2\nXOR r5, r1, r2\nSHR r6, r2\nADDI r1, -8\nCMPI r2, 250\nANDI r2, 15\nHLT',
  'LDI r1, 5\nCLR r2\nloop: CALL add\nDEC r1\nJNZ loop\nST r2, [3]\nLD r7, [3]\nCMPI r7, 15\nJEQ good\nHLT\ngood: LDI r3, 1\nSUBI r3, 2\nJN negative\nHLT\nnegative: ADD r4, r7, r7\nJC bad\nJNC fine\nbad: HLT\nfine: LDI r5, 255\nINC r5\nJC last\nHLT\nlast: JMP end\nLDI r6, 9\nend: ST r7, [r4 - 2]\nHLT\nadd: CALL deeper\nRET\ndeeper: ADD r2, r2, r1\nRET',
  // A 16-bit addition and subtraction: the answers are wrong unless the carry comes back into the ALU.
  'LDI r1, 200\nLDI r2, 100\nADD r3, r1, r2\nADC r4, r0, r0\nST r3, [0]\nST r4, [1]\nSUB r5, r2, r1\nSBC r6, r4, r0\nST r5, [2]\nST r6, [3]\nHLT',
];

// Random instruction words reach wiring mistakes that a tidy program would miss.
function randomWords(seed, length, allowed) {
  const rnd = rng(seed);
  return range(length).map(() => (allowed[rnd(allowed.length)] << 12) | rnd(4096));
}
const NO_HALT = range(15);

function checkProcessor(sim) {
  let cycles = 0;
  const programs = [
    ...TEST_PROGRAMS.map((source, i) => ({ name: `Test program ${i + 1}`, rom: assemble(source).words, limit: 400 })),
    ...[1, 2, 3].map((n) => ({ name: `Random program ${n}`, rom: randomWords(100 + n, 4096, NO_HALT), limit: 250 })),
  ];
  for (const { name, rom, limit } of programs) {
    const model = new Emulator(rom, new Bus());
    const memory = new Bus();
    let write = null;
    const modelWrite = model.bus.write.bind(model.bus);
    model.bus.write = (addr, value) => { write = [addr, value]; modelWrite(addr, value); };
    sim.reset();
    let after = 3; // cycles to watch once the program has halted
    for (let i = 0; i < limit && after > 0; i++) {
      const at = `${name}, cycle ${i + 1} (instruction at address ${model.pc})`;
      sim.set('clk', 0); sim.set('instr', rom[model.pc] || 0);
      if (!sim.eval().stable) return fail(`${at}: the circuit never settles.`);
      if (sim.get('pc') !== model.pc) return fail(`${at}: pc should be ${model.pc}, got ${sim.get('pc')}.`);
      if (sim.get('re')) { sim.set('rdata', memory.read(sim.get('addr'))); sim.eval(); }
      write = null;
      const reads = (rom[model.pc] || 0) >>> 12 === 4;
      model.step();
      if (sim.get('re') !== (reads ? 1 : 0)) return fail(`${at}: re should be ${reads ? 1 : 0}.`);
      if (sim.get('we') !== (write ? 1 : 0)) return fail(`${at}: we should be ${write ? 1 : 0}.`);
      if (write) {
        if (sim.get('addr') !== write[0] || sim.get('wdata') !== write[1]) {
          return fail(`${at}: should write ${write[1]} to address ${write[0]}, but writes ${sim.get('wdata')} to ${sim.get('addr')}.`);
        }
        memory.write(write[0], write[1]);
      }
      if (sim.get('halted') !== (model.halted ? 1 : 0)) return fail(`${at}: halted should be ${model.halted ? 1 : 0}.`);
      if (model.halted) after--;
      sim.set('clk', 1); sim.eval();
      cycles++;
    }
  }
  return pass(`Your processor behaved like the emulator for ${cycles} clock cycles.`);
}

function checkDatapath(sim) {
  // Every instruction kind that does not change the program counter.
  const directed = assemble(TEST_PROGRAMS[0].replace(/\nHLT$/, '')).words;
  const rom = [...directed, ...randomWords(7, 250, [0, 0, 0, 1, 2, 3, 4, 5, 14])];
  const model = new Emulator(rom, new Bus());
  const rdata = rng(23);
  let loaded = 0; let stored = null;
  model.bus.read = () => loaded;
  model.bus.write = (addr, value) => { stored = [addr, value]; };
  sim.reset();
  for (const [i, word] of rom.entries()) {
    loaded = rdata(256); stored = null;
    model.pc = i;
    sim.set('clk', 0); sim.set('instr', word); sim.set('rdata', loaded);
    if (!sim.eval().stable) return fail('The circuit never settles.');
    const at = `Instruction ${i + 1} (${disassemble(word)})`;
    const flags = model.z + 2 * model.c + 4 * model.n;
    if (sim.get('flags') !== flags) return fail(`${at}: flags should be ${flags}, got ${sim.get('flags')}.`);
    const regsBefore = [...model.regs];
    model.step();
    const rd = (word >>> 9) & 7;
    const op = word >>> 12;
    if ([0, 1, 2, 4, 14].includes(op) && rd && sim.get('value') !== model.regs[rd]) {
      return fail(`${at}: value should be ${model.regs[rd]}, got ${sim.get('value')}.`);
    }
    // A load reads from the address the ALU works out.
    const address = (regsBefore[(word >>> 6) & 7] + (((word & 0x3f) ^ 0x20) - 0x20)) & 255;
    if (op === 4 && sim.get('addr') !== address) {
      return fail(`${at}: should read from address ${address}, but addr is ${sim.get('addr')}.`);
    }
    if (op === 5 && (sim.get('addr') !== stored[0] || sim.get('wdata') !== stored[1])) {
      return fail(`${at}: should store ${stored[1]} at address ${stored[0]}; wdata is ${sim.get('wdata')} and addr is ${sim.get('addr')}.`);
    }
    sim.set('clk', 1); sim.eval();
  }
  return pass(`${rom.length} instructions behaved correctly.`);
}

const MAX_CYCLES = 20000;
const KEY_GAP = 200; // clock cycles between typed keys

export function checkProgram(level, source) {
  let words;
  try {
    words = assemble(source).words;
  } catch (e) {
    if (e instanceof AsmError) return fail(e.message);
    throw e;
  }
  const tests = [...level.cases, ...(level.random ? Array.from({ length: 3 }, level.random) : [])];
  for (const test of tests) {
    const bus = new Bus();
    for (const [addr, value] of Object.entries(test.ram || {})) bus.ram[addr] = value;
    // Keys arrive one at a time, some while after the last one was taken, as from a
    // person typing. A program that does not wait for them sees zeros.
    const typing = [...(test.keys || '')];
    let quiet = 0;
    const machine = new GateCpu(words, bus);
    const calls = new Map(); // times each address was called
    let returns = 0;
    for (let i = 0; i < MAX_CYCLES && !machine.halted; i++) {
      quiet = bus.keys.length ? 0 : quiet + 1;
      if (typing.length && quiet >= KEY_GAP) bus.pressKey(typing.shift().charCodeAt(0));
      const word = words[machine.state().pc] || 0;
      if ((word >>> 12) === OP.CALL) calls.set(word & 0xfff, (calls.get(word & 0xfff) || 0) + 1);
      if ((word >>> 12) === OP.RET) returns++;
      machine.step();
    }
    const given = test.ram ? `With ${Object.entries(test.ram).map(([a, v]) => `RAM[${a}]=${v}`).join(' ')}` : test.keys ? `With the keys "${test.keys}"` : 'After running';
    if (!machine.halted) return fail(`${given}: the program did not reach HLT within ${MAX_CYCLES} cycles.`);
    const { ram, text, screen } = test.expect;
    for (const [addr, want] of Object.entries(ram || {})) {
      if (bus.ram[addr] !== want) return fail(`${given}: RAM[${addr}] should be ${want}, got ${bus.ram[addr]}.`);
    }
    if (text !== undefined && bus.text !== text) return fail(`${given}: should print "${text}", printed "${bus.text.slice(0, 40)}".`);
    for (const [at, want] of Object.entries(screen || {})) {
      if (bus.screen[at] !== want) return fail(`Pixel row ${at >> 4}, column ${at & 15} should be colour ${want}, got ${bus.screen[at]}.`);
    }
    const most = Math.max(0, ...calls.values());
    if (level.calls && (most < level.calls || returns < level.calls)) {
      return fail(`The answers are right, but one subroutine should do the work: CALL it for each of the ${level.calls} values and come back with RET.`);
    }
  }
  return pass(`Passed ${tests.length} test${tests.length === 1 ? '' : 's'} on the gate-level processor.`);
}

// Which part of a hand-made word differs from the right one.
function wrongPart(got, want) {
  if ((got >>> 12) !== (want >>> 12)) return 'The opcode (bits 15 to 12) is wrong.';
  if (((got ^ want) & 0x0e00) && ![OP.JNZ, OP.CALL].includes(want >>> 12)) return 'Look at bits 11 to 9.';
  return 'The opcode is right; look at the lower bits.';
}

export function checkEncoding(level, attempt) {
  // Only lines of the sheet count: notes around them and comments are ignored.
  const plain = (text) => text.replace(/\s+/g, '').toLowerCase();
  const answers = new Map(attempt.split('\n').map((line) => line.split(';')[0]).filter((line) => line.includes('='))
    .map((line) => [plain(line.slice(0, line.indexOf('='))), plain(line.slice(line.indexOf('=') + 1))]));
  for (const [i, line] of level.source.entries()) {
    const text = answers.get(plain(line)) || '';
    const at = `Line ${i + 1} (${line})`;
    const m = /^(?:0x)?([0-9a-f]{1,4})$/i.exec(text);
    if (!m) return fail(`${at}: write the word as up to four hexadecimal digits after "= 0x".`);
    const got = parseInt(m[1], 16);
    if (got !== encodeWords[i]) return fail(`${at}: 0x${m[1]} is not right. ${wrongPart(got, encodeWords[i])}`);
  }
  return pass('All eight words match what the assembler produces.');
}

export function check(level, attempt) {
  if (level.kind === 'program') return checkProgram(level, attempt);
  return level.kind === 'encode' ? checkEncoding(level, attempt) : checkCircuit(level, attempt);
}
