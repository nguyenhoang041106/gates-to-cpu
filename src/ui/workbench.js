// A free drawing board with every part in the library.
import { h, store } from './dom.js';
import { Editor } from './editor.js';
import { library } from '../levels/levels.js';
import { WORKBENCH } from './bench.js';

export function workbenchView(host) {
  const work = h('div', { class: 'work tall' });
  host.append(h('section', { class: 'page' },
    h('h2', { text: 'Workbench' }),
    h('p', { text: 'Build anything. Tap a part to add it, drag from a pin to another pin to wire them (or tap one pin, then the other). Tap a wire or a part and press Delete to remove it. Inputs on the left can be switched; gates fed back into each other work, so you can build your own memory.' }),
    work,
    h('p', {}, h('button', {
      type: 'button', text: 'Clear the board',
      onclick: () => { editor.load({ parts: [], wires: [] }, { remember: true }); store.set('workbench', editor.circuit()); },
    }))));
  const editor = new Editor(work, {
    lib: library, ...WORKBENCH,
    circuit: store.get('workbench', { parts: [], wires: [] }),
    onChange: (circuit) => store.set('workbench', circuit),
  });
}
