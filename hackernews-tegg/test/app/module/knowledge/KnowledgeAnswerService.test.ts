import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KnowledgeAnswerService } from '../../../../app/module/knowledge/service/KnowledgeAnswerService.ts';
import { RetrievalService } from '../../../../app/module/knowledge/service/RetrievalService.ts';

const hit = { documentId: 'p44', title: 'Unity', index: 7, content: 'Awake 在 Start 前执行。', score: 0.68 };
const request = vi.fn<typeof fetch>();
const service = new KnowledgeAnswerService();

beforeEach(() => {
    vi.stubEnv('BLOG_CHAT_API_URL', 'https://example.invalid/chat');
    vi.stubEnv('BLOG_CHAT_MODEL', 'test');
    vi.stubEnv('BLOG_CHAT_API_KEY', 'test');
    vi.stubGlobal('fetch', request.mockReset());
    vi.spyOn(RetrievalService.prototype, 'search').mockResolvedValue([hit, { ...hit, score: 0.2, index: 8 }]);
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

function reply(answer: string | null, sources: number[]) {
    return Response.json({ choices: [{ message: { content: JSON.stringify({ answer, sources }) } }] });
}

it('sends only relevant passages and maps the citation to the stored chunk', async () => {
    request.mockResolvedValueOnce(reply('Awake 先执行。', [1]));
    const result = await service.ask('调用顺序？', 'p44');
    expect(result).toMatchObject({ mode: 'answer', answer: 'Awake 先执行。',
        passages: [{ sourcePath: '/blog/p44', chunkIndex: 7, text: hit.content }] });
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    const input = JSON.parse(body.messages[1].content);
    expect(input.question).toBe('调用顺序？');
    expect(input.references).toEqual([{ id: 1, title: 'Unity', heading: '', text: hit.content }]);
});

it('skips generation below the threshold', async () => {
    expect((await service.ask('天气？', 'p44', 0.9)).mode).toBe('no-match');
    expect(request).not.toHaveBeenCalled();
});

it('respects a model refusal', async () => {
    request.mockResolvedValueOnce(reply(null, []));
    expect((await service.ask('问题', 'p44')).mode).toBe('no-match');
});

it('falls back to excerpts after two invalid citations', async () => {
    request.mockImplementation(async () => reply('无效回答', [2]));
    expect((await service.ask('问题', 'p44')).mode).toBe('retrieval');
    expect(request).toHaveBeenCalledTimes(2);
});
