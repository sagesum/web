import { EmbeddingService } from '../service/EmbeddingService.ts';
import { defaultChunkOptions, type ChunkOptions, type Section } from '../types/knowledge.ts';
import { cosineSimilarity } from '../util/cosineSimilarity.ts';
import { splitSentences } from './sentenceSplitter.ts';

type SemanticOptions = Partial<Pick<ChunkOptions, 'semanticEnabled' | 'similarityThreshold'>> & {
    k?: number;
};

export function calculateDynamicThreshold(similarities: readonly number[], k = 1): number {
    if (!Number.isFinite(k) || k < 0) {
        throw new RangeError('标准差系数 k 必须是非负有限数');
    }
    if (similarities.some(value => !Number.isFinite(value) || Math.abs(value) > 1)) {
        throw new RangeError('相似度必须在 -1 到 1 之间');
    }
    // 少于三个相邻分数时，使用原有的固定阈值。
    if (similarities.length < 3) return defaultChunkOptions.similarityThreshold;

    const mean = similarities.reduce((sum, value) => sum + value, 0) / similarities.length;
    const variance = similarities.reduce((sum, value) => sum + (value - mean) ** 2, 0)
        / similarities.length;
    const standardDeviation = Math.sqrt(variance);
    if (standardDeviation < 1e-12) return defaultChunkOptions.similarityThreshold;

    return Math.max(-1, mean - k * standardDeviation);
}

// 仅确定语义边界。长度控制、重叠和最终 Chunk 元数据由后续步骤处理。
export async function splitSemantic(
    section: Section,
    options: SemanticOptions = {},
    service: Pick<EmbeddingService, 'embed'> = new EmbeddingService()
): Promise<string[]> {
    const content = section.content.replace(/\r\n/g, '\n');
    if (!content.trim()) return [];
    const enabled = options.semanticEnabled ?? defaultChunkOptions.semanticEnabled;
    const fixed = options.similarityThreshold;
    if (!enabled) return [content];
    if (fixed !== undefined && (!Number.isFinite(fixed) || Math.abs(fixed) > 1)) {
        throw new RangeError('余弦相似度阈值必须在 -1 到 1 之间');
    }

    // 代码随前面的说明保留，开头的代码随第一句正文保留。
    const sentences = splitSentences(section);
    const texts = sentences.filter(sentence => !sentence.isCode).map(sentence => sentence.text);
    if (texts.length < 2) return [content];

    const vectors = await service.embed(texts);
    if (vectors.length !== texts.length) {
        throw new Error('语义切分时向量数量与正文句数不一致');
    }

    // 第 i 个分数对应第 i 句和第 i+1 句之间的边界。
    const similarities: number[] = [];
    for (let i = 1; i < vectors.length; i++) {
        similarities.push(cosineSimilarity(vectors[i - 1], vectors[i]));
    }
    const threshold = fixed ?? calculateDynamicThreshold(similarities, options.k);

    // 按原文位置切片，保留换行、缩进和代码。定位时也要跳过代码中的同名文本。
    const chunks: string[] = [];
    let start = 0;
    let cursor = 0;
    let index = 0;
    for (const sentence of sentences) {
        const position = content.indexOf(sentence.text, cursor);
        if (position < 0) throw new Error('无法在章节中定位句子');
        cursor = position + sentence.text.length;
        if (sentence.isCode) continue;

        if (index > 0 && similarities[index - 1] < threshold) {
            chunks.push(content.slice(start, position).trimEnd());
            start = position;
        }
        index++;
    }
    chunks.push(content.slice(start));
    return chunks;
}
