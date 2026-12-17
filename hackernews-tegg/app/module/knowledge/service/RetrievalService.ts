import { readDocumentChunks } from '../data/knowledgeChunks.ts';
import { cosineSimilarity } from '../util/cosineSimilarity.ts';
import { EmbeddingService } from './EmbeddingService.ts';

export class RetrievalService {
    private readonly embeddings: Pick<EmbeddingService, 'embed'>;

    constructor(embeddings: Pick<EmbeddingService, 'embed'> = new EmbeddingService()) {
        this.embeddings = embeddings;
    }

    async search(question: string, documentId?: string, topK = 3, frameworkOnly = false) {
        if (!question.trim() || (documentId !== undefined && !documentId.trim())) throw new Error('问题和文章 ID 不能为空');
        if (!Number.isSafeInteger(topK) || topK < 1) throw new RangeError('topK 必须是正整数');

        const rows = await readDocumentChunks(documentId?.trim(), true);
        const chunks = frameworkOnly ? rows.filter(row => row.documentId.startsWith('framework:')) : rows;
        if (!chunks.length) return [];

        // 原文向量已存入 MySQL，每次检索只需向量化一次问题。
        const [queryVector] = await this.embeddings.embed([question.trim()]);
        return chunks.map(({ embedding, ...chunk }) => ({
            ...chunk,
            score: cosineSimilarity(queryVector, embedding),
        })).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, topK);
    }
}
