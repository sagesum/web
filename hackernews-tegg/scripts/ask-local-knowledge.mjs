import { database } from '../app/module/blog/data/database.ts';
import { KnowledgeAnswerService } from '../app/module/knowledge/service/KnowledgeAnswerService.ts';

try {
    if (!['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST ?? '127.0.0.1')) {
        throw new Error('此命令仅允许本地数据库');
    }
    const [, , id, ...words] = process.argv;
    const result = await new KnowledgeAnswerService().ask(words.join(' '), id ?? '');
    if (result.mode === 'answer') console.log(result.answer);
    if (result.mode === 'no-match') console.log('这篇文章中没有找到足够的回答依据。');
    if (result.mode === 'retrieval') {
        const missing = ['BLOG_CHAT_API_URL', 'BLOG_CHAT_MODEL', 'BLOG_CHAT_API_KEY']
            .filter(key => !process.env[key]?.trim());
        console.log('仅显示检索原文，未生成回答。', missing.length ? missing.join('、') + ' 未配置' : '请检查模型服务和输出格式。');
    }
    for (const ref of result.passages) {
        console.log(`\n${ref.title} · ${ref.sourcePath} · 块 ${ref.chunkIndex} · ${ref.score.toFixed(4)}\n${ref.text}`);
    }
} finally {
    await database.end();
}
