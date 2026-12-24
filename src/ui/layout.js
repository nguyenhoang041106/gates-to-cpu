// Places the parts of a circuit in columns, so that signals mostly run from left
// to right. Used for solutions and for looking inside chips.

export const PIN_GAP = 20;
export const HEAD = 22;
const TALLEST = 620;

export function partSize(def) {
  const rows = Math.max(def.inputs.length, def.outputs.length, 1);
  const longest = (list) => list.reduce((n, p) => Math.max(n, p.name.length), 0);
  const pinText = def.primitive ? 0 : (longest(def.inputs) + longest(def.outputs)) * 7 + 30;
  const w = Math.max(64, def.name.length * 9 + 24, pinText);
  return { w, h: HEAD + rows * PIN_GAP + 4 };
}

const partOf = (end) => (end.includes('.') ? end.slice(0, end.indexOf('.')) : null);
const pinName = (end) => end.replace(/\[.*$/, '');

export function layout(lib, def) {
  const ids = def.parts.map((p) => p.id);
  const inputs = new Map(ids.map((id) => [id, []]));
  for (const [from, to] of def.wires) {
    const a = partOf(from); const b = partOf(to);
    if (a && b && a !== b) inputs.get(b).push(a);
  }

  // Column of a part: one more than the furthest part feeding it. Wires that
  // close a loop are ignored.
  const column = new Map();
  const visiting = new Set();
  const depth = (id) => {
    if (column.has(id)) return column.get(id);
    visiting.add(id);
    let d = 1;
    for (const from of inputs.get(id)) if (!visiting.has(from)) d = Math.max(d, depth(from) + 1);
    visiting.delete(id);
    column.set(id, d);
    return d;
  };
  ids.forEach(depth);

  const columns = [];
  for (const part of def.parts) (columns[column.get(part.id)] ||= []).push(part);
  const places = { parts: {}, pins: {} };
  const centre = new Map();
  const PIN_H = 34;
  def.inputs.forEach((p, i) => {
    places.pins[p.name] = { x: 0, y: i * (PIN_H + 16) };
    centre.set(p.name, i * (PIN_H + 16) + PIN_H / 2);
  });

  // Where the signals feeding a part come from, on average.
  const pull = (id) => {
    const ys = [];
    for (const [from, to] of def.wires) {
      if (partOf(to) !== id) continue;
      const key = partOf(from) ?? pinName(from);
      if (centre.has(key)) ys.push(centre.get(key));
    }
    return ys.length ? ys.reduce((a, b) => a + b) / ys.length : Infinity;
  };

  // A chip drawn by hand keeps its positions; only the pins are worked out.
  const byHand = def.parts.length > 0 && def.parts.every((p) => p.x !== undefined);
  let x = 120;
  if (byHand) {
    let right = 0;
    for (const p of def.parts) {
      const size = partSize(lib.get(p.chip));
      places.parts[p.id] = { x: p.x, y: p.y };
      centre.set(p.id, p.y + size.h / 2);
      right = Math.max(right, p.x + size.w);
    }
    x = right + 70;
  }
  for (let c = 1; !byHand && c < columns.length; c++) {
    const list = (columns[c] || []).map((p) => ({ p, want: pull(p.id), size: partSize(lib.get(p.chip)) }));
    list.sort((a, b) => a.want - b.want);
    // A very long column, such as twelve flip-flops, is folded into several.
    const length = list.reduce((sum, { size }) => sum + size.h + 18, 0);
    const folds = Math.max(1, Math.ceil(length / TALLEST));
    const each = Math.ceil(list.length / folds);
    for (let fold = 0; fold < folds; fold++) {
      let y = 0;
      let width = 0;
      for (const { p, want, size } of list.slice(fold * each, (fold + 1) * each)) {
        // Folded columns are packed from the top, so they stay short.
        if (folds === 1 && Number.isFinite(want)) y = Math.max(y, want - size.h / 2);
        places.parts[p.id] = { x, y: Math.round(y) };
        centre.set(p.id, y + size.h / 2);
        y += size.h + 18;
        width = Math.max(width, size.w);
      }
      x += width + (fold === folds - 1 ? 70 : 30);
    }
  }

  let y = 0;
  const sources = (name) => def.wires.filter(([, to]) => pinName(to) === name).map(([from]) => centre.get(partOf(from) ?? pinName(from))).filter((v) => v !== undefined);
  for (const p of def.outputs) {
    const ys = sources(p.name);
    if (ys.length) y = Math.max(y, ys.reduce((a, b) => a + b) / ys.length - PIN_H / 2);
    places.pins[p.name] = { x, y: Math.round(y) };
    y += PIN_H + 16;
  }
  return places;
}
