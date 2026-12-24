import { readFileSync } from 'node:fs';
import { assemble } from '../src/asm/assembler.js';

export const program = (name) => assemble(readFileSync(new URL(`../src/programs/${name}.asm`, import.meta.url), 'utf8')).words;

export function runUntil(cpu, done, limit = 400000) {
  for (let i = 0; i < limit; i++) {
    if (done()) return i;
    cpu.step();
  }
  throw new Error(`condition not reached in ${limit} cycles; text so far: ${JSON.stringify(cpu.bus.text.slice(-200))}`);
}
