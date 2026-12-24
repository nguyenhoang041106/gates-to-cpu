// The circuit workbench: a part palette, the drawing, input switches and tools,
// with the circuit simulated as you build it.
import { h, hex } from './dom.js';
import { Schematic } from './schematic.js';
import { flatten, parseEnd } from '../sim/flatten.js';
import { EventSim } from '../sim/event.js';
import { usableCircuit } from './circuit.js';

const NEVER_SETTLES = 'This circuit never settles: it is chasing its own tail.';

export class Editor {
  constructor(host, { lib, parts, inputs, outputs, circuit, onChange }) {
    this.lib = lib;
    this.inputs = inputs;
    this.outputs = outputs;
    this.onChange = onChange;
    this.values = Object.fromEntries(inputs.map((p) => [p.name, 0]));

    this.palette = h('div', { class: 'palette', role: 'toolbar', 'aria-label': 'parts' },
      parts.map((name) => h('button', { type: 'button', class: 'chip-btn', 'data-part': name, onclick: () => this.schematic.addPart(name, { minScale: this.#readable() }), text: `+ ${name}` })));
    this.message = h('p', { class: 'editor-message', 'aria-live': 'polite' });
    const tools = h('div', { class: 'tools' },
      h('button', { type: 'button', 'data-tool': 'delete', onclick: () => this.schematic.deleteSelected(), text: 'Delete' }),
      h('button', { type: 'button', 'data-tool': 'undo', onclick: () => this.schematic.undo(), text: 'Undo' }),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', 'aria-label': 'zoom out', onclick: () => this.schematic.zoom(1 / 1.25), text: '−' }),
      h('button', { type: 'button', 'aria-label': 'zoom in', onclick: () => this.schematic.zoom(1.25), text: '+' }),
      h('button', { type: 'button', 'data-tool': 'fit', onclick: () => { this.schematic.fit(); this.note.hidden = true; }, text: 'Fit' }));
    const stage = h('div', { class: 'stage' });
    this.note = h('p', { class: 'note editor-note', hidden: true, text: 'Part of the drawing is out of view: drag the background to move it, or press Fit to see it all.' });
    this.switches = h('div', { class: 'switches' });
    this.readout = h('div', { class: 'readout' });
    host.append(this.palette, tools, this.note, stage, this.message, this.switches, this.readout);

    this.schematic = new Schematic(stage, {
      lib, editable: true,
      onChange: (info) => {
        if (!info?.moved) { this.message.textContent = ''; this.#simulate(); }
        this.onChange?.(this.schematic.circuit());
      },
      onToggle: (name) => this.#flip(name),
      onMessage: (text) => { this.message.textContent = text; },
    });
    this.load(usableCircuit(lib, inputs, outputs, circuit) ? circuit : { parts: [], wires: [] });
  }

  load(circuit, { remember = false } = {}) {
    if (remember && this.schematic.parts) this.schematic.history.push(JSON.stringify(this.schematic.circuit()));
    this.schematic.load({ inputs: this.inputs, outputs: this.outputs, ...circuit }, { keepHistory: remember });
    this.message.textContent = '';
    this.#buildSwitches();
    this.#simulate();
    // A drawing too big to read starts at its top left corner; Fit shows all of it.
    requestAnimationFrame(() => { this.note.hidden = !this.schematic.fit({ minScale: this.#readable() }); });
  }

  // The smallest zoom at which pin names can still be read.
  #readable() { return window.innerWidth < 600 ? 0.7 : 0.55; }

  circuit() { return this.schematic.circuit(); }

  #buildSwitches() {
    this.switches.replaceChildren(...this.inputs.map((p) => {
      if (p.width === 1) {
        const button = h('button', { type: 'button', class: 'switch', 'data-input': p.name, onclick: () => this.#flip(p.name) });
        const group = [button];
        if (p.name === 'clk') group.push(h('button', { type: 'button', 'data-pulse': 'clk', onclick: () => { this.#apply('clk', 1); this.#apply('clk', 0); }, text: 'pulse clk' }));
        return h('span', { class: 'switch-group' }, group);
      }
      const field = h('input', {
        type: 'text', inputmode: 'numeric', 'data-input': p.name, value: String(this.values[p.name]), size: 7, autocomplete: 'off',
        onchange: () => {
          const n = Number(field.value);
          this.#apply(p.name, Number.isInteger(n) ? n & (2 ** p.width - 1) : 0);
          field.value = String(this.values[p.name]);
        },
      });
      return h('label', { class: 'number-switch' }, `${p.name} `, field);
    }));
  }

  #flip(name) {
    const pin = this.inputs.find((p) => p.name === name);
    this.#apply(name, pin.width === 1 ? this.values[name] ^ 1 : (this.values[name] + 1) % 2 ** pin.width);
    const field = this.switches.querySelector(`input[data-input="${name}"]`);
    if (field) field.value = String(this.values[name]);
  }

  #apply(name, value) {
    this.values[name] = value;
    if (this.message.textContent === NEVER_SETTLES) this.message.textContent = '';
    if (this.sim) { this.sim.set(name, value); this.#settle(); }
    this.#show();
  }

  #simulate() {
    this.sim = null;
    try {
      const c = this.schematic.circuit();
      this.net = flatten(this.lib, { name: 'circuit', inputs: this.inputs, outputs: this.outputs, parts: c.parts, wires: c.wires }, { probes: true });
      this.sim = new EventSim(this.net);
      // One at a time, so that latches start from a definite state.
      for (const [name, value] of Object.entries(this.values)) { this.sim.set(name, value); this.#settle(); }
    } catch (e) {
      this.message.textContent = e.message;
    }
    this.#show();
  }

  #settle() {
    if (!this.sim.eval().stable) this.message.textContent = NEVER_SETTLES;
  }

  #read(end) {
    if (!this.sim) return undefined;
    const { part, pin, lo, hi } = parseEnd(end);
    const nets = part === null ? (this.net.inputs[pin] || this.net.outputs[pin]) : this.net.probes.get(part)?.[pin];
    if (!nets) return undefined;
    const slice = lo === null ? nets : nets.slice(lo, hi + 1);
    return slice.reduce((v, n, i) => v | (this.sim.v[n] << i), 0) >>> 0;
  }

  #show() {
    this.schematic.setValues((end) => this.#read(end));
    for (const button of this.switches.querySelectorAll('button[data-input]')) {
      const name = button.getAttribute('data-input');
      button.textContent = `${name} = ${this.values[name]}`;
      button.classList.toggle('on', this.values[name] === 1);
    }
    this.readout.textContent = this.outputs.map((p) => {
      const v = this.#read(p.name);
      return `${p.name} = ${v === undefined ? '?' : p.width > 4 ? `${v} (${hex(v, p.width)})` : v}`;
    }).join('    ');
  }
}
