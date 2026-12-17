import { database } from '../app/module/blog/data/database.ts';
import { readDocumentChunks } from '../app/module/knowledge/data/knowledgeChunks.ts';
import { KnowledgeService } from '../app/module/knowledge/service/KnowledgeService.ts';

try {
    const id = process.argv[2]?.trim();
    if (!id) throw new Error('请提供一篇已发布文章的 ID');
    if (!['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST ?? '127.0.0.1')) {
        throw new Error('此命令仅允许本地数据库');
    }
    const result = await new KnowledgeService().buildPost(id);
    const rows = await readDocumentChunks(result.documentId);
    if (rows.length !== result.chunks || rows.some((row, i) => row.index !== i || row.embedding.length !== 1024)) {
        throw new Error('知识库读回校验失败');
    }
    console.log({ ...result, verified: rows.length, dimensions: rows[0].embedding.length });
} finally {
    await database.end();
}
