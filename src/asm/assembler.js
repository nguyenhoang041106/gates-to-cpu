// Two-pass assembler. Pass one finds the address of every label; pass two turns
// each line into a 16-bit word.
import { OP, ALU_OPS, PORTS } from '../cpu/isa.js';

export const ROM_SIZE = 4096;

export class AsmError extends Error {
  constructor(errors) {
    super(errors.map((e) => `line ${e.line}: ${e.message}`).join('\n'));
    this.errors = errors;
  }
}

class LineError extends Error {}
const fail = (message) => { throw new LineError(message); };

const BRANCHES = { JMP: 'JMP', JZ: 'JZ', JNZ: 'JNZ', JC: 'JC', JNC: 'JNC', JN: 'JN', CALL: 'CALL', JEQ: 'JZ', JNE: 'JNZ', JHS: 'JC', JLO: 'JNC', JMI: 'JN' };

function stripComment(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\'') quoted = !quoted;
    else if (line[i] === ';' && !quoted) return line.slice(0, i);
  }
  return line;
}

const TOKEN = /\s*(0x[0-9a-fA-F]+|0b[01]+|\d+|'(?:\\n|.)'|[A-Za-z_]\w*|[-+()])/y;

// A limit that also keeps deeply nested brackets from exhausting the call stack.
const MAX_TOKENS = 200;

// Sums and differences of numbers, characters and names, plus lo() and hi().
export function evaluate(text, symbols) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  const source = text.trim();
  while (TOKEN.lastIndex < source.length) {
    const m = TOKEN.exec(source);
    if (!m) fail(`cannot read "${text.trim()}"`);
    tokens.push(m[1]);
  }
  if (tokens.length > MAX_TOKENS) fail('this expression is too long');
  let pos = 0;
  const term = () => {
    const t = tokens[pos++];
    if (t === undefined) fail('a value is missing');
    if (t === '-') return -term();
    if (t === '+') return term();
    if (t === '(') return group();
    if (/^\d|^0[xb]/.test(t)) return Number(t);
    if (t[0] === '\'') return t === '\'\\n\'' ? 10 : t.charCodeAt(1);
    if ((t === 'lo' || t === 'hi') && tokens[pos] === '(') {
      pos++;
      const v = group();
      return t === 'lo' ? v & 255 : (v >> 8) & 255;
    }
    if (symbols.has(t)) return symbols.get(t);
    return fail(`unknown name "${t}"`);
  };
  const sum = () => {
    let value = term();
    while (tokens[pos] === '+' || tokens[pos] === '-') value = tokens[pos++] === '+' ? value + term() : value - term();
    return value;
  };
  const group = () => {
    const v = sum();
    if (tokens[pos++] !== ')') fail('")" is missing');
    return v;
  };
  const value = sum();
  if (pos !== tokens.length) fail(`cannot read "${text.trim()}"`);
  return value;
}

function register(text) {
  const m = /^[rR]([0-7])$/.exec(text || '');
  if (!m) fail(`"${text ?? ''}" is not a register (r0 to r7)`);
  return Number(m[1]);
}

function byte(text, symbols) {
  const v = evaluate(text, symbols);
  if (v < -128 || v > 255) fail(`${v} does not fit in 8 bits`);
  return v & 255;
}

// [r2 + 3], [r2], or an absolute address that r0 plus a 6-bit offset can reach.
function address(text, symbols) {
  const m = /^\[(.*)\]$/.exec(text || '');
  if (!m) fail('expected an address in square brackets');
  const inner = m[1].trim();
  const based = /^[rR]([0-7])\s*(?:([+-].*))?$/.exec(inner);
  if (based) {
    const offset = based[2] ? evaluate(based[2], symbols) : 0;
    if (offset < -32 || offset > 31) fail(`offset ${offset} is outside -32..31`);
    return { base: Number(based[1]), offset };
  }
  const value = evaluate(inner, symbols);
  if (value >= 0 && value <= 31) return { base: 0, offset: value };
  if (value >= 0xe0 && value <= 0xff) return { base: 0, offset: value - 256 };
  if (value >= -32 && value < 0) return { base: 0, offset: value };
  return fail(`address ${value} needs a register: only 0..31 and 224..255 can be written directly`);
}

const rtype = (funct, rd, rs, rt) => (rd << 9) | (rs << 6) | (rt << 3) | funct;
const imm = (op, rd, value) => (OP[op] << 12) | (rd << 9) | value;

function encode(mnemonic, args, symbols, pc) {
  const need = (...counts) => {
    if (!counts.includes(args.length)) fail(`${mnemonic} takes ${counts.join(' or ')} operand${counts.join('') === '1' ? '' : 's'}`);
  };
  if (BRANCHES[mnemonic]) {
    need(1);
    const target = evaluate(args[0], symbols);
    if (target < 0 || target >= ROM_SIZE) fail(`jump target ${target} is outside the program memory`);
    return (OP[BRANCHES[mnemonic]] << 12) | target;
  }
  const alu = ALU_OPS.indexOf(mnemonic);
  if (mnemonic === 'SHR') {
    need(1, 2);
    const rd = register(args[0]);
    return rtype(7, rd, args.length === 2 ? register(args[1]) : rd, 0);
  }
  if (alu >= 0) {
    need(3);
    return rtype(alu, register(args[0]), register(args[1]), register(args[2]));
  }
  switch (mnemonic) {
    case 'LDI': case 'ADDI': case 'CMPI': case 'ANDI':
      need(2);
      return imm(mnemonic, register(args[0]), byte(args[1], symbols));
    case 'SUBI': need(2); return imm('ADDI', register(args[0]), (-byte(args[1], symbols)) & 255);
    case 'INC': need(1); return imm('ADDI', register(args[0]), 1);
    case 'DEC': need(1); return imm('ADDI', register(args[0]), 255);
    case 'CLR': need(1); return imm('LDI', register(args[0]), 0);
    case 'MOV': need(2); return rtype(0, register(args[0]), register(args[1]), 0);
    case 'CMP': need(2); return rtype(2, 0, register(args[0]), register(args[1]));
    case 'TST': need(1); return rtype(0, 0, register(args[0]), 0);
    case 'SHL': case 'ROL': {
      need(1, 2);
      const rd = register(args[0]);
      const rs = args.length === 2 ? register(args[1]) : rd;
      return rtype(mnemonic === 'SHL' ? 0 : 1, rd, rs, rs);
    }
    case 'LD': case 'ST': {
      need(2);
      const where = address(args[1], symbols);
      return (OP[mnemonic] << 12) | (register(args[0]) << 9) | (where.base << 6) | (where.offset & 0x3f);
    }
    case 'RET': need(0); return OP.RET << 12;
    case 'HLT': need(0); return OP.HLT << 12;
    case 'NOP': need(0); return (OP.JMP << 12) | ((pc + 1) % ROM_SIZE);
    default: return fail(`unknown instruction "${mnemonic}"`);
  }
}

export function assemble(source) {
  const symbols = new Map(Object.entries(PORTS));
  const errors = [];
  const items = []; // instructions in program order
  const constants = [];
  const defined = new Set();
  const defineName = (name, value) => {
    if (Object.hasOwn(PORTS, name)) fail(`"${name}" is the name of a device`);
    if (defined.has(name)) fail(`"${name}" is defined twice`);
    if (/^([rR][0-7]|lo|hi)$/.test(name)) fail(`"${name}" cannot be used as a name`);
    defined.add(name);
    symbols.set(name, value);
  };
  const guard = (line, work) => {
    try {
      work();
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      errors.push({ line, message: e.message });
    }
  };

  source.split('\n').forEach((raw, i) => {
    const line = i + 1;
    guard(line, () => {
      let text = stripComment(raw).trim();
      let label;
      while ((label = /^([A-Za-z_]\w*):/.exec(text))) {
        defineName(label[1], items.length);
        text = text.slice(label[0].length).trim();
      }
      if (!text) return;
      const constant = /^(?:\.equ\s+([A-Za-z_]\w*)\s*,|([A-Za-z_]\w*)\s*=)(.*)$/.exec(text);
      if (constant) {
        constants.push({ line, name: constant[1] || constant[2], text: constant[3] });
        return;
      }
      const m = /^([A-Za-z]+)(?:\s+(.*))?$/.exec(text);
      if (!m) fail(`cannot read "${text}"`);
      // Split on commas, but keep a quoted comma together.
      const args = m[2] ? m[2].match(/(?:'(?:\\n|.)'|[^,'])+|'/g).map((a) => a.trim()) : [];
      items.push({ line, mnemonic: m[1].toUpperCase(), args });
    });
  });

  // Constants are resolved in order, after all labels are known.
  for (const c of constants) guard(c.line, () => defineName(c.name, evaluate(c.text, symbols)));

  if (items.length > ROM_SIZE) errors.push({ line: items[ROM_SIZE].line, message: `program is longer than ${ROM_SIZE} instructions` });
  const words = [];
  items.forEach((item, pc) => {
    guard(item.line, () => words.push(encode(item.mnemonic, item.args, symbols, pc)));
  });
  if (errors.length) throw new AsmError(errors.sort((a, b) => a.line - b.line));
  return {
    words,
    lines: items.map((item) => item.line),
    symbols: Object.fromEntries([...defined].map((name) => [name, symbols.get(name)])),
  };
}
