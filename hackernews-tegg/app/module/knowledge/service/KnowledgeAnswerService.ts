import { generateAnswer } from '../../blog/util/chatAnswer.ts';
import { RetrievalService } from './RetrievalService.ts';

export class KnowledgeAnswerService {
    private readonly retrieval = new RetrievalService();

    async ask(question: string, postId?: string, minScore = 0.55, context?: string, frameworkOnly = false) {
        if (!Number.isFinite(minScore) || Math.abs(minScore) > 1) {
            throw new RangeError('检索阈值必须在 -1 到 1 之间');
        }
        const hits = await this.retrieval.search(context ? context + '\n' + question : question, postId, 3, frameworkOnly);
        const excluded = new Set((process.env.BLOG_CHAT_EXCLUDED_CHUNKS ?? '').split(','));
        const references = hits.filter(hit => hit.score >= minScore &&
            (postId !== undefined || !excluded.has(hit.documentId + ':' + hit.index))).map(hit => ({
            postId: hit.documentId,
            sourcePath: hit.documentId === 'framework:framework-layers' ? '/framework'
                : hit.documentId.startsWith('framework:') ? '/framework/' + encodeURIComponent(hit.documentId.slice(10))
                    : '/blog/' + encodeURIComponent(hit.documentId),
            title: hit.title,
            heading: '',
            text: hit.content,
            chunkIndex: hit.index,
            score: hit.score,
        }));
        if (!references.length) return { mode: 'no-match', passages: [] } as const;

        // 将模型返回的编号映射回本次检索到的原文，链接由后端提供。
        const result = await generateAnswer(question.trim(), references, context);
        if (result === null) return { mode: 'no-match', passages: [] } as const;
        if (!result) return { mode: 'retrieval', passages: references } as const;
        return { mode: 'answer', ...result } as const;
    }
}
