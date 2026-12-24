import { h } from './dom.js';
import { cpuNetlist } from '../cpu/gatecpu.js';
import { longestChain } from '../sim/depth.js';

const INSTRUCTIONS = [
  ['ADD ADC SUB SBC rd, rs, rt', 'add and subtract; ADC and SBC use the carry'],
  ['AND OR XOR rd, rs, rt', 'bit by bit'], ['SHR rd, rs', 'shift right by one'],
  ['LDI rd, n', 'load a number 0 to 255'], ['ADDI CMPI ANDI rd, n', 'add, compare, mask'],
  ['LD ST rd, [rs + n]', 'load and store, n from -32 to 31'],
  ['JMP JZ JNZ JC JNC JN label', 'jump, always or on a flag'], ['CALL label, RET', 'subroutines, eight deep'], ['HLT', 'stop'],
  ['MOV CMP TST SHL ROL INC DEC SUBI CLR NOP', 'short forms of the above'],
];
const DEVICES = [
  ['SCREEN_XY 0xF0', 'position: row × 16 + column'], ['SCREEN 0xF1', 'colour 0 to 7 at that position'], ['KEY 0xF2', 'next key, or 0'],
  ['RANDOM 0xF3', 'a pseudo-random byte'], ['NUM_LO 0xF4, NUM_HI 0xF5', 'the number display'], ['TIMER 0xF6', 'counts up every 1024 clock cycles'],
  ['CHAR 0xF7', 'print one character'], ['FRAME 0xF8', 'marks a finished picture'], ['CLEAR 0xF9', '1 clears the screen, 2 the text'],
];
const table = (rows) => h('table', {}, rows.map(([a, b]) => h('tr', {}, h('td', {}, h('code', { text: a })), h('td', { text: b }))));

export function aboutView(host) {
  const net = cpuNetlist();
  host.append(h('section', { class: 'page' },
    h('h2', { text: 'Reference' }),
    h('p', { text: `The processor is ${net.gateCount.toLocaleString('en-US')} NAND gates and ${net.dffCount} D flip-flops, simulated one by one in your browser. The flip-flop itself can be built from NAND gates, as the Memory levels show.` }),
    h('p', { text: `The longest chain of gates inside the processor is ${longestChain(net)} NAND gates. In real hardware, chains like it (and the trip through data memory on a load) would set the highest clock speed. The processor has no reset line: rebuilt with NAND flip-flops, every bit powers up as 1.` }),
    h('p', { text: 'Not built from gates: program memory (4096 instructions of 16 bits), data memory (256 bytes), the screen, keyboard, random numbers, timer and displays. Those are ordinary JavaScript. The assembler is too.' }),
    h('h3', { text: 'Instructions' }),
    h('p', { text: 'Eight 8-bit registers r0 to r7; r0 is always 0. Carry after a subtraction or compare means "no borrow": JC jumps when the first number was at least as large as the second.' }),
    table(INSTRUCTIONS),
    h('h3', { text: 'Devices' }),
    h('p', { text: 'Addresses 0 to 31 and 224 to 255 can be written directly, as in LD r1, [KEY].' }),
    table(DEVICES)));
}
