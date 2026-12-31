/**
 * Seeded random numbers, replacing .NET's System.Random.
 *
 * JavaScript's Math.random() can't be seeded. This is the algorithm .NET uses
 * for `new Random(seed)` (Knuth's subtractive generator), so a given seed
 * produces the same sequence here as in the C# application. That matters in
 * two places: stipple.ts picks its root tile with a fixed seed, and the tests
 * compare against output recorded from the C# code.
 *
 * .NET is released under the MIT license, Copyright (c) .NET Foundation and Contributors.
 */
export class Random {
    seedArray = new Int32Array(56);
    inext = 0;
    inextp = 21;
    constructor(seed = Math.trunc(Math.random() * MBIG)) {
        const seedArray = this.seedArray;
        let mj = 161803398 - Math.abs(seed);
        seedArray[55] = mj;
        let mk = 1;
        for (let i = 1; i < 55; i++) {
            const ii = (21 * i) % 55;
            seedArray[ii] = mk;
            mk = mj - mk;
            if (mk < 0)
                mk += MBIG;
            mj = seedArray[ii];
        }
        for (let k = 1; k < 5; k++) {
            for (let i = 1; i < 56; i++) {
                seedArray[i] -= seedArray[1 + ((i + 30) % 55)];
                if (seedArray[i] < 0)
                    seedArray[i] += MBIG;
            }
        }
    }
    /** Random number in [0, 1) */
    nextDouble() {
        if (++this.inext >= 56)
            this.inext = 1;
        if (++this.inextp >= 56)
            this.inextp = 1;
        let value = this.seedArray[this.inext] - this.seedArray[this.inextp];
        if (value === MBIG)
            value--;
        if (value < 0)
            value += MBIG;
        this.seedArray[this.inext] = value;
        return value * (1.0 / MBIG);
    }
    /** Random integer in [0, max) */
    next(max) {
        return Math.trunc(this.nextDouble() * max);
    }
}
const MBIG = 2147483647;
