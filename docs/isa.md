# Instruction set and assembler

## The machine

| Thing | Size |
|---|---|
| Instruction | 16 bits |
| Data | 8 bits |
| Registers | `r0` to `r7`; `r0` always reads 0 |
| Program counter | 12 bits |
| Program memory | 4096 instructions, separate from data memory |
| Data memory | addresses `0x00` to `0xEF`; `0xF0` to `0xFF` belong to devices |
| Call stack | 8 return addresses, held in the processor |
| Flags | Z (result was zero), C (carry), N (top bit of the result) |

Every instruction takes one clock cycle.

After `SUB`, `SBC`, `CMP` and `CMPI`, C = 1 means **no borrow**: the first number was at
least as large as the second, both read as unsigned.

## Encoding

Bits 15 to 12 are the opcode. `rd` is bits 11 to 9, `rs` bits 8 to 6, `rt` bits 5 to 3.

| Opcode | Instruction | Other bits | Effect | Flags |
|---|---|---|---|---|
| 0 | `ADD ADC SUB SBC AND OR XOR SHR` | function in bits 2 to 0 | `rd = rs op rt` (`SHR`: `rd = rs >> 1`) | Z C N |
| 1 | `LDI rd, n` | n in bits 7 to 0 | `rd = n` | none |
| 2 | `ADDI rd, n` | n | `rd = rd + n` | Z C N |
| 3 | `CMPI rd, n` | n | compare `rd - n` | Z C N |
| 4 | `LD rd, [rs + k]` | k in bits 5 to 0, -32 to 31 | `rd = memory[rs + k]` | none |
| 5 | `ST rd, [rs + k]` | k | `memory[rs + k] = rd` | none |
| 6 | `JMP a` | a in bits 11 to 0 | jump | none |
| 7 | `JZ a` (`JEQ`) | a | jump if Z | none |
| 8 | `JNZ a` (`JNE`) | a | jump if not Z | none |
| 9 | `JC a` (`JHS`) | a | jump if C | none |
| 10 | `JNC a` (`JLO`) | a | jump if not C | none |
| 11 | `JN a` (`JMI`) | a | jump if N | none |
| 12 | `CALL a` | a | push the next address, jump | none |
| 13 | `RET` | | pop an address and jump there | none |
| 14 | `ANDI rd, n` | n | `rd = rd & n` | Z, C = 0, N |
| 15 | `HLT` | | stop | none |

`AND`, `OR` and `XOR` clear C. `SHR` puts the bit that fell off into C.

The call stack is a line of eight registers. A ninth `CALL` loses the oldest address;
a `RET` with nothing to return to goes to address 0.

## Short forms

| Written | Assembled as |
|---|---|
| `MOV rd, rs` | `ADD rd, rs, r0` |
| `CMP rs, rt` | `SUB r0, rs, rt` |
| `TST rs` | `ADD r0, rs, r0` |
| `SHL rd` or `SHL rd, rs` | `ADD rd, rs, rs` |
| `ROL rd` or `ROL rd, rs` | `ADC rd, rs, rs` (shift left through carry) |
| `INC rd`, `DEC rd` | `ADDI rd, 1`, `ADDI rd, 255` |
| `SUBI rd, n` | `ADDI rd, -n` (C means "no borrow" as after `CMPI`, except for n = 0, which gives 0) |
| `CLR rd` | `LDI rd, 0` |
| `NOP` | `JMP` to the next instruction |

## Source syntax

- One instruction per line. `;` starts a comment.
- `name:` marks a label. `NAME = value` or `.equ NAME, value` defines a constant.
- Values: decimal, `0x1F`, `0b101`, `'a'`, `'\n'`, names, `+`, `-`, brackets,
  `lo(x)` and `hi(x)`.
- Addresses: `[r2]`, `[r2 + 3]`, or a fixed address from 0 to 31 or 224 to 255 such as
  `[5]` or `[KEY]`. Other fixed addresses need a register first.
- Errors name the line, and all of them are reported at once.

## Devices

| Name | Address | Write | Read |
|---|---|---|---|
| `SCREEN_XY` | 0xF0 | position, row × 16 + column | position |
| `SCREEN` | 0xF1 | colour 0 to 7 at the position | colour there |
| `KEY` | 0xF2 | forget waiting keys | next key, or 0 |
| `RANDOM` | 0xF3 | | next pseudo-random byte |
| `NUM_LO` | 0xF4 | low byte of the number display | 0 |
| `NUM_HI` | 0xF5 | high byte of the number display | 0 |
| `TIMER` | 0xF6 | | clock cycles ÷ 1024, low 8 bits |
| `CHAR` | 0xF7 | print a character | 0 |
| `FRAME` | 0xF8 | mark a finished picture | 0 |
| `CLEAR` | 0xF9 | bit 0 clears the screen, bit 1 the text | 0 |
