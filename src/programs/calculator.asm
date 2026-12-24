; Pocket calculator: + - * / on signed 16-bit numbers (-32768 to 32767).
; Keys: 0-9, + - * /, = (or Enter), c to clear.
; Like a simple pocket calculator it works left to right: 2+3*4 gives 20.

; ---- variables (addresses 0..31 need no base register) ----
AL = 0          ; accumulator, low and high byte
AH = 1
BL = 2          ; number being typed
BH = 3
PEND = 4        ; operator waiting for its second number, or 0
HAVE = 5        ; 1 once a digit has been typed
DONE = 6        ; 1 while a finished result is showing
SIGN = 7        ; sign of a product or quotient
ML = 8          ; scratch for multiply and divide
MH = 9
RL = 10
RH = 11
COUNT = 12
LEAD = 13       ; 1 once a non-zero digit has been printed

start:
    CALL reset

main:
    LD r1, [KEY]
    CMPI r1, 0
    JEQ main
    CMPI r1, '0'
    JLO not_digit
    CMPI r1, '9' + 1
    JLO digit
not_digit:
    CMPI r1, '+'
    JEQ operator
    CMPI r1, '-'
    JEQ operator
    CMPI r1, '*'
    JEQ operator
    CMPI r1, '/'
    JEQ operator
    CMPI r1, '='
    JEQ equals
    CMPI r1, '\n'
    JEQ equals
    CMPI r1, 'c'
    JNE main
    LDI r2, '\n'
    ST r2, [CHAR]
    CALL reset
    JMP main

; ---- a digit: B = B * 10 + digit, ignored if it would pass 32767 ----
digit:
    LD r2, [DONE]
    CMPI r2, 0
    JEQ digit_go
    CALL reset              ; a digit after "=" starts a new sum
digit_go:
    LD r2, [BL]             ; r3:r2 = B
    LD r3, [BH]
    CMPI r3, 13             ; 3328 * 10 is already too big
    JHS main
    ADD r4, r2, r2          ; r5:r4 = B * 2
    ADC r5, r3, r3
    ADD r6, r4, r4          ; r7:r6 = B * 4
    ADC r7, r5, r5
    ADD r6, r6, r2          ; r7:r6 = B * 5
    ADC r7, r7, r3
    ADD r6, r6, r6          ; r7:r6 = B * 10
    ADC r7, r7, r7
    MOV r4, r1
    SUBI r4, '0'
    ADD r6, r6, r4
    ADC r7, r7, r0
    CMPI r7, 128
    JHS main                ; above 32767
    ST r6, [BL]
    ST r7, [BH]
    ST r6, [NUM_LO]
    ST r7, [NUM_HI]
    LDI r2, 1
    ST r2, [HAVE]
    ST r1, [CHAR]
    JMP main

; ---- an operator: finish the waiting one, then remember this one ----
operator:
    LD r2, [DONE]
    CMPI r2, 0
    JEQ op_go
    ST r1, [31]             ; carry on from the last result: print it again
    LD r1, [AL]
    LD r2, [AH]
    CALL print
    LD r1, [31]
    ST r0, [DONE]
op_go:
    ST r1, [CHAR]
    ST r1, [30]
    CALL apply
    LD r1, [30]
    ST r1, [PEND]
    ST r0, [BL]
    ST r0, [BH]
    ST r0, [HAVE]
    CALL show
    JMP main

equals:
    LD r2, [DONE]
    CMPI r2, 0
    JNE main
    LDI r2, '='
    ST r2, [CHAR]
    CALL apply
    ST r0, [PEND]
    ST r0, [BL]
    ST r0, [BH]
    ST r0, [HAVE]
    LD r1, [AL]
    LD r2, [AH]
    CALL print
    LDI r2, '\n'
    ST r2, [CHAR]
    CALL show
    LDI r2, 1
    ST r2, [DONE]
    JMP main

; ---- show the accumulator on the number display ----
show:
    LD r1, [AL]
    LD r2, [AH]
    ST r1, [NUM_LO]
    ST r2, [NUM_HI]
    RET

reset:
    ST r0, [AL]
    ST r0, [AH]
    ST r0, [BL]
    ST r0, [BH]
    ST r0, [PEND]
    ST r0, [HAVE]
    ST r0, [DONE]
    ST r0, [NUM_LO]
    ST r0, [NUM_HI]
    RET

; ---- A = A PEND B ----
apply:
    LD r1, [HAVE]
    CMPI r1, 0
    JEQ apply_done          ; no second number: nothing to do
    LD r1, [PEND]
    CMPI r1, '+'
    JEQ do_add
    CMPI r1, '-'
    JEQ do_sub
    CMPI r1, '*'
    JEQ do_mul
    CMPI r1, '/'
    JEQ do_div
    LD r1, [BL]             ; no operator yet: A = B
    ST r1, [AL]
    LD r1, [BH]
    ST r1, [AH]
apply_done:
    RET

do_add:
    LD r1, [AL]
    LD r2, [AH]
    LD r3, [BL]
    LD r4, [BH]
    ADD r5, r1, r3
    ADC r6, r2, r4
    XOR r2, r2, r6          ; overflow if the result's sign differs from both
    XOR r4, r4, r6
    AND r2, r2, r4
    ANDI r2, 128
    JNE error
    ST r5, [AL]
    ST r6, [AH]
    RET

do_sub:
    LD r1, [AL]
    LD r2, [AH]
    LD r3, [BL]
    LD r4, [BH]
    SUB r5, r1, r3
    SBC r6, r2, r4
    XOR r4, r4, r2          ; overflow if the signs differed and the sign flipped
    XOR r2, r2, r6
    AND r2, r2, r4
    ANDI r2, 128
    JNE error
    ST r5, [AL]
    ST r6, [AH]
    RET

; Turns A and B into sizes without signs and remembers the sign of the answer.
magnitudes:
    LD r1, [AL]
    LD r2, [AH]
    LD r3, [BL]
    LD r4, [BH]
    XOR r5, r2, r4
    ST r5, [SIGN]
    CMPI r2, 128
    JLO mag_b
    SUB r1, r0, r1
    SBC r2, r0, r2
mag_b:
    CMPI r4, 128
    JLO mag_end
    SUB r3, r0, r3
    SBC r4, r0, r4
mag_end:
    RET

; Shift and add. r2:r1 = multiplicand, r4:r3 = multiplier, r6:r5 = product.
do_mul:
    CALL magnitudes
    CLR r5
    CLR r6
mul_loop:
    OR r7, r3, r4
    JEQ signed_result
    MOV r7, r3
    ANDI r7, 1
    JEQ mul_shift
    ADD r5, r5, r1
    ADC r6, r6, r2
    JC error                ; past 16 bits
mul_shift:
    SHR r3                  ; multiplier >>= 1
    SHR r4
    JNC mul_halved
    ADDI r3, 128
mul_halved:
    OR r7, r3, r4
    JEQ signed_result
    ADD r1, r1, r1          ; multiplicand <<= 1
    ADC r2, r2, r2
    JC error
    JMP mul_loop

; Long division. r2:r1 = dividend becoming quotient, r4:r3 = divisor, r6:r5 = remainder.
do_div:
    CALL magnitudes
    OR r7, r3, r4
    JEQ error               ; divide by zero
    CLR r5
    CLR r6
    LDI r7, 16
    ST r7, [COUNT]
div_loop:
    ADD r1, r1, r1          ; top bit of the dividend moves into the remainder
    ADC r2, r2, r2
    ADC r5, r5, r5
    ADC r6, r6, r6
    SUB r7, r5, r3          ; does the divisor fit?
    SBC r7, r6, r4
    JNC div_next
    SUB r5, r5, r3
    SBC r6, r6, r4
    ADDI r1, 1
div_next:
    LD r7, [COUNT]
    DEC r7
    ST r7, [COUNT]
    JNE div_loop
    MOV r5, r1
    MOV r6, r2
    ; falls through

; r6:r5 is the size of the answer; give it its sign and check the range.
signed_result:
    LD r7, [SIGN]
    ANDI r7, 128
    JNE negative
    CMPI r6, 128
    JHS error
    JMP store_result
negative:
    CMPI r6, 128            ; 32768 is allowed when the answer is negative
    JLO negate
    JNE error
    CMPI r5, 0
    JNE error
negate:
    SUB r5, r0, r5
    SBC r6, r0, r6
store_result:
    ST r5, [AL]
    ST r6, [AH]
    RET

error:
    LDI r1, 'E'
    ST r1, [CHAR]
    LDI r1, 'R'
    ST r1, [CHAR]
    ST r1, [CHAR]
    LDI r1, '\n'
    ST r1, [CHAR]
    CALL reset
    ; We may be inside "CALL apply" and jump out without returning. That is safe:
    ; the hardware call stack is a shift register, so an unused address just falls
    ; off the far end later.
    JMP main

; ---- print the signed number r2:r1 in decimal ----
print:
    CMPI r2, 128
    JLO print_positive
    LDI r3, '-'
    ST r3, [CHAR]
    SUB r1, r0, r1
    SBC r2, r0, r2
print_positive:
    ST r0, [LEAD]
    LDI r3, lo(10000)
    LDI r4, hi(10000)
    CALL print_digit
    LDI r3, lo(1000)
    LDI r4, hi(1000)
    CALL print_digit
    LDI r3, 100
    CLR r4
    CALL print_digit
    LDI r3, 10
    CALL print_digit
    ADDI r1, '0'
    ST r1, [CHAR]
    RET

; Counts how often r4:r3 fits into r2:r1 by subtracting it.
print_digit:
    CLR r5
pd_loop:
    SUB r6, r1, r3
    SBC r7, r2, r4
    JNC pd_done
    MOV r1, r6
    MOV r2, r7
    INC r5
    JMP pd_loop
pd_done:
    LD r6, [LEAD]
    OR r6, r6, r5
    JEQ pd_skip             ; no leading zeros
    LDI r6, 1
    ST r6, [LEAD]
    ADDI r5, '0'
    ST r5, [CHAR]
pd_skip:
    RET
