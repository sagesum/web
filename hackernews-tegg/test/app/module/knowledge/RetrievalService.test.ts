import { expect, it, vi } from 'vitest';
import { RetrievalService } from '../../../../app/module/knowledge/service/RetrievalService.ts';

const read = vi.hoisted(() => vi.fn());
vi.mock('../../../../app/module/knowledge/data/knowledgeChunks.ts', () => ({ readDocumentChunks: read }));

it('embeds only the question and ranks three public chunks with stable ties', async () => {
    read.mockResolvedValueOnce([[0, 1], [1, 0], [0, 1], [-1, 0]].map((embedding, index) => ({
        content: String(index), index, embedding,
    })));
    const embed = vi.fn().mockResolvedValue([[1, 0]]);
    const hits = await new RetrievalService({ embed }).search(' Awake ', 'p44');
    expect(read).toHaveBeenCalledWith('p44', true);
    expect(embed).toHaveBeenCalledExactlyOnceWith(['Awake']);
    expect(hits.map(hit => hit.index)).toEqual([1, 0, 2]);
    expect(hits[0]).toEqual({ content: '1', index: 1, score: 1 });
});

it('skips embedding on invalid queries or missing published chunks', async () => {
    const embed = vi.fn();
    const service = new RetrievalService({ embed });
    await expect(service.search(' ', 'p44')).rejects.toThrow();
    await expect(service.search('Awake', 'p44', 0)).rejects.toThrow(RangeError);
    read.mockResolvedValueOnce([]);
    expect(await service.search('Awake', 'p44')).toEqual([]);
    expect(embed).not.toHaveBeenCalled();
});
