// Expands a chip, and every chip inside it, into NAND gates and D flip-flops
// joined by numbered nets.
import { getChip, pinOf } from './chip.js';

const END = /^([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?(?:\[(\d+)(?::(\d+))?\])?$/;

export function parseEnd(text) {
  const m = END.exec(text);
  if (!m) throw new Error(`bad wire end "${text}"`);
  const [, first, second, hi, lo] = m;
  return {
    part: second ? first : null,
    pin: second || first,
    hi: hi === undefined ? null : Number(hi),
    lo: hi === undefined ? null : Number(lo === undefined ? hi : lo),
  };
}

// With { probes: true } the result also says which nets every pin of every part
// landed on, at every depth, so that a drawing can show live values.
export function flatten(lib, top, { probes = false } = {}) {
  const def = typeof top === 'string' ? getChip(lib, top) : top;
  const parent = [];
  const newNet = () => parent.push(parent.length) - 1;
  const find = (n) => {
    while (parent[n] !== n) {
      parent[n] = parent[parent[n]];
      n = parent[n];
    }
    return n;
  };
  const union = (a, b) => { parent[find(a)] = find(b); };
  const bus = (width) => Array.from({ length: width }, newNet);

  const gates = []; // [a, b, out]
  const dffs = []; // {d, clk, q, path}
  const consts = []; // [net, value]
  let dffIndex = 0;

  // portNets: pin name -> nets, supplied by the enclosing chip.
  function instantiate(chip, portNets, path, stack) {
    if (chip.primitive) {
      if (chip.name === 'NAND') gates.push([portNets.a[0], portNets.b[0], portNets.out[0]]);
      else if (chip.name === 'DFF') dffs.push({ d: portNets.d[0], clk: portNets.clk[0], q: portNets.q[0], path: path || `dff${dffIndex++}` });
      else consts.push([portNets.out[0], chip.name === 'HIGH' ? 1 : 0]);
      return;
    }
    if (stack.includes(chip.name)) throw new Error(`chip "${chip.name}" contains itself`);
    const inner = [...stack, chip.name];
    const partNets = new Map();
    for (const part of chip.parts) {
      if (partNets.has(part.id)) throw new Error(`${chip.name}: two parts called "${part.id}"`);
      const child = getChip(lib, part.chip);
      const nets = {};
      for (const p of [...child.inputs, ...child.outputs]) nets[p.name] = bus(p.width);
      partNets.set(part.id, { nets, child });
    }

    const resolve = (text, asSource) => {
      const end = parseEnd(text);
      let nets; let pinDef;
      if (end.part === null) {
        pinDef = pinOf(chip, end.pin);
        const isInput = chip.inputs.some((p) => p.name === end.pin);
        if (!pinDef || isInput !== asSource) throw new Error(`${chip.name}: "${text}" cannot be a wire ${asSource ? 'source' : 'destination'}`);
        nets = portNets[end.pin];
      } else {
        const entry = partNets.get(end.part);
        if (!entry) throw new Error(`${chip.name}: no part "${end.part}"`);
        pinDef = pinOf(entry.child, end.pin);
        const isOutput = entry.child.outputs.some((p) => p.name === end.pin);
        if (!pinDef || isOutput !== asSource) throw new Error(`${chip.name}: "${text}" cannot be a wire ${asSource ? 'source' : 'destination'}`);
        nets = entry.nets[end.pin];
      }
      if (end.lo === null) return nets;
      if (end.hi >= nets.length || end.lo > end.hi) throw new Error(`${chip.name}: slice out of range in "${text}"`);
      return nets.slice(end.lo, end.hi + 1);
    };

    for (const [from, to] of chip.wires) {
      const a = resolve(from, true);
      const b = resolve(to, false);
      if (a.length !== b.length) throw new Error(`${chip.name}: width mismatch ${from} (${a.length}) -> ${to} (${b.length})`);
      // Each destination bit may be wired once; union-find alone would hide that.
      for (let i = 0; i < a.length; i++) {
        if (wired.has(b[i])) throw new Error(`${chip.name}: "${to}" is driven by two wires`);
        wired.add(b[i]);
        union(a[i], b[i]);
      }
    }
    for (const part of chip.parts) {
      const { nets, child } = partNets.get(part.id);
      const childPath = path ? `${path}.${part.id}` : part.id;
      if (probes) probed.set(childPath, nets);
      instantiate(child, nets, childPath, inner);
    }
  }

  const wired = new Set();
  const probed = new Map();
  const inputs = {}; const outputs = {};
  const topNets = {};
  for (const p of def.inputs) topNets[p.name] = inputs[p.name] = bus(p.width);
  for (const p of def.outputs) topNets[p.name] = outputs[p.name] = bus(p.width);
  instantiate(def, topNets, '', []);

  // Renumber the merged nets densely.
  const ids = new Map();
  const id = (n) => {
    const root = find(n);
    if (!ids.has(root)) ids.set(root, ids.size);
    return ids.get(root);
  };
  const map = (list) => list.map(id);
  const net = {
    name: def.name,
    inputs: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, map(v)])),
    outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, map(v)])),
    gates: gates.map(map),
    dffs: dffs.map((f) => ({ d: id(f.d), clk: id(f.clk), q: id(f.q), path: f.path })),
    consts: consts.map(([n, v]) => [id(n), v]),
    // Where every top-level part pin ended up, for showing live values.
    netCount: 0,
  };
  if (probes) {
    net.probes = new Map([...probed].map(([path, nets]) => [path,
      Object.fromEntries(Object.entries(nets).map(([pin, list]) => [pin, map(list)]))]));
  }
  net.netCount = ids.size;
  net.gateCount = net.gates.length;
  net.dffCount = net.dffs.length;

  const driven = new Uint8Array(net.netCount);
  const drive = (n) => {
    if (driven[n]) throw new Error(`${def.name}: a net is driven by two outputs`);
    driven[n] = 1;
  };
  for (const list of Object.values(net.inputs)) list.forEach(drive);
  for (const g of net.gates) drive(g[2]);
  for (const f of net.dffs) drive(f.q);
  for (const [n] of net.consts) drive(n);
  return net;
}
