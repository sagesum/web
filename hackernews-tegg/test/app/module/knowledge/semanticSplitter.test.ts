import { expect, it, vi } from 'vitest';
import { calculateDynamicThreshold, splitSemantic } from '../../../../app/module/knowledge/splitter/semanticSplitter.ts';

function section(content: string) {
    return { id: 'p1_s0', documentId: 'p1', headingPath: ['示例'], index: 0, content };
}

it.each([
    { scores: [0.92, 0.89, 0.65, 0.91, 0.88], fixedCount: 1 },
    { scores: [0.58, 0.55, 0.32, 0.59, 0.56], fixedCount: 6 },
])('finds the topic change for $scores', async ({ scores, fixedCount }) => {
    // 用二维单位向量构造指定的相邻余弦相似度。
    let angle = 0;
    const vectors = [[1, 0], ...scores.map(score => {
        angle += Math.acos(score);
        return [Math.cos(angle), Math.sin(angle)];
    })];
    const service = { embed: async () => vectors };
    const input = section('甲。乙。丙。丁。戊。己。');
    expect(await splitSemantic(input, {}, service)).toEqual(['甲。乙。丙。', '丁。戊。己。']);
    expect(await splitSemantic(input, { similarityThreshold: 0.6 }, service)).toHaveLength(fixedCount);
});

it('uses population standard deviation and a configurable coefficient', () => {
    const scores = [0.92, 0.89, 0.65, 0.91, 0.88];
    expect(calculateDynamicThreshold(scores)).toBeCloseTo(0.85 - Math.sqrt(0.0102), 10);
    expect(calculateDynamicThreshold(scores, 2)).toBeLessThan(0.65);
    expect(() => calculateDynamicThreshold(scores, -1)).toThrow(RangeError);
    expect(() => calculateDynamicThreshold([NaN])).toThrow(RangeError);
});

it('falls back for short or uniform sections', () => {
    for (const scores of [[], [0.8], [0.2, 0.8], [0.9, 0.9, 0.9]]) {
        expect(calculateDynamicThreshold(scores)).toBe(0.6);
    }
});

it('groups adjacent related sentences and keeps the last group', async () => {
    const embed = vi.fn().mockResolvedValue([[1, 0], [1, 1], [0, 1], [-1, 0]]);
    const result = await splitSemantic(section('第一句。第二句。第三句。换话题！'), {}, { embed });
    expect(embed).toHaveBeenCalledWith(['第一句。', '第二句。', '第三句。', '换话题！']);
    expect(result).toEqual(['第一句。第二句。第三句。', '换话题！']);
});

it('preserves code and skips repeated text inside it when locating boundaries', async () => {
    const embed = vi.fn().mockResolvedValue([[1, 0], [0, 1]]);
    const code = '~~~python\n    # 下一句。\n~~~';
    const result = await splitSemantic(section('示例。\r\n' + code + '\n下一句。'), {}, { embed });
    expect(embed).toHaveBeenCalledWith(['示例。', '下一句。']);
    expect(result).toEqual(['示例。\n' + code, '下一句。']);
});

it('keeps equal scores together and accepts a zero threshold', async () => {
    const embed = async () => [[1, 0], [0, 1]];
    expect(await splitSemantic(section('甲。乙。'), { similarityThreshold: 0 }, { embed }))
        .toEqual(['甲。乙。']);
});

it('avoids requests when no comparison is needed', async () => {
    const embed = vi.fn();
    expect(await splitSemantic(section('  '), {}, { embed })).toEqual([]);
    for (const text of ['一句。', '~~~\n代码！\n~~~', '~~~\n未闭合！']) {
        expect(await splitSemantic(section(text), {}, { embed })).toEqual([text]);
    }
    expect(await splitSemantic(section('甲。乙。'), { semanticEnabled: false }, { embed }))
        .toEqual(['甲。乙。']);
    expect(embed).not.toHaveBeenCalled();
});

it('rejects invalid thresholds and incomplete batches', async () => {
    const input = section('甲。乙。');
    const service = { embed: async () => [[1, 0]] };
    await expect(splitSemantic(input, { similarityThreshold: 2 }, service)).rejects.toThrow(RangeError);
    await expect(splitSemantic(input, {}, service)).rejects.toThrow(/向量数量/);
});
