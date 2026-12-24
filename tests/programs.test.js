import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assemble } from '../src/asm/assembler.js';
import { GateCpu } from '../src/cpu/gatecpu.js';
import { Emulator } from '../src/cpu/emulator.js';
import { Bus } from '../src/cpu/bus.js';

export const program = (name) => assemble(readFileSync(new URL(`../src/programs/${name}.asm`, import.meta.url), 'utf8')).words;

export function runUntil(cpu, done, limit = 400000) {
  for (let i = 0; i < limit; i++) {
    if (done()) return i;
    cpu.step();
  }
  throw new Error(`condition not reached in ${limit} cycles; text so far: ${JSON.stringify(cpu.bus.text.slice(-200))}`);
}

// ---- calculator ----

// What a pocket calculator should print, using JavaScript's arithmetic.
function reference(keys) {
  let text = ''; let acc = 0; let entry = 0; let pending = ''; let have = false; let done = false;
  const reset = () => { acc = 0; entry = 0; pending = ''; have = false; done = false; };
  const apply = () => {
    if (!have) return true;
    let r;
    if (pending === '+') r = acc + entry;
    else if (pending === '-') r = acc - entry;
    else if (pending === '*') r = acc * entry;
    else if (pending === '/') r = entry === 0 ? NaN : Math.trunc(acc / entry);
    else r = entry;
    if (!Number.isFinite(r) || r > 32767 || r < -32768) { text += 'ERR\n'; reset(); return false; }
    acc = r + 0;
    return true;
  };
  for (const key of keys) {
    if (/\d/.test(key)) {
      if (done) reset();
      const value = entry * 10 + Number(key);
      if (value <= 32767) { entry = value; have = true; text += key; }
    } else if ('+-*/'.includes(key)) {
      if (done) { text += String(acc); done = false; }
      text += key;
      if (apply()) { pending = key; entry = 0; have = false; }
    } else if (key === '=') {
      if (done) continue;
      text += '=';
      if (apply()) { pending = ''; entry = 0; have = false; text += `${acc}\n`; done = true; }
    } else if (key === 'c') { text += '\n'; reset(); }
  }
  return text;
}

function calculate(cpu, keys) {
  // One key at a time, giving the program room to finish each.
  for (const key of keys) {
    cpu.bus.pressKey(key.charCodeAt(0));
    for (let i = 0; i < 2500; i++) cpu.step();
  }
  runUntil(cpu, () => cpu.bus.keys.length === 0);
  for (let i = 0; i < 2500; i++) cpu.step();
  return cpu.bus.text;
}

const WORKED = [
  ['12+34=', '12+34=46\n'],
  ['2+3*4=', '2+3*4=20\n'],
  ['7-19=', '7-19=-12\n'],
  ['-5*-=', '-5*-=-5\n'],
  ['181*181=', '181*181=32761\n'],
  ['200*200=', '200*200=ERR\n'],
  ['32767+1=', '32767+1=ERR\n'],
  ['9/0=', '9/0=ERR\n'],
  ['100/7=', '100/7=14\n'],
  ['0-100/7=', '0-100/7=-14\n'],
  ['0-32767-1=', '0-32767-1=-32768\n'],
  ['99999=', '9999=9999\n'],
  ['6=+4=', '6=6\n6+4=10\n'],
];

test('calculator: worked examples on the gate CPU', () => {
  const words = program('calculator');
  for (const [keys, want] of WORKED) {
    const cpu = new GateCpu(words, new Bus());
    assert.equal(calculate(cpu, keys), want, keys);
    assert.equal(reference(keys), want, `reference for ${keys}`);
  }
});

test('calculator: thousands of random sums agree with JavaScript', () => {
  const words = program('calculator');
  let seed = 424242;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const number = () => String(rnd([10, 200, 3000, 32768][rnd(4)]));
  const counts = { results: 0, errors: 0 };
  for (let session = 0; session < 400; session++) {
    let keys = '';
    for (let k = 0; k < 6; k++) {
      keys += number();
      const terms = 1 + rnd(3);
      for (let t = 0; t < terms; t++) keys += '+-*/'[rnd(4)] + number();
      keys += rnd(5) === 0 ? 'c' : '=';
    }
    const cpu = new Emulator(words, new Bus()); // gate and emulator agreement is tested elsewhere
    const got = calculate(cpu, keys);
    assert.equal(got, reference(keys), keys);
    counts.results += (got.match(/=-?\d/g) || []).length;
    counts.errors += (got.match(/ERR/g) || []).length;
  }
  assert.ok(counts.results > 800 && counts.errors > 200, JSON.stringify(counts));
});

test('calculator: random sums on the gate CPU itself', () => {
  const words = program('calculator');
  const keys = '123*45=999/7-500=0-8*4096=1+2+3+4*100=30000-32000/3=c181*182=';
  assert.equal(calculate(new GateCpu(words, new Bus()), keys), reference(keys));
});

// ---- snake ----

// The rules of the game written a second time, in JavaScript.
class SnakeModel {
  constructor(seed) {
    this.random = new Bus({ seed });
    this.start();
  }

  start() {
    this.body = [0x83, 0x84, 0x85];
    this.direction = 'd';
    this.score = 0;
    this.dead = false;
    this.placeFood();
  }

  placeFood() {
    let p;
    do { p = this.random.random(); } while (this.body.includes(p));
    this.food = p;
  }

  step(key) {
    const opposite = { w: 's', s: 'w', a: 'd', d: 'a' };
    if (key && key !== opposite[this.direction]) this.direction = key;
    let head = this.body[this.body.length - 1];
    let x = head & 15; let y = head >> 4;
    x += { a: -1, d: 1 }[this.direction] || 0;
    y += { w: -1, s: 1 }[this.direction] || 0;
    if (x < 0 || x > 15 || y < 0 || y > 15) { this.dead = true; return; }
    head = y * 16 + x;
    const eats = head === this.food;
    if (!eats || this.body.length === 127) this.body.shift();
    if (!eats && this.body.includes(head)) { this.dead = true; return; }
    this.body.push(head);
    if (eats) { this.score++; this.placeFood(); }
  }

  screen() {
    const s = new Array(256).fill(0);
    for (const p of this.body) s[p] = 2;
    s[this.body[this.body.length - 1]] = 3;
    s[this.food] = 4;
    return s;
  }
}

// Heads for the food along a free cell, and now and then does something silly.
function choose(model, rnd) {
  const head = model.body[model.body.length - 1];
  const moves = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  const opposite = { w: 's', s: 'w', a: 'd', d: 'a' };
  const options = Object.entries(moves).filter(([k]) => k !== opposite[model.direction]).map(([k, [dx, dy]]) => {
    const x = (head & 15) + dx; const y = (head >> 4) + dy;
    const free = x >= 0 && x < 16 && y >= 0 && y < 16 && !model.body.slice(1).includes(y * 16 + x);
    const distance = Math.abs(x - (model.food & 15)) + Math.abs(y - (model.food >> 4));
    return { k, free, distance };
  });
  if (rnd(200) === 0) return 'wasd'[rnd(4)];
  const good = options.filter((o) => o.free).sort((a, b) => a.distance - b.distance);
  return good.length ? good[0].k : options[0].k;
}

function playSnake(Cpu, seed, maxMoves) {
  const cpu = new Cpu(program('snake'), new Bus({ seed }));
  const model = new SnakeModel(seed);
  let randomState = seed * 7919 + 1;
  const rnd = (n) => { randomState = (randomState * 48271) % 2147483647; return randomState % n; };
  const nextFrame = () => { const f = cpu.bus.frames; runUntil(cpu, () => cpu.bus.frames > f, 100000); };
  nextFrame();
  assert.deepEqual([...cpu.bus.screen], model.screen(), 'first frame');
  let moves = 0;
  while (moves < maxMoves && !model.dead) {
    const key = choose(model, rnd);
    cpu.bus.pressKey(key.charCodeAt(0));
    model.step(key);
    nextFrame();
    moves++;
    if (model.dead) break;
    assert.deepEqual([...cpu.bus.screen], model.screen(), `seed ${seed} move ${moves} (${key})`);
    assert.equal(cpu.bus.number, model.score);
  }
  return { cpu, model, moves };
}

test('snake: the gate CPU follows the reference rules move by move', () => {
  const { model, moves } = playSnake(GateCpu, 5, 120);
  assert.ok(model.score >= 5, `only ${model.score} food in ${moves} moves`);
});

test('snake: many full games on the emulator, to the crash', () => {
  let best = 0; let deaths = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const { cpu, model, moves } = playSnake(Emulator, seed, 1500);
    best = Math.max(best, model.score);
    if (model.dead) {
      deaths++;
      assert.match(cpu.bus.text, /OUCH$/, `seed ${seed} after ${moves} moves`);
    }
  }
  assert.ok(best >= 20 && deaths >= 20, `best ${best}, deaths ${deaths}`);
});

test('snake: r starts a new game after a crash', () => {
  const cpu = new GateCpu(program('snake'), new Bus({ seed: 2 }));
  runUntil(cpu, () => cpu.bus.frames === 1);
  for (let i = 0; i < 100000; i++) cpu.step();
  assert.equal(cpu.bus.frames, 1, 'the snake waits for the first key');
  cpu.bus.pressKey('d'.charCodeAt(0));
  runUntil(cpu, () => cpu.bus.text.includes('OUCH'), 400000); // runs into the right wall
  const frames = cpu.bus.frames;
  runUntil(cpu, () => cpu.bus.frames > frames); // the frame that belongs to the crash
  cpu.bus.pressKey('r'.charCodeAt(0));
  runUntil(cpu, () => cpu.bus.frames > frames + 1); // the first frame of the new game
  assert.equal(cpu.bus.text, '');
  assert.equal(cpu.bus.screen[0x85], 3);
});

// ---- the smaller demonstrations, on the gate CPU ----

function runToHalt(name, seed = 1) {
  const cpu = new GateCpu(program(name), new Bus({ seed }));
  runUntil(cpu, () => cpu.halted, 600000);
  return cpu;
}

test('hello prints and draws', () => {
  const cpu = runToHalt('hello');
  assert.equal(cpu.bus.text, 'HELLO');
  const lit = [...cpu.bus.screen.keys()].filter((i) => cpu.bus.screen[i]);
  assert.deepEqual(lit, [0x55, 0x5a, 0x94, 0xab, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba]);
});

test('fibonacci prints every term below 32768', () => {
  const want = [0, 1];
  while (want.at(-1) + want.at(-2) < 32768) want.push(want.at(-1) + want.at(-2));
  assert.equal(want.at(-1), 28657);
  assert.equal(runToHalt('fibonacci').bus.text.trim(), want.join(' '));
});

test('primes prints the primes below 100', () => {
  const want = [];
  for (let n = 2; n < 100; n++) if (!want.some((p) => n % p === 0)) want.push(n);
  assert.equal(runToHalt('primes').bus.text.trim(), want.join(' '));
});

test('sort leaves the same numbers in order, on screen too', () => {
  for (const seed of [1, 2, 99]) {
    const source = new Bus({ seed });
    const want = Array.from({ length: 16 }, () => (source.random() & 15) + 1).sort((a, b) => a - b);
    const cpu = runToHalt('sort', seed);
    assert.deepEqual([...cpu.bus.ram.slice(64, 80)], want, `seed ${seed}`);
    const heights = Array.from({ length: 16 }, (_, x) => Array.from({ length: 16 }, (_, y) => (cpu.bus.screen[y * 16 + x] ? 1 : 0)).reduce((a, b) => a + b));
    assert.deepEqual(heights, want, `bars, seed ${seed}`);
  }
});

test('paint moves, wraps and clears', () => {
  const cpu = new GateCpu(program('paint'), new Bus());
  const press = (keys) => {
    for (const k of keys) cpu.bus.pressKey(k.charCodeAt(0));
    runUntil(cpu, () => cpu.bus.keys.length === 0);
    for (let i = 0; i < 200; i++) cpu.step();
  };
  press('3dd');
  assert.deepEqual([cpu.bus.screen[0x77], cpu.bus.screen[0x78], cpu.bus.screen[0x79]], [3, 3, 3]);
  press('x');
  assert.equal(cpu.bus.screen.filter(Boolean).length, 1);
  press('dddddddd'); // column 9 + 8 wraps to column 1 of the same row
  assert.equal(cpu.bus.screen[0x71], 3);
  press('aa');
  assert.equal(cpu.bus.screen[0x7f], 3);
});
