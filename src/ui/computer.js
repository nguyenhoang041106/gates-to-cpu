// The whole machine: write a program, assemble it, and run it on the gates.
import { h, hex, store } from './dom.js';
import { assemble, AsmError } from '../asm/assembler.js';
import { GateCpu, cpuNetlist } from '../cpu/gatecpu.js';
import { Bus } from '../cpu/bus.js';
import { disassemble } from '../cpu/isa.js';
import { cpuView } from './cpuview.js';
import { LEVELS } from '../levels/levels.js';

export const PROGRAMS = {
  calculator: ['Calculator', 'Type a sum, then =. Numbers from -32768 to 32767. c clears.'],
  snake: ['Snake (game)', 'Press an arrow (or w s d) to start, then steer. After a crash press r.'],
  bounce: ['Bounce (game)', 'Keep the ball up: press an arrow to start, then move with left and right (or a and d). After a miss press r.'],
  paint: ['Paint', 'Arrows or w a s d move the pen, 1 to 7 pick a colour, 0 rubs out, x clears.'],
  hello: ['Hello', 'The smallest program: a word and a face.'],
  fibonacci: ['Fibonacci', '16-bit addition on an 8-bit processor.'],
  primes: ['Primes', 'Primes below 100 by repeated subtraction.'],
  sort: ['Bubble sort', 'Watch sixteen bars being sorted.'],
  mine: ['My program', 'Write your own.'],
};
// Which on-screen keys each program has a use for.
const KEYS_FOR = {
  calculator: ['pad'], snake: ['arrows'], bounce: ['arrows'], paint: ['arrows', 'pad'], mine: ['pad', 'arrows'],
  hello: [], fibonacci: [], primes: [], sort: [],
};
const SPEEDS = [[2, '2 Hz (watch each step)'], [20, '20 Hz'], [1000, '1 kHz'], [20000, '20 kHz'], [100000, '100 kHz'], [Infinity, 'As fast as possible']];
const COLOURS = ['#0b0f18', '#3d8bff', '#46c46a', '#b6f36a', '#ff5d5d', '#c58cff', '#ffd24a', '#f2f5fa'];
const DISPLAY_SPEED = { calculator: 100000, snake: 20000, bounce: 20000, paint: 20000, hello: 20, fibonacci: 20000, primes: 20000, sort: 20000, mine: 20 };

export function computerView(host, { programId, go }) {
  // "lesson-<level>" runs the draft of a software level, on that level's first
  // test values, so that it can be watched without touching "My program".
  const lesson = LEVELS.find((l) => l.kind === 'program' && programId === `lesson-${l.id}`);
  const id = lesson || PROGRAMS[programId] ? programId : 'calculator';
  const sample = lesson?.cases[0];
  const [, note] = lesson
    ? [lesson.title, `Your program for the lesson "${lesson.title}".${sample.ram ? ' Memory starts with the first test values.' : ''}`]
    : PROGRAMS[id];
  const typed = id === 'mine' || Boolean(lesson?.cases.some((c) => c.keys !== undefined));
  const watched = lesson
    ? [...new Set(lesson.cases.flatMap((c) => [...Object.keys(c.ram || {}), ...Object.keys(c.expect.ram || {})]).map(Number))].sort((a, b) => a - b)
    : id === 'mine' ? Array.from({ length: 16 }, (_, i) => i) : [];
  let machine = null;
  let words = [];
  let lineOfWord = [];
  let running = false;
  let speed = DISPLAY_SPEED[id] ?? 20;
  let pointed = false;
  let owed = 0;
  let last = 0;
  let frame = 0;
  let measured = { at: 0, cycles: 0, rate: 0 };

  const picker = h('select', { 'aria-label': 'program', class: 'program-picker', onchange: (e) => go(`computer/${e.target.value}`) },
    Object.entries(PROGRAMS).map(([key, [name]]) => h('option', { value: key, selected: key === id, text: name })),
    lesson ? h('option', { value: id, selected: true, text: `Lesson: ${lesson.title}` }) : null);
  const code = h('textarea', { class: 'code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', rows: 22, 'aria-label': 'assembly program' });
  const errors = h('pre', { class: 'errors', 'aria-live': 'polite' });
  const listing = h('ol', { class: 'listing', 'aria-label': 'program listing with the next instruction marked' });

  const screen = h('canvas', { class: 'screen', width: 320, height: 320, 'aria-label': '16 by 16 pixel screen' });
  const context = screen.getContext('2d');
  const number = h('div', { class: 'number-display', 'aria-label': 'number display' });
  const terminal = h('pre', { class: 'terminal', 'aria-label': 'text output' });

  const press = (code_) => { machine?.bus.pressKey(code_); };
  const key = (label, send = label, cls = '') => h('button', { type: 'button', class: `key ${cls}`, 'data-key': send, onclick: () => press(send.charCodeAt(0)), text: label });
  const keypad = h('div', { class: 'keypad' },
    ['7', '8', '9'].map((k) => key(k)), key('÷', '/'),
    ['4', '5', '6'].map((k) => key(k)), key('×', '*'),
    ['1', '2', '3'].map((k) => key(k)), key('−', '-'),
    key('c'), key('0'), key('=', '=', 'go'), key('+'));
  const arrows = h('div', { class: 'arrows' },
    key('▲', 'w', 'up'), key('◀', 'a', 'left'), key('▼', 's', 'down'), key('▶', 'd', 'right'), key('r', 'r', 'extra'), key('x', 'x', 'extra'));

  const runButton = h('button', { type: 'button', class: 'primary run', onclick: () => (running ? pause() : run()) });
  const speedSelect = h('select', {
    'aria-label': 'clock speed', class: 'speed',
    onpointerdown: () => { pointed = true; },
    // Chosen with a mouse or finger: give the arrow keys back to the program.
    onchange: (e) => { speed = Number(e.target.value); owed = 0; if (pointed) e.target.blur(); pointed = false; },
  },
    SPEEDS.map(([value, label]) => h('option', { value: String(value), selected: value === speed, text: label })));
  const status = h('p', { class: 'status' });
  const now = h('p', { class: 'instruction' });
  const registers = h('div', { class: 'registers' });
  const cpuHost = h('div', { class: 'cpu-host' });
  const memoryView = h('div', { class: 'registers memory', 'aria-label': 'data memory' });
  const sendText = (field) => { for (const c of field.value) press(c.charCodeAt(0)); field.value = ''; };
  const typing = h('input', {
    type: 'text', class: 'typing', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: 'type keys for the program here', 'aria-label': 'keys for the program',
    oninput: (e) => sendText(e.target),
    onkeydown: (e) => { if (e.key === 'Enter') press(10); },
  });
  const net = cpuNetlist();

  const memoryPanel = watched.length ? h('div', {}, h('h3', { text: 'Data memory' }), memoryView) : null;
  // A clicked button keeps the focus, and Enter would press it again.
  const release = (e) => { if (e.detail) e.target.closest('button')?.blur(); };
  host.append(h('div', { class: 'computer', onclick: release },
    h('section', { class: 'panel program' },
      h('h2', { text: 'Program' }), picker,
      h('p', { class: 'note', text: note }),
      lesson ? h('p', {}, h('a', { href: `#learn/${lesson.id}`, text: '← Back to the lesson' })) : null,
      h('p', {}, h('button', { type: 'button', class: 'primary assemble', onclick: () => { if (load()) run(); }, text: 'Assemble and run' })),
      errors, code),
    h('section', { class: 'panel device' },
      h('h2', { text: 'Computer' }),
      h('div', { class: 'controls' },
        runButton,
        h('button', { type: 'button', class: 'step', onclick: () => { pause(); step(1); draw(); }, text: 'Step' }),
        h('button', { type: 'button', class: 'restart', onclick: () => { load(); }, text: 'Reset' }),
        speedSelect),
      h('div', { class: 'monitor' }, screen, h('div', {}, number, terminal)),
      KEYS_FOR[id]?.includes('pad') ? keypad : null,
      KEYS_FOR[id]?.includes('arrows') ? arrows : null,
      typed ? typing : null,
      // A lesson's values sit beside the screen, so a phone shows them without scrolling.
      lesson ? memoryPanel : null),
    h('section', { class: 'panel inside' },
      h('h2', { text: 'Registers' }), status, now, registers,
      lesson ? null : memoryPanel,
      h('h3', { text: 'Listing' }), listing),
    h('section', { class: 'panel wide' },
      h('h2', { text: 'Inside the processor' }),
      h('p', { class: 'note', text: `${net.gateCount.toLocaleString('en-US')} NAND gates and ${net.dffCount} flip-flops. Program memory, data memory and the devices are outside it.` }),
      cpuHost)));

  const idle = new GateCpu([], new Bus());
  const chip = cpuView(cpuHost, () => machine || idle);

  function load() {
    pause();
    errors.textContent = '';
    let built;
    try {
      built = assemble(code.value);
    } catch (e) {
      if (!(e instanceof AsmError)) throw e;
      errors.textContent = e.message;
      return false;
    }
    words = built.words;
    lineOfWord = built.lines;
    const source = code.value.split('\n');
    listing.replaceChildren(...words.map((word, i) => h('li', { 'data-pc': i },
      h('code', { class: 'addr', text: hex(i, 12).slice(2) }), h('code', { class: 'word', text: hex(word, 16).slice(2) }),
      h('code', { class: 'asm', text: source[lineOfWord[i] - 1].replace(/;.*$/, '').trim() || disassemble(word) }))));
    machine = new GateCpu(words, new Bus({ seed: (Date.now() % 65535) + 1 }));
    for (const [addr, value] of Object.entries(sample?.ram || {})) machine.bus.ram[addr] = value;
    machine.preview();
    measured = { at: performance.now(), cycles: 0, rate: 0 };
    draw();
    return true;
  }

  function run() {
    if (!machine && !load()) return;
    if (machine.halted) return;
    running = true;
    owed = 0;
    last = performance.now();
    measured = { at: last, cycles: machine.bus.cycles, rate: 0 };
    draw();
  }

  function pause() {
    running = false;
    runButton.textContent = 'Run';
  }

  function step(count) {
    if (!machine) return;
    for (let i = 0; i < count && !machine.halted; i++) machine.step();
    machine.preview();
  }

  function tick(time) {
    frame = requestAnimationFrame(tick);
    if (!running) return;
    const elapsed = Math.min(0.1, (time - last) / 1000);
    last = time;
    owed = speed === Infinity ? 1e9 : owed + elapsed * speed;
    const deadline = performance.now() + 12; // keep the page responsive
    while (owed >= 1 && !machine.halted && performance.now() < deadline) {
      const batch = Math.min(200, Math.floor(owed));
      for (let i = 0; i < batch && !machine.halted; i++) machine.step();
      owed -= batch;
    }
    owed = Math.min(owed, speed === Infinity ? 0 : speed / 10);
    machine.preview();
    if (time - measured.at > 500) {
      measured = { at: time, cycles: machine.bus.cycles, rate: (machine.bus.cycles - measured.cycles) / ((time - measured.at) / 1000) };
    }
    if (machine.halted) running = false;
    draw();
  }

  function draw() {
    runButton.textContent = running ? 'Pause' : 'Run';
    const m = machine || idle;
    const { bus } = m;
    for (let i = 0; i < 256; i++) {
      context.fillStyle = COLOURS[bus.screen[i]];
      context.fillRect((i % 16) * 20 + 1, Math.floor(i / 16) * 20 + 1, 18, 18);
    }
    const signed = bus.number > 32767 ? bus.number - 65536 : bus.number;
    number.textContent = String(signed);
    if (terminal.textContent !== bus.text) { terminal.textContent = bus.text; terminal.scrollTop = terminal.scrollHeight; }
    const state = m.state();
    status.textContent = `${m.halted ? 'Halted.' : running ? 'Running.' : 'Paused.'} ${bus.cycles.toLocaleString('en-US')} clock cycles${running && measured.rate ? `, about ${Math.round(measured.rate).toLocaleString('en-US')} per second` : ''}.`;
    now.textContent = `Next: ${listing.children[state.pc]?.querySelector('.asm').textContent ?? disassemble(words[state.pc] || 0)}`;
    registers.replaceChildren(
      ...state.regs.map((v, r) => h('span', {}, h('b', { text: `r${r}` }), ` ${v}`, h('small', { text: ` ${hex(v, 8)}` }))),
      h('span', {}, h('b', { text: 'pc' }), ` ${state.pc}`),
      h('span', {}, h('b', { text: 'flags' }), ` Z${state.flags.z} C${state.flags.c} N${state.flags.n}`));
    memoryView.replaceChildren(...watched.map((addr) => h('span', {}, h('b', { text: `[${addr}]` }), ` ${bus.ram[addr]} `)));
    listing.querySelector('.current')?.classList.remove('current');
    const row = listing.children[state.pc];
    if (row) {
      row.classList.add('current');
      if (!running || speed <= 20) listing.scrollTop = row.offsetTop - listing.clientHeight / 2;
    }
    chip.refresh();
  }

  const KEYS = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', Enter: '\n', Escape: 'c' };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('textarea, input, select')) return;
    if (e.key === 'Enter' && e.target.closest('button, a')) return;
    const send = KEYS[e.key] || (e.key.length === 1 ? e.key.toLowerCase() : null);
    if (!send) return;
    if (e.key.startsWith('Arrow') || e.key === '/') e.preventDefault();
    press(send.charCodeAt(0));
  };
  document.addEventListener('keydown', onKey);

  const begin = (text) => {
    code.value = text;
    if (load()) run();
    frame = requestAnimationFrame(tick);
  };
  let gone = false;
  const editable = lesson
    ? [`draft:${lesson.id}`, lesson.starter]
    : id === 'mine' ? ['program:mine', '; your program\n    LDI r1, 42\n    ST r1, [NUM_LO]\n    HLT\n'] : null;
  if (editable) {
    const [slot, first] = editable;
    const saved = store.get(slot);
    begin(typeof saved === 'string' ? saved : first);
    code.addEventListener('input', () => store.set(slot, code.value));
  } else {
    fetch(new URL(`../programs/${id}.asm`, import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.statusText); return r.text(); })
      .then((text) => { if (!gone) begin(text); })
      .catch((e) => { errors.textContent = `Could not load the program: ${e.message}`; });
  }

  return () => {
    gone = true;
    cancelAnimationFrame(frame);
    document.removeEventListener('keydown', onKey);
  };
}
