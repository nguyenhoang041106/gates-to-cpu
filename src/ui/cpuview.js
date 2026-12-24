// A live drawing of the processor. Every block can be opened, down to the NAND
// gates, and the wires show what the running machine is carrying right now.
import { h } from './dom.js';
import { Schematic } from './schematic.js';
import { library } from '../levels/levels.js';
import { parseEnd } from '../sim/flatten.js';
import { cpuNetlist } from '../cpu/gatecpu.js';

export function cpuView(host, machine) {
  const net = cpuNetlist();
  const trail = h('div', { class: 'trail' });
  const stage = h('div', { class: 'stage cpu-stage' });
  const tools = h('div', { class: 'tools' },
    h('span', { class: 'note', text: 'Tap a block to look inside.' }),
    h('span', { class: 'spacer' }),
    h('button', { type: 'button', 'aria-label': 'zoom out', onclick: () => drawing.zoom(1 / 1.25), text: '−' }),
    h('button', { type: 'button', 'aria-label': 'zoom in', onclick: () => drawing.zoom(1.25), text: '+' }),
    h('button', { type: 'button', onclick: () => drawing.fit(), text: 'Fit' }));
  host.append(trail, tools, stage);

  let path = []; // [{id, chip}]
  let drawing;
  const current = () => library.get(path.length ? path.at(-1).chip : 'CPU');
  const prefix = () => path.map((p) => p.id).join('.');

  const read = (end) => {
    const { part, pin, lo, hi } = parseEnd(end);
    const at = part === null ? prefix() : [prefix(), part].filter(Boolean).join('.');
    const nets = at ? net.probes.get(at)?.[pin] : (net.inputs[pin] || net.outputs[pin]);
    if (!nets) return undefined;
    const slice = lo === null ? nets : nets.slice(lo, hi + 1);
    const { v } = machine().sim;
    return slice.reduce((value, n, i) => value | ((v[n] & 1) << i), 0) >>> 0;
  };

  function show() {
    stage.replaceChildren();
    const def = current();
    const names = ['CPU', ...path.map((p) => p.chip)];
    trail.replaceChildren(...names.flatMap((name, i) => [
      i ? ' › ' : null,
      h('button', { type: 'button', class: 'crumb-btn', disabled: i === names.length - 1, onclick: () => { path = path.slice(0, i); show(); }, text: name }),
    ]).filter(Boolean));
    drawing = new Schematic(stage, {
      lib: library,
      // Clock wires go to nearly every block and would only clutter the picture.
      hidden: path.length ? [] : ['clk'],
      onOpen: (id) => {
        const part = def.parts.find((p) => p.id === id);
        if (!part || library.get(part.chip).primitive) return;
        path = [...path, { id, chip: part.chip }];
        show();
      },
    });
    drawing.load(def);
    drawing.setValues(read);
    requestAnimationFrame(() => drawing.fit({ minScale: 0.5 }));
  }
  show();
  return { refresh: () => drawing.setValues(read), open: (parts) => { path = parts; show(); } };
}
