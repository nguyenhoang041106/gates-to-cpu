// Event-driven simulator: a gate is recomputed only when one of its inputs
// changes. It copes with feedback, so latches built from NAND gates remember, and
// it reports a circuit that never settles.

export class EventSim {
  constructor(net) {
    this.net = net;
    this.v = new Uint8Array(net.netCount);
    this.gateUsers = Array.from({ length: net.netCount }, () => []);
    net.gates.forEach(([a, b], i) => {
      this.gateUsers[a].push(i);
      if (b !== a) this.gateUsers[b].push(i);
    });
    this.clockUsers = Array.from({ length: net.netCount }, () => []);
    net.dffs.forEach((f, i) => this.clockUsers[f.clk].push(i));
    this.queue = [];
    this.queued = new Uint8Array(net.gates.length);
    this.reset();
  }

  reset() {
    this.v.fill(0);
    this.state = new Uint8Array(this.net.dffs.length);
    this.pending = [];
    this.queue = [];
    this.queued.fill(0);
    for (const [n, value] of this.net.consts) this.v[n] = value;
    for (let i = 0; i < this.net.gates.length; i++) this.#schedule(i);
    this.stable = true;
    this.eval();
  }

  set(name, value) {
    const nets = this.net.inputs[name];
    if (!nets) throw new Error(`no pin "${name}"`);
    nets.forEach((n, i) => this.#write(n, (value >>> i) & 1));
  }

  get(name) {
    const nets = this.net.outputs[name] || this.net.inputs[name];
    if (!nets) throw new Error(`no pin "${name}"`);
    return nets.reduce((acc, n, i) => acc | (this.v[n] << i), 0) >>> 0;
  }

  // Runs until nothing changes. { stable: false } means the circuit oscillates.
  eval() {
    let budget = 50 * (this.net.gates.length + this.net.dffs.length) + 1000;
    const { gates } = this.net;
    let head = 0;
    for (;;) {
      while (head < this.queue.length) {
        if (budget-- <= 0) {
          this.queue = [];
          this.queued.fill(0);
          this.stable = false;
          return { stable: false };
        }
        const g = this.queue[head++];
        this.queued[g] = 0;
        const [a, b, out] = gates[g];
        this.#write(out, this.v[a] & this.v[b] ? 0 : 1);
      }
      this.queue = [];
      head = 0;
      if (this.pending.length === 0) break;
      const updates = this.pending;
      this.pending = [];
      for (const [i, value] of updates) {
        this.state[i] = value;
        this.#write(this.net.dffs[i].q, value);
      }
    }
    this.stable = true;
    return { stable: true };
  }

  // One full clock cycle on a clock pin.
  tick(clock = 'clk') {
    this.set(clock, 0); this.eval();
    this.set(clock, 1); this.eval();
    this.set(clock, 0); return this.eval();
  }

  #schedule(g) {
    if (!this.queued[g]) { this.queued[g] = 1; this.queue.push(g); }
  }

  #write(n, value) {
    if (this.v[n] === value) return;
    this.v[n] = value;
    for (const g of this.gateUsers[n]) this.#schedule(g);
    // Rising edge: remember what each flip-flop saw at that moment.
    if (value === 1) for (const i of this.clockUsers[n]) this.pending.push([i, this.v[this.net.dffs[i].d]]);
  }
}
