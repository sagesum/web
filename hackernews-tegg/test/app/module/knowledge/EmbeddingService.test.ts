import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EmbeddingService } from '../../../../app/module/knowledge/service/EmbeddingService.ts';

const request = vi.fn<typeof fetch>();
const vector = (n: number) => Array<number>(1024).fill(n);

beforeEach(() => {
    vi.stubEnv('BLOG_CHAT_EMBEDDING_URL', 'https://example.invalid/embeddings');
    vi.stubEnv('BLOG_CHAT_EMBEDDING_MODEL', 'BAAI/bge-m3');
    vi.stubEnv('BLOG_CHAT_EMBEDDING_API_KEY', 'test-key');
    vi.stubGlobal('fetch', request.mockReset());
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

it('restores the original order across batches', async () => {
    request.mockImplementation(async (_, options) => {
        const { input, model } = JSON.parse(String(options?.body)) as { input: string[]; model: string };
        expect(model).toBe('BAAI/bge-m3');
        expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer test-key');
        const data = input.map((text, index) => ({ index, embedding: vector(Number(text)) }));
        return Response.json({ data: data.reverse() });
    });
    const texts = Array.from({ length: 17 }, (_, i) => String(i + 1));
    const result = await new EmbeddingService().embed(texts);
    expect(request).toHaveBeenCalledTimes(2);
    expect(result.map(row => String(row[0]))).toEqual(texts);
});

it('skips empty input and rejects blank text or missing keys before sending', async () => {
    vi.stubEnv('BLOG_CHAT_EMBEDDING_API_KEY', '');
    const service = new EmbeddingService();
    expect(await service.embed([])).toEqual([]);
    await expect(service.embed([' '])).rejects.toThrow(/空白/);
    await expect(service.embed(['test'])).rejects.toThrow(/API_KEY/);
    expect(request).not.toHaveBeenCalled();
});

it('rejects rate limits without exposing the response body', async () => {
    request.mockResolvedValueOnce(new Response('private', { status: 429 }));
    await expect(new EmbeddingService().embed(['test'])).rejects.toThrow(/HTTP 429$/);
});

it.each([
    { data: [] },
    { data: [{ index: 1, embedding: vector(1) }] },
    { data: [{ index: 0, embedding: [1] }] },
    { data: [{ index: 0, embedding: vector(0) }] },
    { data: [{ index: 0, embedding: vector(NaN) }] },
])('rejects malformed batch $i', async payload => {
    request.mockResolvedValueOnce(Response.json(payload));
    await expect(new EmbeddingService().embed(['test'])).rejects.toThrow(/Embedding/);
});
