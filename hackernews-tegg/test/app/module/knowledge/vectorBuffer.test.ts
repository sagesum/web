import { expect, it } from 'vitest';
import { decodeVector, encodeVector } from '../../../../app/module/knowledge/util/vectorBuffer.ts';

it('round trips a vector using little-endian float32', () => {
    const values = Array.from({ length: 1024 }, (_, i) => (i - 512) / 512);
    values[1] = 0.1;
    const buffer = encodeVector(values);
    expect(buffer.length).toBe(4096);
    expect(buffer.readFloatLE(0)).toBe(-1);
    expect(decodeVector(buffer)).toEqual(values.map(Math.fround));
});

it('rejects invalid or unrepresentable vectors', () => {
    expect(() => encodeVector([1])).toThrow();
    for (const value of [0, NaN, Infinity, 1e100, 1e-100]) {
        expect(() => encodeVector(Array(1024).fill(value))).toThrow();
    }
    expect(() => decodeVector(Buffer.alloc(4095))).toThrow();
    expect(() => decodeVector(Buffer.alloc(4096))).toThrow();
    expect(() => decodeVector(Buffer.alloc(4096, 255))).toThrow();
});
