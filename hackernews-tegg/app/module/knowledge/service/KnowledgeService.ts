import type { RowDataPacket } from 'mysql2/promise';
import { database } from '../../blog/data/database.ts';
import { replaceDocumentChunks } from '../data/knowledgeChunks.ts';
import { splitMarkdown } from '../splitter/structureSplitter.ts';
import { splitSemantic } from '../splitter/semanticSplitter.ts';
import { defaultChunkOptions, type KnowledgeDocument } from '../types/knowledge.ts';
import { EmbeddingService } from './EmbeddingService.ts';

type PublishedPost = RowDataPacket & Pick<KnowledgeDocument, 'id' | 'title' | 'content'>;

export class KnowledgeService {
    private readonly embeddings: Pick<EmbeddingService, 'embed'>;

    constructor(embeddings: Pick<EmbeddingService, 'embed'> = new EmbeddingService()) {
        this.embeddings = embeddings;
    }

    async buildPost(postId: string) {
        const [posts] = await database.execute<PublishedPost[]>(
            'SELECT id, title, content FROM posts WHERE id = ? AND is_published = 1',
            [postId]
        );
        const post = posts[0];
        if (!post) throw new Error('文章不存在或未发布');

        return this.buildDocument({
            ...post, type: 'blog', format: 'markdown', source: '/blog/' + encodeURIComponent(post.id),
        });
    }

    async buildDocument(post: KnowledgeDocument) {
        const sections = splitMarkdown(post);
        const contents: string[] = [];
        for (const section of sections) {
            // 仅长章节做语义分析。这里的 maxSize 是触发条件，不强制截断正文。
            const parts = section.content.length > defaultChunkOptions.maxSize
                ? await splitSemantic(section, {}, this.embeddings)
                : [section.content];
            const heading = section.headingPath.join(' > ');
            for (const part of parts) {
                contents.push(heading ? heading + '\n' + part : part);
            }
        }
        if (!contents.length) throw new Error('文章没有可索引的正文');

        // 最终检索向量包含文章标题和章节路径。所有向量就绪后再更新数据库。
        const vectors = await this.embeddings.embed(contents.map(text => post.title + '\n' + text));
        if (vectors.length !== contents.length) throw new Error('向量数量与文本块数量不一致');
        await replaceDocumentChunks(post.id, post.title, contents.map((content, i) => ({
            content, embedding: vectors[i],
        })));
        return { documentId: post.id, sections: sections.length, chunks: contents.length };
    }
}
