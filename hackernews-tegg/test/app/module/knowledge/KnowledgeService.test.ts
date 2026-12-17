import { expect, it, vi } from 'vitest';
import { KnowledgeService } from '../../../../app/module/knowledge/service/KnowledgeService.ts';

const { execute, save } = vi.hoisted(() => ({ execute: vi.fn(), save: vi.fn() }));
vi.mock('../../../../app/module/blog/data/database.ts', () => ({ database: { execute } }));
vi.mock('../../../../app/module/knowledge/data/knowledgeChunks.ts', () => ({ replaceDocumentChunks: save }));

it('indexes short sections with their headings and title', async () => {
    execute.mockResolvedValueOnce([[{ id: 'p1', title: 'Unity', content: '## Awake\n初始化。\n## Start\n启动。' }]]);
    const embed = vi.fn().mockResolvedValue([[1], [2]]);
    await new KnowledgeService({ embed }).buildPost('p1');
    expect(embed).toHaveBeenCalledWith(['Unity\nAwake\n初始化。', 'Unity\nStart\n启动。']);
    expect(save).toHaveBeenCalledWith('p1', 'Unity', [
        { content: 'Awake\n初始化。', embedding: [1] },
        { content: 'Start\n启动。', embedding: [2] },
    ]);
});

it('does not replace stored chunks for unavailable posts or failed requests', async () => {
    save.mockClear();
    execute.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ id: 'p1', title: 'Unity', content: '正文' }]]);
    const embed = vi.fn().mockRejectedValue(new Error('offline'));
    const service = new KnowledgeService({ embed });
    await expect(service.buildPost('p1')).rejects.toThrow(/未发布/);
    expect(embed).not.toHaveBeenCalled();
    await expect(service.buildPost('p1')).rejects.toThrow('offline');
    expect(save).not.toHaveBeenCalled();
});
