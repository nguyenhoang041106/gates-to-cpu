; Fibonacci numbers, using two registers for each 16-bit number.
; Stops before the next number would pass 32767.
    LDI r1, 0               ; a = 0   (r2:r1)
    CLR r2
    LDI r3, 1               ; b = 1   (r4:r3)
    CLR r4
next:
    ST r1, [NUM_LO]
    ST r2, [NUM_HI]
    CALL print
    ADD r5, r1, r3          ; c = a + b: add the low bytes,
    ADC r6, r2, r4          ; then the high bytes with the carry
    MOV r1, r3
    MOV r2, r4
    MOV r3, r5
    MOV r4, r6
    CMPI r2, 128
    JLO next
    HLT

; Prints r2:r1 (0 to 65535) and a space. Keeps r1 to r4.
print:
    ST r1, [0]
    ST r2, [1]
    ST r3, [2]
    ST r4, [3]
    ST r0, [4]              ; no digit printed yet
    LDI r3, lo(10000)
    LDI r4, hi(10000)
    CALL digit
    LDI r3, lo(1000)
    LDI r4, hi(1000)
    CALL digit
    LDI r3, 100
    CLR r4
    CALL digit
    LDI r3, 10
    CALL digit
    ADDI r1, '0'
    ST r1, [CHAR]
    LDI r1, ' '
    ST r1, [CHAR]
    LD r1, [0]
    LD r2, [1]
    LD r3, [2]
    LD r4, [3]
    RET

; How many times does r4:r3 fit into r2:r1? Print that digit.
digit:
    CLR r5
count:
    SUB r6, r1, r3
    SBC r7, r2, r4
    JNC done
    MOV r1, r6
    MOV r2, r7
    INC r5
    JMP count
done:
    LD r6, [4]
    OR r6, r6, r5
    JEQ skip                ; skip leading zeros
    LDI r6, 1
    ST r6, [4]
    ADDI r5, '0'
    ST r5, [CHAR]
skip:
    RET
