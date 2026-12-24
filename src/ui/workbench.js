// A free drawing board with every part in the library.
import { h, store } from './dom.js';
import { Editor } from './editor.js';
import { library } from '../levels/levels.js';

const pins = (spec) => spec.map(([name, width]) => ({ name, width }));

export function workbenchView(host) {
  const parts = ['NAND', 'NOT', 'AND', 'OR', 'XOR', 'MUX', 'HA', 'FA', 'DLATCH', 'DFF', 'BIT', 'LOW', 'HIGH',
    'SPLIT4', 'JOIN4', 'ADD4', 'INC4', 'REG4', 'MUX4B', 'ADD8', 'REG8', 'MUX8B', 'ALU'];
  const work = h('div', { class: 'work tall' });
  host.append(h('section', { class: 'page' },
    h('h2', { text: 'Workbench' }),
    h('p', { text: 'Build anything. Tap a part to add it, drag from a pin to another pin to wire them (or tap one pin, then the other). Tap a wire or a part and press Delete to remove it. Inputs on the left can be switched; gates fed back into each other work, so you can build your own memory.' }),
    work,
    h('p', {}, h('button', { type: 'button', onclick: () => editor.load({ parts: [], wires: [] }, { remember: true }), text: 'Clear the board' }))));
  const editor = new Editor(work, {
    lib: library, parts,
    inputs: pins([['a', 1], ['b', 1], ['c', 1], ['clk', 1], ['n', 4]]),
    outputs: pins([['x', 1], ['y', 1], ['z', 1], ['m', 4]]),
    circuit: store.get('workbench', { parts: [], wires: [] }),
    onChange: (circuit) => store.set('workbench', circuit),
  });
}
