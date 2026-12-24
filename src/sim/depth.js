// The longest chain of gates a signal passes through between two clock edges.
// In real hardware this chain sets the highest clock frequency.
export function longestChain(net) {
  const producer = new Map(net.gates.map((g, i) => [g[2], i]));
  const users = new Map();
  const waiting = net.gates.map(([a, b], i) => {
    let count = 0;
    for (const n of new Set([a, b])) {
      if (!producer.has(n)) continue;
      count++;
      if (!users.has(n)) users.set(n, []);
      users.get(n).push(i);
    }
    return count;
  });
  const level = new Map(); // net -> gates on the longest way to it
  const ready = net.gates.map((_, i) => i).filter((i) => waiting[i] === 0);
  for (let k = 0; k < ready.length; k++) {
    const [a, b, out] = net.gates[ready[k]];
    level.set(out, 1 + Math.max(level.get(a) || 0, level.get(b) || 0));
    for (const u of users.get(out) || []) if (--waiting[u] === 0) ready.push(u);
  }
  if (ready.length !== net.gates.length) throw new Error('the circuit has a loop');
  return Math.max(0, ...level.values());
}
