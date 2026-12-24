// A plain software model of the instruction set. It shares no logic with the gate
// circuit, so agreement between the two is evidence that both are right.
import { fields, OPS } from './isa.js';
import { Bus } from './bus.js';

export class Emulator {
  constructor(rom, bus = new Bus()) {
    this.rom = rom;
    this.bus = bus;
    this.reset();
  }

  reset() {
    this.pc = 0;
    this.regs = [0, 0, 0, 0, 0, 0, 0, 0];
    this.z = 0; this.c = 0; this.n = 0;
    this.stack = [0, 0, 0, 0, 0, 0, 0, 0];
    this.halted = false;
  }

  state() {
    return { pc: this.pc, regs: [...this.regs], flags: { z: this.z, c: this.c, n: this.n }, stack: [...this.stack] };
  }

  step() {
    const f = fields(this.rom[this.pc] || 0);
    const { regs } = this;
    let next = (this.pc + 1) & 0x0fff;
    const set = (r, value) => { if (r) regs[r] = value; };
    const flags = (value, carry) => {
      this.z = value === 0 ? 1 : 0;
      this.c = carry;
      this.n = value >= 128 ? 1 : 0;
      return value;
    };
    const add = (a, b) => flags((a + b) & 255, a + b > 255 ? 1 : 0);
    // a - b - borrow, with carry meaning "no borrow was needed"
    const sub = (a, b, borrow) => flags((a - b - borrow + 512) & 255, a - b - borrow >= 0 ? 1 : 0);
    const jump = (condition) => { if (condition) next = f.addr; };

    switch (OPS[f.op]) {
      case 'ALU': {
        const a = regs[f.rs]; const b = regs[f.rt];
        let value;
        if (f.funct === 0) value = add(a, b);
        else if (f.funct === 1) { const t = a + b + this.c; value = flags(t & 255, t > 255 ? 1 : 0); }
        else if (f.funct === 2) value = sub(a, b, 0);
        else if (f.funct === 3) value = sub(a, b, 1 - this.c);
        else if (f.funct === 4) value = flags(a & b, 0);
        else if (f.funct === 5) value = flags(a | b, 0);
        else if (f.funct === 6) value = flags(a ^ b, 0);
        else value = flags(a >> 1, a & 1);
        set(f.rd, value);
        break;
      }
      case 'LDI': set(f.rd, f.imm8); break;
      case 'ADDI': set(f.rd, add(regs[f.rd], f.imm8)); break;
      case 'CMPI': sub(regs[f.rd], f.imm8, 0); break;
      case 'ANDI': set(f.rd, flags(regs[f.rd] & f.imm8, 0)); break;
      case 'LD': set(f.rd, this.bus.read((regs[f.rs] + f.offset) & 255)); break;
      case 'ST': this.bus.write((regs[f.rs] + f.offset) & 255, regs[f.rd]); break;
      case 'JMP': jump(true); break;
      case 'JZ': jump(this.z); break;
      case 'JNZ': jump(!this.z); break;
      case 'JC': jump(this.c); break;
      case 'JNC': jump(!this.c); break;
      case 'JN': jump(this.n); break;
      case 'CALL':
        this.stack.pop();
        this.stack.unshift(next);
        next = f.addr;
        break;
      case 'RET':
        next = this.stack.shift();
        this.stack.push(0);
        break;
      default: // HLT
        this.halted = true;
        next = this.pc;
    }
    this.pc = next;
    this.bus.cycles++;
  }
}
