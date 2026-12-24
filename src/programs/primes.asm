; Prime numbers below 100, by trying every divisor. The processor has no divide,
; so "n mod d" is found by taking d away until it no longer fits.
    LDI r1, 2               ; r1 = n, the number being tested
next_number:
    LDI r2, 2               ; r2 = d, the divisor
try:
    CMP r2, r1
    JEQ prime               ; nothing smaller divided it
    MOV r3, r1
reduce:
    SUB r3, r3, r2
    JEQ composite           ; remainder 0
    CMP r3, r2
    JHS reduce
    INC r2
    JMP try
prime:
    ST r1, [NUM_LO]
    MOV r3, r1
    CLR r4                  ; tens digit
tens:
    CMPI r3, 10
    JLO print
    SUBI r3, 10
    INC r4
    JMP tens
print:
    CMPI r4, 0
    JEQ units
    ADDI r4, '0'
    ST r4, [CHAR]
units:
    ADDI r3, '0'
    ST r3, [CHAR]
    LDI r3, ' '
    ST r3, [CHAR]
composite:
    INC r1
    CMPI r1, 100
    JNE next_number
    HLT
