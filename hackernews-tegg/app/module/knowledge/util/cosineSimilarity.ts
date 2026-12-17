// 将分量缩放到 [-1, 1]，避免极大或极小的数在平方时溢出或下溢。
function maxAbsoluteValue(vector: readonly number[]): number {
    let scale = 0;
    for (const value of vector) {
        if (!Number.isFinite(value)) {
            throw new TypeError('向量分量必须是有限数字');
        }
        scale = Math.max(scale, Math.abs(value));
    }
    if (scale === 0) {
        throw new RangeError('零向量无法计算余弦相似度');
    }
    return scale;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
    if (a.length === 0 || a.length !== b.length) {
        throw new RangeError('向量不能为空且维度必须一致');
    }

    const scaleA = maxAbsoluteValue(a);
    const scaleB = maxAbsoluteValue(b);
    let dotProduct = 0;
    let squaredLengthA = 0;
    let squaredLengthB = 0;

    for (let i = 0; i < a.length; i++) {
        const x = a[i] / scaleA;
        const y = b[i] / scaleB;
        dotProduct += x * y;
        squaredLengthA += x * x;
        squaredLengthB += y * y;
    }

    const similarity = dotProduct / (Math.sqrt(squaredLengthA) * Math.sqrt(squaredLengthB));
    // 浮点误差可能使结果略微超出余弦值的范围。
    return Math.max(-1, Math.min(1, similarity));
}
