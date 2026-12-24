// Defects found by an independent review, each held down by a test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, library, check } from '../src/levels/levels.js';
import { assemble, AsmError } from '../src/asm/assembler.js';
import { usableCircuit } from '../src/ui/circuit.js';
import { Emulator } from '../src/cpu/emulator.js';
import { Bus } from '../src/cpu/bus.js';
import { program, runUntil } from './helpers.js';
import { WORKBENCH } from '../src/ui/bench.js';

const level = (id) => LEVELS.find((l) => l.id === id);
const rewire = (circuit, to, from) => ({ parts: circuit.parts, wires: circuit.wires.map((w) => (w[1] === to ? [from, to] : w)) });

test('the datapath level notices a wrong address on a load', () => {
  const datapath = level('datapath');
  for (const [to, from] of [['operand.imm6', 'control.memWrite'], ['addr', 'writeback.out']]) {
    assert.equal(check(datapath, rewire(datapath.solution, to, from)).pass, false, `${to} driven by ${from}`);
  }
});

test('a label or constant may not take the name of a device', () => {
  for (const source of ['ST r1, [CLEAR]\nCLEAR: HLT', 'KEY = 5\nHLT', '.equ CHAR, 3\nHLT']) {
    assert.throws(() => assemble(source), (e) => e instanceof AsmError && /device/.test(e.message), source);
  }
});

test('hostile source text gives an error message, not a crash', () => {
  assert.throws(() => assemble(`LDI r1, ${'('.repeat(100000)}1`), AsmError);
  assert.throws(() => assemble(`LDI r1, ${'-'.repeat(100000)}1`), AsmError);
  assert.throws(() => assemble('JMP3'), AsmError);
});

test('fixed answers typed in do not pass the program levels', () => {
  const echo = level('asm-keys');
  const hardCoded = ['wait: LD r1, [KEY]', 'CMPI r1, 0', 'JEQ wait',
    "CMPI r1, 'h'", 'JEQ a', "CMPI r1, 'g'", 'JEQ b', 'HLT',
    ...[['a', 'HELLO'], ['b', 'GATES']].flatMap(([label, word]) => [`${label}:`, ...[...word].flatMap((c) => [`LDI r2, '${c}'`, 'ST r2, [CHAR]']), 'HLT'])].join('\n');
  assert.equal(check(echo, hardCoded).pass, false);
});

test('the subroutine level needs the subroutine to be called', () => {
  const inline = [0, 1, 2].map((i) => `LD r1, [${i}]\nSHL r2, r1\nSHL r3, r2\nSHL r3\nADD r1, r2, r3\nST r1, [${i}]`).join('\n') + '\nHLT';
  const outcome = check(level('asm-call'), inline);
  assert.equal(outcome.pass, false);
  assert.match(outcome.message, /CALL/);
});

test('every program level still accepts its solution, many times over', () => {
  for (const l of LEVELS.filter((x) => x.kind === 'program')) {
    for (let i = 0; i < 15; i++) assert.deepEqual(check(l, l.solution).pass, true, `${l.id}: ${check(l, l.solution).message}`);
  }
});

// Words worked out by hand from the encoding table in docs/isa.md.
const HAND = [0x1205, 0x14ff, 0x0650, 0x5604, 0x2aff, 0x8004, 0xc007, 0xd000];

test('the assembling level accepts words worked out by hand, and nothing else', () => {
  const encode = level('asm-encode');
  const answer = (words) => { let i = 0; return encode.starter.replace(/= 0x$/gm, () => `= 0x${words[i++].toString(16)}`); };
  assert.equal(check(encode, answer(HAND)).pass, true, check(encode, answer(HAND)).message);
  assert.equal(check(encode, encode.solution).pass, true);
  assert.equal(check(encode, encode.starter).pass, false);
  for (let i = 0; i < HAND.length; i++) {
    const wrong = [...HAND];
    wrong[i] ^= 1;
    const outcome = check(encode, answer(wrong));
    assert.equal(outcome.pass, false, `line ${i + 1}`);
    assert.match(outcome.message, new RegExp(`Line ${i + 1}\\b`));
  }
});

test('a saved drawing that no longer makes sense is rejected', () => {
  const inputs = [{ name: 'a', width: 1 }];
  const outputs = [{ name: 'out', width: 1 }];
  const good = { parts: [{ id: 'n1', chip: 'NAND', x: 1, y: 2 }], wires: [['a', 'n1.a'], ['n1.out', 'out']] };
  assert.equal(usableCircuit(library, inputs, outputs, good), true);
  for (const bad of [null, 7, 'x', {}, { parts: 3, wires: [] }, { parts: [{ id: 'z', chip: 'GONE' }], wires: [] },
    { parts: [], wires: [['nope', 'out']] }, { parts: [], wires: [['a', 'n9.a']] }, { parts: [null], wires: [] }, { parts: [], wires: [7] }]) {
    assert.equal(usableCircuit(library, inputs, outputs, bad), false, JSON.stringify(bad));
  }
});

test('every pin of every workbench part can be connected to something', () => {
  const parts = WORKBENCH.parts.map((name) => library.get(name));
  const sources = new Set([...WORKBENCH.inputs, ...parts.flatMap((p) => p.outputs)].map((p) => p.width));
  const sinks = new Set([...WORKBENCH.outputs, ...parts.flatMap((p) => p.inputs)].map((p) => p.width));
  for (const part of parts) {
    for (const p of part.inputs) assert.ok(sources.has(p.width), `${part.name}.${p.name}: nothing gives ${p.width} bits`);
    for (const p of part.outputs) assert.ok(sinks.has(p.width), `${part.name}.${p.name}: nothing takes ${p.width} bits`);
  }
});

// ---------------------------------------------------------------- second review

const lines = (...list) => list.join('\n');

test('bounce acts on the newest key, so a held key cannot pile up', () => {
  const cpu = new Emulator(program('bounce'), new Bus());
  const paddle = () => [...cpu.bus.screen.slice(240)].indexOf(1);
  const move = () => { const before = cpu.bus.frames; runUntil(cpu, () => cpu.bus.frames > before, 400000); };
  move();
  cpu.bus.pressKey(32);
  for (const k of 'aaaaaaaaaaad') cpu.bus.pressKey(k.charCodeAt(0));
  move();
  assert.equal(paddle(), 7);
  assert.equal(cpu.bus.keys.length, 0);
});

test('the keyboard level needs a program that waits for each key', () => {
  const noWait = lines('loop: LD r1, [KEY]', "CMPI r1, '.'", 'JEQ done', 'SUBI r1, 32', 'ST r1, [CHAR]', 'JMP loop', 'done: HLT');
  assert.equal(check(level('asm-keys'), noWait).pass, false);
});

const TIMES10 = ['times10: SHL r2, r1', 'SHL r3, r2', 'SHL r3', 'ADD r1, r2, r3', 'RET'];

test('calls that never come back do not count as using a subroutine', () => {
  const inline = [0, 1, 2].map((i) => `LD r1, [${i}]\nSHL r2, r1\nSHL r3, r2\nSHL r3\nADD r1, r2, r3\nST r1, [${i}]`);
  const outcome = check(level('asm-call'), lines('CALL a', 'a: CALL b', 'b: CALL c', 'c:', ...inline, 'HLT'));
  assert.equal(outcome.pass, false);
  assert.match(outcome.message, /CALL/);
  const loop = lines('CLR r4', 'loop: LD r1, [r4]', 'CALL times10', 'ST r1, [r4]', 'INC r4', 'CMPI r4, 3', 'JNE loop', 'HLT', ...TIMES10);
  assert.equal(check(level('asm-call'), loop).pass, true, 'one CALL in a loop is a fine answer');
});

test('hand assembly accepts spaces, comments and working notes', () => {
  const encode = level('asm-encode');
  let i = 0;
  const written = encode.starter.replace(/= 0x$/gm, () => {
    const hexed = HAND[i++].toString(16).padStart(4, '0');
    return `= 0x${hexed.slice(0, 2)} ${hexed.slice(2)}   ; word ${i} = done`;
  });
  const outcome = check(encode, `opcode LDI = 1\n; notes: rd = 1\n${written}`);
  assert.equal(outcome.pass, true, outcome.message);
});

test('a saved drawing with impossible positions is rejected', () => {
  const pin = (name) => [{ name, width: 1 }];
  for (const [x, y] of [['q', 0], [0, NaN], [null, 0], [Infinity, 0]]) {
    assert.equal(usableCircuit(library, pin('a'), pin('out'), { parts: [{ id: 'n', chip: 'NAND', x, y }], wires: [] }), false, `${x},${y}`);
  }
});
