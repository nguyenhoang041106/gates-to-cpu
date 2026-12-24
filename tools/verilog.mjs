// Writes the flattened netlist as Verilog, using Verilog's own nand primitive.
export function toVerilog(net, moduleName = 'cpu') {
  const ports = [];
  const body = [];
  const w = (n) => `n${n}`;
  body.push(`  wire ${Array.from({ length: net.netCount }, (_, i) => w(i)).join(', ')};`);
  for (const [name, nets] of Object.entries(net.inputs)) {
    ports.push(`input ${nets.length > 1 ? `[${nets.length - 1}:0] ` : ''}${name}`);
    nets.forEach((n, i) => body.push(`  assign ${w(n)} = ${name}${nets.length > 1 ? `[${i}]` : ''};`));
  }
  for (const [name, nets] of Object.entries(net.outputs)) {
    ports.push(`output ${nets.length > 1 ? `[${nets.length - 1}:0] ` : ''}${name}`);
    nets.forEach((n, i) => body.push(`  assign ${name}${nets.length > 1 ? `[${i}]` : ''} = ${w(n)};`));
  }
  net.gates.forEach(([a, b, out], i) => body.push(`  nand g${i} (${w(out)}, ${w(a)}, ${w(b)});`));
  net.consts.forEach(([n, value]) => body.push(`  assign ${w(n)} = 1'b${value};`));
  net.dffs.forEach((f, i) => {
    body.push(`  reg ff${i} = 1'b0; // ${f.path}`);
    body.push(`  always @(posedge ${w(f.clk)}) ff${i} <= ${w(f.d)};`);
    body.push(`  assign ${w(f.q)} = ff${i};`);
  });
  return `module ${moduleName} (${ports.join(', ')});\n${body.join('\n')}\nendmodule\n`;
}
