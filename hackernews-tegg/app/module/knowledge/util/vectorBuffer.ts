const dimensions = 1024;
const byteLength = dimensions * Float32Array.BYTES_PER_ELEMENT;

// 数据库统一使用小端 Float32，每个向量占 4096 字节。
export function encodeVector(vector: readonly number[]): Buffer {
    if (vector.length !== dimensions) throw new RangeError('向量必须为 1024 维');
    const buffer = Buffer.alloc(byteLength);
    let nonzero = false;
    for (let i = 0; i < dimensions; i++) {
        const value = Math.fround(vector[i]);
        if (!Number.isFinite(value)) throw new RangeError('向量包含无效浮点数');
        if (value !== 0) nonzero = true;
        buffer.writeFloatLE(value, i * 4);
    }
    if (!nonzero) throw new RangeError('不能保存零向量');
    return buffer;
}

export function decodeVector(buffer: Buffer): number[] {
    if (buffer.length !== byteLength) throw new RangeError('向量字节数异常');
    const vector = Array.from({ length: dimensions }, (_, i) => buffer.readFloatLE(i * 4));
    if (!vector.every(Number.isFinite) || vector.every(value => value === 0)) {
        throw new RangeError('数据库向量无效');
    }
    return vector;
}
