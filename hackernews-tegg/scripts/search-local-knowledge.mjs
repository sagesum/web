import { database } from '../app/module/blog/data/database.ts';
import { RetrievalService } from '../app/module/knowledge/service/RetrievalService.ts';

try {
    if (!['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST ?? '127.0.0.1')) {
        throw new Error('此命令仅允许本地数据库');
    }
    const [, , id, ...words] = process.argv;
    const results = await new RetrievalService().search(words.join(' '), id ?? '');
    if (!results.length) console.log('没有找到这篇文章的已发布知识库内容');
    for (const { title, index, score, content } of results) {
        console.log(`\n${title} · 块 ${index} · 相似度 ${score.toFixed(4)}\n${content}`);
    }
} finally {
    await database.end();
}
