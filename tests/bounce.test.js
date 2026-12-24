// The bouncing-ball game against a model of its rules written here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GateCpu } from '../src/cpu/gatecpu.js';
import { Emulator } from '../src/cpu/emulator.js';
import { Bus } from '../src/cpu/bus.js';
import { program, runUntil } from './helpers.js';

const newGame = () => ({ x: 7, y: 1, dx: 1, dy: 1, paddle: 6, score: 0, over: false });

function move(g, key) {
  if (key === 'a' && g.paddle > 0) g.paddle--;
  if (key === 'd' && g.paddle < 13) g.paddle++;
  if (g.x + g.dx < 0 || g.x + g.dx > 15) g.dx = -g.dx;
  const x = g.x + g.dx;
  if (g.y + g.dy < 0) g.dy = 1;
  let y = g.y + g.dy;
  if (y === 15) {
    if (x >= g.paddle && x <= g.paddle + 2) {
      g.score++;
      if (x === g.paddle) g.dx = -1;
      if (x === g.paddle + 2) g.dx = 1;
      g.dy = -1;
      y = g.y - 1;
    } else g.over = true;
  }
  g.x = x; g.y = y;
}

function picture(g) {
  const screen = Array(256).fill(0);
  for (let i = 0; i < 3; i++) screen[240 + g.paddle + i] = 1;
  screen[g.y * 16 + g.x] = 6;
  return screen;
}

// Plays with a player that chooses a key after every picture, and checks each one.
function play(cpu, choose, frames) {
  const game = newGame();
  runUntil(cpu, () => cpu.bus.frames === 1);
  assert.deepEqual([...cpu.bus.screen], picture(game), 'the opening picture');
  cpu.bus.pressKey(' '.charCodeAt(0)); // the first key only starts the game
  for (let n = 0; n < frames && !game.over; n++) {
    const key = choose(game, n);
    if (key) cpu.bus.pressKey(key.charCodeAt(0));
    const before = cpu.bus.frames;
    runUntil(cpu, () => cpu.bus.frames > before, 400000);
    move(game, key);
    assert.deepEqual([...cpu.bus.screen], picture(game), `move ${n + 1}`);
    assert.equal(cpu.bus.number, game.score);
  }
  return game;
}

const follow = (g) => (g.x > g.paddle + 1 ? 'd' : g.x < g.paddle + 1 ? 'a' : null);

test('the ball obeys the walls and the paddle for a long rally', () => {
  const game = play(new Emulator(program('bounce'), new Bus()), follow, 600);
  assert.equal(game.over, false);
  assert.ok(game.score >= 20, `score ${game.score}`);
});

test('a missed ball ends the game and r starts another, on the gate circuit', () => {
  const cpu = new GateCpu(program('bounce'), new Bus());
  const game = play(cpu, () => 'a', 60); // hide in the left corner until the ball gets past
  assert.equal(game.over, true);
  runUntil(cpu, () => cpu.bus.text.includes('MISS'), 100000);
  cpu.bus.pressKey('r'.charCodeAt(0));
  const before = cpu.bus.frames;
  runUntil(cpu, () => cpu.bus.frames > before, 100000);
  assert.deepEqual([...cpu.bus.screen], picture(newGame()));
  assert.equal(cpu.bus.text, '');
});

test('random key presses never make the picture differ from the rules', () => {
  let s = 5;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s >>> 16; };
  for (let round = 0; round < 25; round++) {
    play(new Emulator(program('bounce'), new Bus()), (g) => (rnd() % 4 === 0 ? ['a', 'd', 'x'][rnd() % 3] : follow(g)), 120);
  }
});
