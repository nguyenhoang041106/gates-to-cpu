// Fast simulator for synchronous circuits. Gates are sorted once so that each is
// computed after its inputs, then evaluated straight through. Every net holds a
// 32-bit word, so 32 independent test cases can run at once.

export class Compiled {
  constructor(net, { clock = 'clk' } = {}) {
    this.net = net;
    const clockNet = net.inputs[clock] ? net.inputs[clock][0] : -1;
    for (const f of net.dffs) {
      if (f.clk !== clockNet) throw new Error(`flip-flop ${f.path} is not on the clock "${clock}"; use the event simulator`);
    }
    this.v = new Int32Array(net.netCount);
    this.order = levelize(net);
    this.all = pack(net, this.order);
    this.cones = new Map();
    this.q = new Int32Array(net.dffs.length);
    this.reset();
  }

  reset() {
    this.v.fill(0);
    for (const [n, value] of this.net.consts) this.v[n] = value ? -1 : 0;
    this.eval();
  }

  set(name, value) {
    const nets = this.#pin(this.net.inputs, name);
    for (let i = 0; i < nets.length; i++) this.v[nets[i]] = (value >>> i) & 1 ? -1 : 0;
  }

  get(name) {
    const nets = this.#pin(this.net.outputs[name] ? this.net.outputs : this.net.inputs, name);
    let value = 0;
    for (let i = 0; i < nets.length; i++) value |= (this.v[nets[i]] & 1) << i;
    return value >>> 0;
  }

  // lanes[i] is the word for bit i of the pin.
  setLanes(name, lanes) {
    const nets = this.#pin(this.net.inputs, name);
    for (let i = 0; i < nets.length; i++) this.v[nets[i]] = lanes[i];
  }

  getLanes(name) {
    return this.#pin(this.net.outputs, name).map((n) => this.v[n]);
  }

  eval() { run(this.v, this.all); }

  // Re-evaluates only the gates that depend on one input.
  evalFrom(name) {
    let cone = this.cones.get(name);
    if (!cone) {
      const dirty = new Set(this.net.inputs[name]);
      const list = [];
      for (const g of this.order) {
        const [a, b, out] = this.net.gates[g];
        if (dirty.has(a) || dirty.has(b)) { dirty.add(out); list.push(g); }
      }
      cone = pack(this.net, list);
      this.cones.set(name, cone);
    }
    run(this.v, cone);
  }

  // Clock edge: every flip-flop takes its input at the same moment.
  latch() {
    const { v, q } = this;
    const { dffs } = this.net;
    for (let i = 0; i < dffs.length; i++) q[i] = v[dffs[i].d];
    for (let i = 0; i < dffs.length; i++) v[dffs[i].q] = q[i];
  }

  tick() {
    this.eval();
    this.latch();
    this.eval();
  }

  #pin(table, name) {
    if (!table[name]) throw new Error(`no pin "${name}"`);
    return table[name];
  }
}

function levelize(net) {
  const producer = new Int32Array(net.netCount).fill(-1);
  net.gates.forEach((g, i) => { producer[g[2]] = i; });
  const waiting = new Int32Array(net.gates.length);
  const users = Array.from({ length: net.gates.length }, () => []);
  net.gates.forEach(([a, b], i) => {
    for (const n of a === b ? [a] : [a, b]) {
      if (producer[n] >= 0) { waiting[i]++; users[producer[n]].push(i); }
    }
  });
  const order = [];
  for (let i = 0; i < net.gates.length; i++) if (waiting[i] === 0) order.push(i);
  for (let k = 0; k < order.length; k++) {
    for (const u of users[order[k]]) if (--waiting[u] === 0) order.push(u);
  }
  if (order.length !== net.gates.length) throw new Error('combinational loop: the circuit feeds back into itself without a flip-flop');
  return order;
}

function pack(net, list) {
  const code = new Int32Array(list.length * 3);
  list.forEach((g, i) => code.set(net.gates[g], i * 3));
  return code;
}

function run(v, code) {
  for (let i = 0; i < code.length; i += 3) v[code[i + 2]] = ~(v[code[i]] & v[code[i + 1]]);
}
