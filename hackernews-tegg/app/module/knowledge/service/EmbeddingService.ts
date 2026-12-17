const batchSize = 16;
const vectorSize = 1024;

export class EmbeddingService {
    private readonly url = process.env.BLOG_CHAT_EMBEDDING_URL?.trim();
    private readonly model = process.env.BLOG_CHAT_EMBEDDING_MODEL?.trim();
    private readonly apiKey = process.env.BLOG_CHAT_EMBEDDING_API_KEY?.trim();

    // 每个输入对应一个向量，返回顺序与 texts 一致。
    async embed(texts: string[]): Promise<number[][]> {
        if (texts.length === 0) return [];
        if (texts.some(text => !text.trim())) {
            throw new Error('Embedding 输入不能包含空白文本');
        }
        if (!this.url || !this.model || !this.apiKey) {
            throw new Error('请配置 BLOG_CHAT_EMBEDDING_URL、BLOG_CHAT_EMBEDDING_MODEL 和 BLOG_CHAT_EMBEDDING_API_KEY');
        }

        const vectors: number[][] = [];
        for (let offset = 0; offset < texts.length; offset += batchSize) {
            const input = texts.slice(offset, offset + batchSize);
            const response = await fetch(this.url, {
                method: 'POST',
                redirect: 'error',
                signal: AbortSignal.timeout(20_000),
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${this.apiKey}`,
                },
                body: JSON.stringify({ model: this.model, input }),
            });

            if (!response.ok) {
                throw new Error(`Embedding 请求失败，HTTP ${response.status}`);
            }
            vectors.push(...parseBatch(await response.json(), input.length));
        }
        return vectors;
    }
}

function parseBatch(payload: unknown, count: number): number[][] {
    if (!payload || typeof payload !== 'object' || !('data' in payload) ||
        !Array.isArray(payload.data) || payload.data.length !== count) {
        throw new Error('Embedding 返回的向量数量异常');
    }

    // index 是当前批次内的位置，接口返回的数组可能乱序。
    const ordered: number[][] = [];
    for (const item of payload.data) {
        const index = item?.index;
        const vector = item?.embedding;
        if (!Number.isInteger(index) || index < 0 || index >= count || ordered[index]) {
            throw new Error('Embedding 返回的索引越界或重复');
        }
        if (!Array.isArray(vector) || vector.length !== vectorSize ||
            !vector.every(Number.isFinite) || vector.every(value => value === 0)) {
            throw new Error(`Embedding 返回的向量无效，预期为 ${vectorSize} 维非零向量`);
        }
        ordered[index] = vector;
    }
    return ordered;
}
