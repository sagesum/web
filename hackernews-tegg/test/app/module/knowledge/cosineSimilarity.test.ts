import { expect, it } from 'vitest';
import { cosineSimilarity } from '../../../../app/module/knowledge/util/cosineSimilarity.ts';

it.each([
    { a: [2, 2], b: [4, 4], expected: 1 },
    { a: [1, 0], b: [0, 1], expected: 0 },
    { a: [1, 2], b: [-1, -2], expected: -1 },
    { a: [1, 2, 3], b: [2, 3, 4], expected: 20 / Math.sqrt(406) },
    { a: [1e300, 1e300], b: [1e-300, 1e-300], expected: 1 },
])('computes cosine for $a and $b', ({ a, b, expected }) => {
    expect(cosineSimilarity(a, b)).toBeCloseTo(expected, 12);
    expect(cosineSimilarity(b, a)).toBeCloseTo(expected, 12);
});

it('uses all 1024 embedding dimensions', () => {
    const a = Array<number>(1024).fill(1);
    const b = [...a];
    b[1023] = -1;
    expect(cosineSimilarity(a, b)).toBeCloseTo(1022 / 1024, 12);
});

it.each([
    { a: [], b: [] },
    { a: [1], b: [1, 2] },
    { a: [0], b: [1] },
    { a: [1], b: [NaN] },
    { a: [Infinity], b: [1] },
])('rejects invalid inputs $a and $b', ({ a, b }) => {
    expect(() => cosineSimilarity(a, b)).toThrow();
});
