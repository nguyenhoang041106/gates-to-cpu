# How it works

A plain-language walk from one kind of gate to a game.

## 1. One gate

A **NAND** gate has two inputs. Its output is 0 only when both inputs are 1. It is the
only combining gate the simulator knows. NOT, AND, OR and XOR are small circuits of
NAND gates, and everything above is built from those. NAND is enough because NOT and
AND can both be made from it, and NOT, AND and OR can express any truth table.

A circuit is stored as data: a list of parts and a list of wires. A part can itself be a
circuit, so a full adder is used eight times to make an 8-bit adder without being drawn
eight times.

## 2. Simulating

Before running, the hierarchy is **flattened**: every block is replaced by its contents
until only NAND gates, flip-flops and constants remain, each connected to numbered wires.

There are two simulators.

- **Compiled.** The gates are sorted so that each comes after the gates feeding it. One
  pass through the list then computes the whole circuit. It is fast, but it cannot handle
  a gate that feeds back into itself.
- **Event-driven.** A gate is recomputed only when one of its inputs changes. Feedback
  works, so a memory cell built from two NAND gates really remembers. If the changes
  never die out, the circuit is reported as oscillating.

The course editor uses the event-driven one. The processor uses the compiled one.

## 3. Arithmetic

Adding two bits gives a sum (XOR) and a carry (AND). A full adder also takes a carry in.
Eight full adders in a row, each passing its carry to the next, add two bytes. To
subtract, flip every bit of the second number and set the first carry to 1: that is
two's complement, so one adder does both jobs.

## 4. Memory

Two NAND gates feeding each other hold one bit (a latch). Adding an enable input gives a
D latch, which follows its input while enabled. Two D latches in a row, enabled in turn,
make a **flip-flop**: it copies its input only at the moment the clock rises.

The course builds all of this from NAND gates. In the running processor the D flip-flop
is a primitive of the simulator, because feedback loops would rule out the fast
compiled simulator. To show that nothing depends on that shortcut, one test rebuilds the
whole processor with every flip-flop made from NAND gates (3964 gates and no primitives
but constants) and runs it against the emulator.

That test also shows something a drawing hides. The processor has no **reset** line, so
those flip-flops power up holding whatever the gates settle to, which in this simulator
is 1 in every bit: the program counter starts at 4095, not 0. The fast simulator simply
starts every flip-flop at 0. Real hardware would need a reset signal.

## 5. The processor

Each clock cycle, in order:

1. The **program counter** gives an address; program memory returns a 16-bit instruction.
2. **FIELDS** cuts it into opcode, register numbers and constants.
3. **CONTROL** turns the opcode into on/off signals: write a register? read memory? jump?
4. The **register file** puts out two registers.
5. The **ALU** computes. All its operations run side by side and multiplexers pick one.
6. The result, a constant or a byte from memory is written back to a register.
7. **BRANCH** decides whether to jump, and **NEXTPC** picks the next address.
8. The clock rises and every flip-flop takes its new value at the same moment.

This is a **single-cycle** design: simple to follow, but the slowest instruction would
set the clock speed in real hardware.

The longest chain of gates a signal crosses between a start point (a flip-flop, the
instruction or a byte from memory) and an end point is 66 NAND gates. It starts at the
instruction: decoding it and choosing which registers to read comes first. A load is slower
still in real hardware, because the trip through data memory is outside this count.

The processor is 2461 NAND gates and 167 flip-flops. Program memory, data memory and the
devices are ordinary JavaScript.

## 6. The assembler

It reads the source twice. The first pass counts instructions, so every label gets an
address, even one used before it appears. The second pass turns each line into a 16-bit
word. Short forms such as `MOV` become real instructions here.

## 7. Programs

- **Calculator.** The processor is 8-bit and has no multiply or divide. Numbers are kept
  as two bytes and added with `ADD` then `ADC`. Multiplication is shift-and-add, division
  is shift-and-subtract, and signs are handled separately.
- **Snake.** The body is a ring of positions in memory: add a head, remove the tail. A
  position is one byte, row in the top half and column in the bottom half, so moving down
  is adding 16. The game reads the timer to move at a steady pace.
- **Bounce.** A ball and a three-square paddle. Direction is stored as 1 or 255, which is
  -1 in eight bits, so moving is always an addition.

## 8. Speed

On the two-core cloud machine used to build this, Node ran the gate-level processor at
about 95,000 clock cycles per second, and the software emulator about 300 times faster.
In the browser the default speed for games is 20,000 cycles per second.

## Likely interview questions

**Why NAND?** It is functionally complete: every logic function can be built from it. In
CMOS it is also a natural, cheap gate. Real chips still use many kinds of cell, so the
gate count here is not what a chip designer would get.

**Why two simulators?** Levelizing gives a fixed amount of work per cycle and is fast,
but needs a circuit without combinational loops. Latches are loops, so the lessons about
memory need event-driven simulation.

**What does levelizing do?** It is a topological sort of the gates. If some gates can
never be placed, they form a loop, and that is reported as an error.

**How do you know the processor is correct?** Three independent sources: a software
emulator of the instruction set run in lockstep, JavaScript models of the programs'
behaviour, and Icarus Verilog simulating the exported gates. Single gates were also
broken on purpose to check that the tests notice. See `verification.md`. It is testing,
not proof.

**Why is r0 always zero?** It gives many instructions for free: `MOV` is `ADD` with r0,
`CMP` is `SUB` writing to r0, and `[KEY]` is an offset from r0.

**Why does carry mean "no borrow" after subtraction?** The hardware computes
`a + NOT b + 1` and reports the adder's carry out. It is 1 exactly when `a >= b`.

**What limits the clock speed of a single-cycle processor?** The longest path from one
clock edge to the next. Inside this processor it is 66 gates: decode the instruction, read
the registers, ripple the carry through the adder, then select and write back. A load is
worse, because data memory sits in the middle of it: the ALU makes the address, the memory
answers, and the answer still has to reach a register. A carry-lookahead adder or a
pipeline would shorten the path.

**How does your processor reset?** It does not. The simulator starts every flip-flop at
zero. With flip-flops built from gates they start at 1, so real hardware would need a
reset input that clears at least the program counter.

**Why is the call stack in hardware?** Without it `CALL` would need somewhere to put the
return address and a stack pointer. Eight registers in a line are simple, at the price of
a fixed depth.

**What would you add next?** Interrupts for the keyboard, instruction memory that can be
written, a multiply instruction, or a pipeline with hazard handling.

**What was hardest to get right?** Checks that look thorough but miss a missing wire.
Removing wires one at a time from the processor level showed several that no test
noticed, so more test programs were added until every removal was caught.
