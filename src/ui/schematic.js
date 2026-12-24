// Draws a circuit as SVG and, when editable, lets you build it by dragging and
// tapping. It knows nothing about simulation: the owner supplies live values.
import { s, hex } from './dom.js';
import { layout, partSize, PIN_GAP, HEAD } from './layout.js';

const PIN_W = 66;
const PIN_H = 34;
const base = (end) => end.replace(/\[.*$/, '');

export class Schematic {
  constructor(host, { lib, editable = false, onChange, onToggle, onOpen, onMessage, hidden = [] }) {
    Object.assign(this, { lib, editable, onChange, onToggle, onOpen, onMessage });
    this.hidden = new Set(hidden);
    this.view = { x: 20, y: 20, k: 1 };
    this.pointers = new Map();
    this.svg = s('svg', { class: `schematic${editable ? ' editable' : ''}`, tabindex: '0', role: 'application', 'aria-label': 'circuit drawing' });
    this.world = s('g');
    this.svg.append(this.world);
    host.append(this.svg);
    this.svg.addEventListener('pointerdown', (e) => this.#down(e));
    this.svg.addEventListener('pointermove', (e) => this.#move(e));
    this.svg.addEventListener('pointerup', (e) => this.#up(e));
    this.svg.addEventListener('pointercancel', (e) => this.#cancel(e));
    this.svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); }, { passive: false });
    this.svg.addEventListener('keydown', (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteSelected(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.undo(); }
    });
  }

  // circuit: { inputs, outputs, parts, wires }. Positions are filled in if absent.
  load(circuit, { keepHistory = false } = {}) {
    this.inputs = circuit.inputs;
    this.outputs = circuit.outputs;
    this.parts = circuit.parts.map((p) => ({ ...p }));
    this.wires = circuit.wires.map((w) => [...w]);
    const auto = layout(this.lib, { inputs: this.inputs, outputs: this.outputs, parts: this.parts, wires: this.wires });
    // Leave room between inputs and outputs to build in.
    if (this.editable && !circuit.pins) {
      const room = Math.min(520, (this.svg.getBoundingClientRect().width || 600) - 90);
      for (const p of this.outputs) auto.pins[p.name].x = Math.max(auto.pins[p.name].x, room);
    }
    this.pins = { ...auto.pins, ...(circuit.pins || {}) };
    for (const part of this.parts) if (part.x === undefined) Object.assign(part, auto.parts[part.id]);
    if (!keepHistory) this.history = [];
    this.selected = null;
    this.pending = null;
    this.render();
  }

  circuit() {
    return { parts: this.parts.map((p) => ({ ...p })), wires: this.wires.map((w) => [...w]), pins: structuredClone(this.pins) };
  }

  #remember() {
    this.history.push(JSON.stringify(this.circuit()));
    if (this.history.length > 100) this.history.shift();
  }

  #changed() {
    this.render();
    this.onChange?.();
  }

  undo() {
    const last = this.history.pop();
    if (!last) return;
    const saved = JSON.parse(last);
    this.load({ inputs: this.inputs, outputs: this.outputs, ...saved }, { keepHistory: true });
    this.onChange?.();
  }

  // ---- geometry ----

  #box(part) {
    return { x: part.x, y: part.y, ...partSize(this.lib.get(part.chip)) };
  }

  // Where a wire end is on the drawing, and whether it gives or takes a signal.
  #end(end) {
    const name = base(end);
    const dot = name.indexOf('.');
    if (dot < 0) {
      const input = this.inputs.find((p) => p.name === name);
      const pin = input || this.outputs.find((p) => p.name === name);
      const at = this.pins[name];
      return { x: at.x + (input ? PIN_W : 0), y: at.y + PIN_H / 2, source: Boolean(input), width: pin.width };
    }
    const part = this.parts.find((p) => p.id === name.slice(0, dot));
    const def = this.lib.get(part.chip);
    const pinName = name.slice(dot + 1);
    let i = def.inputs.findIndex((p) => p.name === pinName);
    const source = i < 0;
    if (source) i = def.outputs.findIndex((p) => p.name === pinName);
    const { w } = partSize(def);
    return { x: part.x + (source ? w : 0), y: part.y + HEAD + i * PIN_GAP + PIN_GAP / 2, source, width: (source ? def.outputs : def.inputs)[i].width };
  }

  #path(a, b) {
    const reach = Math.max(34, Math.abs(b.x - a.x) * 0.45);
    if (b.x >= a.x - 4) return `M${a.x} ${a.y} C${a.x + reach} ${a.y} ${b.x - reach} ${b.y} ${b.x} ${b.y}`;
    // A wire going back to the left swings below the parts it passes.
    const low = Math.max(a.y, b.y) + 46;
    return `M${a.x} ${a.y} C${a.x + 60} ${a.y} ${a.x + 40} ${low} ${(a.x + b.x) / 2} ${low} S${b.x - 60} ${b.y} ${b.x} ${b.y}`;
  }

  // ---- drawing ----

  render() {
    this.world.replaceChildren();
    this.wireEls = [];
    this.valueEls = new Map();
    const wireLayer = s('g'); const nodeLayer = s('g'); const labelLayer = s('g');
    this.world.append(wireLayer, nodeLayer, labelLayer);

    this.wires.forEach(([from, to], i) => {
      if (this.hidden.has(base(from))) return;
      const a = this.#end(from); const b = this.#end(to);
      const d = this.#path(a, b);
      const line = s('path', { d, class: `wire${a.width > 1 ? ' bus' : ''}${this.selected?.wire === i ? ' selected' : ''}` });
      wireLayer.append(line);
      if (this.editable) wireLayer.append(s('path', { d, class: 'wire-hit', 'data-wire': i }));
      this.wireEls.push({ line, from });
    });

    const pin = (end, x, y, width) => {
      const g = s('g', { class: `pin${this.pending === end ? ' pending' : ''}`, 'data-pin': end, transform: `translate(${x},${y})` },
        s('circle', { class: 'hit', r: 10 }), s('circle', { class: 'dot', r: width > 1 ? 5.5 : 4.5 }));
      if (width > 1) g.append(s('title', { text: `${width} bits` }));
      return g;
    };

    for (const [list, isInput] of [[this.inputs, true], [this.outputs, false]]) {
      for (const p of list) {
        const at = this.pins[p.name];
        const value = s('text', { class: 'io-value', x: PIN_W / 2, y: 28 });
        const g = s('g', { class: `io ${isInput ? 'in' : 'out'}`, 'data-node': `@${p.name}`, transform: `translate(${at.x},${at.y})` },
          s('rect', { width: PIN_W, height: PIN_H, rx: 8 }),
          s('text', { class: 'io-name', x: PIN_W / 2, y: 13, text: p.width > 1 ? `${p.name} [${p.width}]` : p.name }),
          value,
          pin(p.name, isInput ? PIN_W : 0, PIN_H / 2, p.width));
        nodeLayer.append(g);
        this.valueEls.set(p.name, { text: value, width: p.width, box: g });
      }
    }

    for (const part of this.parts) {
      const def = this.lib.get(part.chip);
      const { x, y, w, h: height } = this.#box(part);
      const g = s('g', { class: `part${this.selected?.part === part.id ? ' selected' : ''}${def.primitive ? ' primitive' : ''}`, 'data-node': part.id, transform: `translate(${x},${y})` },
        s('rect', { width: w, height, rx: 8 }),
        s('text', { class: 'part-name', x: w / 2, y: 15, text: def.name }),
        s('title', { text: `${part.id} (${def.name})` }));
      for (const [list, side] of [[def.inputs, 0], [def.outputs, 1]]) {
        list.forEach((p, i) => {
          const py = HEAD + i * PIN_GAP + PIN_GAP / 2;
          g.append(pin(`${part.id}.${p.name}`, side ? w : 0, py, p.width));
          if (!def.primitive) g.append(s('text', { class: `pin-name ${side ? 'right' : 'left'}`, x: side ? w - 9 : 9, y: py + 3.5, text: p.name }));
        });
      }
      nodeLayer.append(g);
    }

    // Numbers on thick wires, next to where they start.
    const labelled = new Set();
    for (const { from } of this.wireEls) {
      const a = this.#end(from);
      if (a.width === 1 || labelled.has(from) || !base(from).includes('.')) continue;
      labelled.add(from);
      const text = s('text', { class: 'bus-value', x: a.x + 8, y: a.y - 5 });
      labelLayer.append(text);
      this.valueEls.set(from, { text, width: a.width });
    }
    this.#transform();
    if (this.values) this.setValues(this.values);
  }

  // values(end) returns the number currently on a wire end, or undefined.
  setValues(values) {
    this.values = values;
    for (const { line, from } of this.wireEls) {
      const v = values(from);
      line.classList.toggle('on', v !== undefined && v !== 0);
    }
    for (const [end, { text, width, box }] of this.valueEls) {
      const v = values(end);
      const content = v === undefined ? '' : width === 1 ? String(v) : width <= 4 ? String(v) : hex(v, width);
      if (text.textContent !== content) text.textContent = content;
      box?.classList.toggle('on', v !== undefined && v !== 0);
    }
  }

  #transform() {
    const { x, y, k } = this.view;
    this.world.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
  }

  // Shows the whole drawing. With minScale, a drawing too big to read is shown
  // from its top left corner instead, for the reader to pan.
  fit({ minScale = 0 } = {}) {
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width) return false;
    const xs = []; const ys = [];
    for (const part of this.parts) {
      const b = this.#box(part);
      xs.push(b.x, b.x + b.w); ys.push(b.y, b.y + b.h);
    }
    for (const at of Object.values(this.pins)) { xs.push(at.x, at.x + PIN_W); ys.push(at.y, at.y + PIN_H); }
    const minX = Math.min(...xs); const maxX = Math.max(...xs);
    const minY = Math.min(...ys); const maxY = Math.max(...ys);
    const k = Math.min(1.3, (rect.width - 30) / (maxX - minX || 1), (rect.height - 40) / (maxY - minY || 1));
    this.view = { k, x: (rect.width - (maxX - minX) * k) / 2 - minX * k, y: (rect.height - (maxY - minY) * k) / 2 - minY * k };
    if (k < minScale) this.view = { k: minScale, x: 12 - minX * minScale, y: 12 - minY * minScale };
    this.#transform();
    return k < minScale; // true when part of the drawing is out of view
  }

  zoom(factor, clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    const px = clientX === undefined ? rect.width / 2 : clientX - rect.left;
    const py = clientY === undefined ? rect.height / 2 : clientY - rect.top;
    const k = Math.min(2.5, Math.max(0.15, this.view.k * factor));
    this.view.x = px - ((px - this.view.x) / this.view.k) * k;
    this.view.y = py - ((py - this.view.y) / this.view.k) * k;
    this.view.k = k;
    this.#transform();
  }

  // ---- editing ----

  // The free place nearest the middle of what is on screen.
  #freeSpot({ w, h: height }) {
    const rect = this.svg.getBoundingClientRect();
    const middle = { x: (rect.width / 2 - this.view.x) / this.view.k - w / 2, y: (rect.height / 2 - this.view.y) / this.view.k - height / 2 };
    const taken = [
      ...this.parts.map((p) => this.#box(p)),
      ...Object.values(this.pins).map((at) => ({ ...at, w: PIN_W, h: PIN_H })),
    ];
    const free = (x, y) => taken.every((b) => x + w + 14 <= b.x || b.x + b.w + 14 <= x || y + height + 14 <= b.y || b.y + b.h + 14 <= y);
    const offsets = [];
    for (let dx = -16; dx <= 16; dx++) for (let dy = -30; dy <= 30; dy++) offsets.push([dx * 24, dy * 16]);
    // Prefer going up or down to going sideways, where the pins are.
    offsets.sort((a, b) => Math.hypot(a[0] * 1.6, a[1]) - Math.hypot(b[0] * 1.6, b[1]));
    const found = offsets.find(([dx, dy]) => free(middle.x + dx, middle.y + dy));
    return found ? { x: middle.x + found[0], y: middle.y + found[1] } : middle;
  }

  addPart(chip, { minScale = 0 } = {}) {
    const def = this.lib.get(chip);
    const stem = chip.toLowerCase();
    let n = 1;
    while (this.parts.some((p) => p.id === `${stem}${n}`)) n++;
    const at = this.#freeSpot(partSize(def));
    this.#remember();
    this.parts.push({ id: `${stem}${n}`, chip, x: Math.round(at.x), y: Math.round(at.y) });
    this.selected = { part: `${stem}${n}` };
    this.#changed();
    // A crowded board grows past the edge: show all of it again.
    const box = this.#box(this.parts.at(-1));
    const { x, y, k } = this.view;
    const least = Math.min(k, minScale);
    const view = this.svg.getBoundingClientRect();
    if (box.x * k + x < 0 || box.y * k + y < 0 || (box.x + box.w) * k + x > view.width || (box.y + box.h) * k + y > view.height) {
      this.fit();
      // Rather than shrink past reading, stay close and move to the new part.
      if (this.view.k < least) {
        this.view = { k: least, x: view.width / 2 - (box.x + box.w / 2) * least, y: view.height / 2 - (box.y + box.h / 2) * least };
        this.#transform();
      }
    }
  }

  connect(a, b) {
    let from = a; let to = b;
    if (!this.#end(from).source) [from, to] = [to, from];
    const out = this.#end(from); const into = this.#end(to);
    if (!out.source || into.source) {
      this.onMessage?.('A wire runs from an output (right side of a part) to an input (left side).');
      return false;
    }
    if (out.width !== into.width) {
      this.onMessage?.(`A ${out.width}-bit output cannot feed a ${into.width}-bit input. Use SPLIT or JOIN.`);
      return false;
    }
    this.#remember();
    this.wires = this.wires.filter(([, t]) => t !== to);
    this.wires.push([from, to]);
    this.selected = null;
    this.#changed();
    return true;
  }

  deleteSelected() {
    if (!this.editable || !this.selected) return;
    this.#remember();
    if (this.selected.wire !== undefined) this.wires.splice(this.selected.wire, 1);
    else {
      const id = this.selected.part;
      this.parts = this.parts.filter((p) => p.id !== id);
      this.wires = this.wires.filter(([a, b]) => !a.startsWith(`${id}.`) && !b.startsWith(`${id}.`));
    }
    this.selected = null;
    this.#changed();
  }

  #world(e) {
    const rect = this.svg.getBoundingClientRect();
    return { x: (e.clientX - rect.left - this.view.x) / this.view.k, y: (e.clientY - rect.top - this.view.y) / this.view.k };
  }

  #pinNear(x, y, reach = 16) {
    let best = null;
    for (const pin of this.svg.querySelectorAll('[data-pin]')) {
      const box = pin.querySelector('.dot').getBoundingClientRect();
      const distance = Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
      if (distance <= reach) { best = pin; reach = distance; }
    }
    return best;
  }

  #down(e) {
    if (e.button > 0) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.svg.setPointerCapture(e.pointerId);
    if (this.pointers.size === 2) {
      this.#dropTemp();
      const [p, q] = [...this.pointers.values()];
      this.drag = { mode: 'pinch', distance: Math.hypot(p.x - q.x, p.y - q.y) };
      return;
    }
    const target = e.target;
    let pin = this.editable && target.closest('[data-pin]');
    // A fingertip is wide and pins are small: take the nearest one.
    if (!pin && this.editable && e.pointerType === 'touch') pin = this.#pinNear(e.clientX, e.clientY);
    const node = target.closest('[data-node]');
    const wire = target.closest('[data-wire]');
    const start = { x: e.clientX, y: e.clientY, moved: false };
    if (pin) this.drag = { ...start, mode: 'wire', pin: pin.getAttribute('data-pin') };
    else if (node) {
      const id = node.getAttribute('data-node');
      const item = id[0] === '@' ? this.pins[id.slice(1)] : this.parts.find((p) => p.id === id);
      const at = this.#world(e);
      this.drag = { ...start, mode: 'node', id, item, dx: at.x - item.x, dy: at.y - item.y, before: JSON.stringify(this.circuit()) };
    } else if (wire) this.drag = { ...start, mode: 'select-wire', wire: Number(wire.getAttribute('data-wire')) };
    else this.drag = { ...start, mode: 'pan', vx: this.view.x, vy: this.view.y };
  }

  #move(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const drag = this.drag;
    if (!drag) return;
    if (drag.mode === 'pinch') {
      const [p, q] = [...this.pointers.values()];
      if (!q) return;
      const distance = Math.hypot(p.x - q.x, p.y - q.y);
      this.zoom(distance / drag.distance, (p.x + q.x) / 2, (p.y + q.y) / 2);
      drag.distance = distance;
      return;
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    if (drag.mode === 'pan') {
      this.view.x = drag.vx + e.clientX - drag.x;
      this.view.y = drag.vy + e.clientY - drag.y;
      this.#transform();
    } else if (drag.mode === 'node') {
      const at = this.#world(e);
      drag.item.x = Math.round(at.x - drag.dx);
      drag.item.y = Math.round(at.y - drag.dy);
      this.render();
    } else if (drag.mode === 'wire') {
      const a = this.#end(drag.pin);
      const b = this.#world(e);
      this.temp ||= this.world.appendChild(s('path', { class: 'wire temp' }));
      this.temp.setAttribute('d', this.#path(a, b));
    }
  }

  #dropTemp() {
    this.temp?.remove();
    this.temp = null;
  }

  #cancel(e) {
    this.pointers.delete(e.pointerId);
    this.#dropTemp();
    this.drag = null;
  }

  #up(e) {
    this.pointers.delete(e.pointerId);
    const drag = this.drag;
    if (drag?.mode === 'pinch') { if (!this.pointers.size) this.drag = null; return; }
    this.drag = null;
    this.#dropTemp();
    if (!drag) return;
    if (drag.mode === 'wire') {
      let under = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pin]');
      if (!under && e.pointerType === 'touch') under = this.#pinNear(e.clientX, e.clientY);
      const other = under && this.svg.contains(under) ? under.getAttribute('data-pin') : null;
      if (other && other !== drag.pin) { this.pending = null; this.connect(drag.pin, other); return; }
      // A tap: remember this pin, or finish a wire started by an earlier tap.
      if (this.pending && this.pending !== drag.pin) {
        const first = this.pending;
        this.pending = null;
        if (!this.connect(first, drag.pin)) this.render();
      } else {
        this.pending = this.pending === drag.pin ? null : drag.pin;
        this.render();
      }
    } else if (drag.mode === 'node') {
      if (drag.moved) {
        this.history.push(drag.before);
        this.onChange?.({ moved: true });
        return;
      }
      if (drag.id[0] === '@') {
        const name = drag.id.slice(1);
        if (this.inputs.some((p) => p.name === name)) this.onToggle?.(name);
        return;
      }
      if (this.editable) { this.selected = { part: drag.id }; this.render(); }
      this.onOpen?.(drag.id);
    } else if (drag.mode === 'select-wire') {
      this.selected = { wire: drag.wire };
      this.render();
    } else if (!drag.moved) {
      this.selected = null;
      this.pending = null;
      this.render();
    }
  }
}
