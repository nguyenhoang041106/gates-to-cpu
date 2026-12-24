import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble, AsmError } from '../src/asm/assembler.js';
import { disassemble } from '../src/cpu/isa.js';

const words = (src) => assemble(src).words;

// Each expected word was worked out by hand from the field layout in docs/isa.md.
test('encodes one instruction of every format', () => {
  assert.deepEqual(words('ADD r1, r2, r3'), [0x0298]);
  assert.deepEqual(words('SBC r7, r6, r5'), [0x0fab]);
  assert.deepEqual(words('LDI r2, 0x34'), [0x1434]);
  assert.deepEqual(words('ADDI r1, -1'), [0x22ff]);
  assert.deepEqual(words('CMPI r3, \'q\''), [0x3671]);
  assert.deepEqual(words('LD r4, [r2 + 3]'), [0x4883]);
  assert.deepEqual(words('ST r5, [KEY]'), [0x5a32]);
  assert.deepEqual(words('JMP 5'), [0x6005]);
  assert.deepEqual(words('RET'), [0xd000]);
  assert.deepEqual(words('ANDI r6, 0b01111111'), [0xec7f]);
  assert.deepEqual(words('HLT'), [0xf000]);
});

test('labels may be used before they are defined', () => {
  assert.deepEqual(words('  JZ end\nloop: JMP loop\nend: HLT'), [0x7002, 0x6001, 0xf000]);
});

test('constants, expressions and comments', () => {
  assert.deepEqual(words('.equ N, 3\nBIG = 1000\nLDI r1, N + 4 ; seven\nLDI r2, lo(BIG)\nLDI r3, hi(BIG)'), [0x1207, 0x14e8, 0x1603]);
  assert.deepEqual(words("LDI r1, ';' ; a semicolon"), [0x123b]);
});

test('short forms expand to real instructions', () => {
  assert.deepEqual(words('MOV r1, r2'), words('ADD r1, r2, r0'));
  assert.deepEqual(words('CMP r1, r2'), words('SUB r0, r1, r2'));
  assert.deepEqual(words('SHL r3'), words('ADD r3, r3, r3'));
  assert.deepEqual(words('ROL r3, r4'), words('ADC r3, r4, r4'));
  assert.deepEqual(words('INC r2'), words('ADDI r2, 1'));
  assert.deepEqual(words('SUBI r2, 5'), words('ADDI r2, -5'));
  assert.deepEqual(words('CLR r5'), words('LDI r5, 0'));
  assert.deepEqual(words('NOP'), [0x6001]);
});

test('every error is reported with its line number', () => {
  const bad = 'LDI r9, 1\nFOO r1\nLDI r1, 300\nJMP nowhere\nLD r1, [100]\nx: x: HLT';
  assert.throws(() => assemble(bad), (e) => {
    assert.ok(e instanceof AsmError);
    assert.deepEqual(e.errors.map((x) => x.line), [1, 2, 3, 4, 5, 6]);
    return true;
  });
});

test('disassembled text assembles back to the same word', () => {
  const src = 'ADD r1, r2, r3\nSHR r4, r5\nLDI r1, 200\nADDI r2, -3\nCMPI r3, 9\nANDI r1, 15\nLD r1, [r2 - 32]\nST r7, [r3 + 31]\nJMP 7\nJZ 1\nJNZ 2\nJC 3\nJNC 4\nJN 5\nCALL 4095\nRET\nHLT';
  const first = words(src);
  assert.deepEqual(words(first.map((w) => disassemble(w)).join('\n')), first);
});
