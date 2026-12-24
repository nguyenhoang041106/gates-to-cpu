// The instruction set: 16-bit instructions, 8-bit data, eight registers.
export const OPS = ['ALU', 'LDI', 'ADDI', 'CMPI', 'LD', 'ST', 'JMP', 'JZ', 'JNZ', 'JC', 'JNC', 'JN', 'CALL', 'RET', 'ANDI', 'HLT'];
export const OP = Object.fromEntries(OPS.map((name, i) => [name, i]));
export const ALU_OPS = ['ADD', 'ADC', 'SUB', 'SBC', 'AND', 'OR', 'XOR', 'SHR'];

// Devices answer at these data addresses.
export const PORTS = {
  SCREEN_XY: 0xf0, SCREEN: 0xf1, KEY: 0xf2, RANDOM: 0xf3, NUM_LO: 0xf4,
  NUM_HI: 0xf5, TIMER: 0xf6, CHAR: 0xf7, FRAME: 0xf8, CLEAR: 0xf9,
};

export function fields(word) {
  const signed6 = ((word & 0x3f) ^ 0x20) - 0x20;
  return {
    op: word >>> 12, rd: (word >>> 9) & 7, rs: (word >>> 6) & 7, rt: (word >>> 3) & 7,
    funct: word & 7, imm8: word & 0xff, offset: signed6, addr: word & 0x0fff,
  };
}

export function disassemble(word) {
  const f = fields(word);
  const r = (n) => `r${n}`;
  const offset = f.offset < 0 ? ` - ${-f.offset}` : f.offset > 0 ? ` + ${f.offset}` : '';
  switch (OPS[f.op]) {
    case 'ALU':
      if (f.funct === 7) return `SHR ${r(f.rd)}, ${r(f.rs)}`;
      return `${ALU_OPS[f.funct]} ${r(f.rd)}, ${r(f.rs)}, ${r(f.rt)}`;
    case 'LDI': return `LDI ${r(f.rd)}, ${f.imm8}`;
    case 'ADDI': return `ADDI ${r(f.rd)}, ${f.imm8 > 127 ? f.imm8 - 256 : f.imm8}`;
    case 'CMPI': return `CMPI ${r(f.rd)}, ${f.imm8}`;
    case 'ANDI': return `ANDI ${r(f.rd)}, ${f.imm8}`;
    case 'LD': return `LD ${r(f.rd)}, [${r(f.rs)}${offset}]`;
    case 'ST': return `ST ${r(f.rd)}, [${r(f.rs)}${offset}]`;
    case 'RET': return 'RET';
    case 'HLT': return 'HLT';
    default: return `${OPS[f.op]} ${f.addr}`;
  }
}
