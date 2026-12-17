import { readdirSync, readFileSync } from 'node:fs';
import { database } from '../app/module/blog/data/database.ts';
import { KnowledgeService } from '../app/module/knowledge/service/KnowledgeService.ts';
import { readDocumentChunks } from '../app/module/knowledge/data/knowledgeChunks.ts';

const dir = new URL('../../content/framework-markdown/', import.meta.url);
const service = new KnowledgeService();
try {
    if (!['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST ?? '127.0.0.1')) throw Error('仅限本地数据库');
    const docs = readdirSync(dir).filter(file => file.endsWith('.md')).map(file => {
        const slug = file.slice(0, -3);
        const content = readFileSync(new URL(file, dir), 'utf8');
        const title = content.match(/^# +(.+)$/m)?.[1].trim();
        if (!title || !/^[a-z0-9-]+$/.test(slug)) throw Error(file);
        return { id: 'framework:' + slug, title, content, type: 'framework', format: 'markdown',
            source: slug === 'framework-layers' ? '/framework' : '/framework/' + slug };
    });
    if (!docs.length) throw Error('没有框架文档');
    const [posts] = await database.query('SELECT id FROM posts WHERE is_published = 1 ORDER BY id');
    for (const doc of [...docs, ...posts]) {
        if (process.argv.includes('--resume') && (await readDocumentChunks(doc.id)).length) continue;
        const result = doc.type ? await service.buildDocument(doc) : await service.buildPost(doc.id);
        const rows = await readDocumentChunks(doc.id);
        if (rows.length !== result.chunks || rows.some((r,i) => r.index !== i || r.embedding.length !== 1024)) throw Error(doc.id);
        console.log(doc.id, rows.length);
    }
} finally {
    await database.end();
}
