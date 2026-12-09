import type { ChatPassage } from './chatEvidence.ts'

const vectorSize = 1024
const batchSize = 16
const retryDelay = 10_000

export class ChatEmbeddings {
    private readonly url = process.env.BLOG_CHAT_EMBEDDING_URL?.trim()
    private readonly model = process.env.BLOG_CHAT_EMBEDDING_MODEL?.trim() || 'bge-m3'
    private readonly apiKey = process.env.BLOG_CHAT_EMBEDDING_API_KEY?.trim()
    private readonly vectors = new Map<string, Float32Array>()
    private indexing = false
    private retryAt = 0
    private activeQueries = 0

    async search(passages: ChatPassage[], query: string, scoped: boolean): Promise<ChatPassage[] | 'indexing' | undefined> {
        const url = this.url
        if (!url || !passages.length) return undefined

        const inputs = passages.map(({ title, heading, text }) => [title, heading, text].filter(Boolean).join('\n'))
        const current = new Set(inputs)
        if (!scoped && !this.indexing) {
            // Cache vectors only. Search results always use the current passages supplied by the caller.
            for (const input of this.vectors.keys()) {
                if (!current.has(input)) this.vectors.delete(input)
            }
        }
        const missing = [...current].filter(input => !this.vectors.has(input))
        if (missing.length) {
            if (Date.now() < this.retryAt) return undefined
            if (!this.indexing) void this.index(url, missing)
            return 'indexing'
        }

        if (this.activeQueries >= 4 || Date.now() < this.retryAt) return undefined
        const vectors = inputs.map(input => this.vectors.get(input)!)
        this.activeQueries++
        try {
            const [queryVector] = await this.embed(url, [query])
            return passages.map((passage, index) => {
                const vector = vectors[index]
                let score = 0
                for (let i = 0; i < vectorSize; i++) score += vector[i] * queryVector[i]
                return { passage, score }
            }).filter(({ score }) => score >= 0.55)
                .sort((left, right) => right.score - left.score)
                .slice(0, 8)
                .map(({ passage }) => passage)
        } catch {
            this.retryAt = Date.now() + retryDelay
            return undefined
        } finally {
            this.activeQueries--
        }
    }

    private async index(url: string, inputs: string[]) {
        this.indexing = true
        try {
            for (let offset = 0; offset < inputs.length; offset += batchSize) {
                const batch = inputs.slice(offset, offset + batchSize)
                const vectors = await this.embed(url, batch)
                batch.forEach((input, index) => this.vectors.set(input, vectors[index]))
            }
        } catch {
            this.retryAt = Date.now() + retryDelay
        } finally {
            this.indexing = false
        }
    }

    private async embed(url: string, input: string[]) {
        const response = await fetch(url, {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(20_000),
            headers: {
                'Content-Type': 'application/json',
                ...(this.apiKey ? { Authorization: 'Bearer ' + this.apiKey } : {}),
            },
            body: JSON.stringify({ model: this.model, input }),
        })
        if (!response.ok) throw new Error('Embedding request failed')
        const payload = await response.json() as { data?: Array<{ index?: number; embedding?: unknown }> }
        if (!Array.isArray(payload.data) || payload.data.length !== input.length) throw new Error('Invalid embedding batch')

        const vectors = new Map<number, Float32Array>()
        for (const { index, embedding } of payload.data) {
            if (index === undefined || !Number.isInteger(index) || index < 0 || index >= input.length || vectors.has(index) ||
                !Array.isArray(embedding) || embedding.length !== vectorSize || !embedding.every(Number.isFinite)) {
                throw new Error('Invalid embedding vector')
            }
            const length = Math.hypot(...embedding)
            if (!length || !Number.isFinite(length)) throw new Error('Invalid embedding length')
            vectors.set(index, Float32Array.from(embedding, value => value / length))
        }
        return input.map((_, index) => vectors.get(index)!)
    }
}
