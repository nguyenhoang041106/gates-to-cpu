# Gates to CPU

A digital logic simulator in the browser, and a small computer built in it from NAND
gates: processor, assembler, programs and a course that teaches each step.

- **Learn**: 30 levels, from NOT out of NAND to assembling by hand and writing programs for your
  own processor.
- **Computer**: run a calculator, a snake game and other programs on the gate circuit,
  step through them, and open the processor down to its gates.
- **Workbench**: build any circuit, including your own memory.

The processor is 2461 NAND gates and 167 flip-flops. No build step, no runtime
dependencies, no server side.

## Run it

```sh
npm run serve     # then open http://127.0.0.1:8080/
```

Any static file server works; opening `index.html` straight from disk does not, because
browsers block JavaScript modules there.

## Test it

```sh
npm install
npm test
npm run verilog   # optional, needs Icarus Verilog
npm run e2e       # needs Google Chrome
```

## Layout

| Path | Contents |
|---|---|
| `src/sim/` | circuits, flattening, the two simulators, the chip library |
| `src/cpu/` | instruction set, emulator, gate-level processor, devices |
| `src/asm/` | assembler |
| `src/programs/` | programs in assembly |
| `src/levels/` | the course and its checks |
| `src/ui/` | the web interface |
| `tools/` | static server, Verilog export and cross-check |
| `tests/` | unit and browser tests |

## Documents

- [How it works](docs/how-it-works.md), with likely interview questions
- [Instruction set and assembler](docs/isa.md)
- [Verification](docs/verification.md)
- [Decisions](docs/decisions.md)
- [Progress](PROGRESS.md)

This project was built in unattended sessions with AI assistance and reviewed by AI
agents. Read `docs/verification.md` before relying on it.
