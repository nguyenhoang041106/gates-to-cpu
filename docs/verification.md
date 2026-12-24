# Verification

## What is checked, and against what

| Part | Independent answer | Size of the check |
|---|---|---|
| 8-bit adder | JavaScript addition | all 131,072 input combinations |
| ALU | JavaScript arithmetic | all 1,048,576 combinations of a, b, operation and carry |
| Register file, stack, flip-flop from NAND | hand-written expectations | `tests/library.test.js` |
| Processor | `src/cpu/emulator.js`, which shares no logic with the gates | 80,000 random instructions compared one by one |
| Processor with NAND flip-flops | the emulator, started from the same power-up state | 3 random programs of 1,500 cycles |
| Longest gate chain | a separate recursive walk | adder, ALU and processor |
| Exported gates | Icarus Verilog 12.0 | 4 random programs of 5,000 cycles and every program in `src/programs` for 30,000 cycles |
| Calculator | a JavaScript model of a pocket calculator | 400 random key sequences on the emulator, plus sums on the gates |
| Snake | a JavaScript model of the game | 30 games on the emulator, 120 moves on the gates |
| Bounce | a JavaScript model of its rules | a 600-move rally, 25 games with random keys, a miss on the gates |
| Course checks | specifications written apart from the solutions | every solution passes; an empty drawing fails |
| Hand assembly level | eight words worked out from the encoding table | `tests/review.test.js` |
| Interface | Chrome at 1366 px and 375 px | `tests/e2e/run.mjs` |

## Checking the checks

- Four single-gate mistakes were put into the chip library (adder carry, shift wiring,
  flip-flop, stack multiplexer). Each made tests fail.
- One NAND was turned into AND in the Verilog export. All four random comparisons failed.
- Every wire of the processor and datapath level solutions was removed one at a time.
  The first run found several removals that still passed; the checks were strengthened
  until all 61 and 36 removals were caught.

## Independent review

A second AI agent, given the requirements but not the history of the build, reviewed commit
0d1d913. Its findings are summarised in `PROGRESS.md`, and each fix has a test. It is a model
checking a model, not a person checking the work. A second agent reviewed the changes made
after that commit; the fixes for its findings were not reviewed again.

## Running them

```sh
npm install
npm test          # unit tests
npm run verilog   # needs iverilog; prints SKIPPED without it
npm run e2e       # needs Google Chrome
```

## Limits

- Tests are examples, not proof.
- The Verilog comparison checks the gate list and the flip-flop behaviour. It says nothing
  about timing: every gate is simulated as instant.
- The emulator and the gate circuit were written by the same author from the same idea of
  what each instruction means. A wrong idea would be copied into both.
- The interface was tried only in Chrome, with simulated touch. No physical phone,
  Safari or Firefox.
