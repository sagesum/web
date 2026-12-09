import type { PostSummary } from './blog'

export interface BlogList {
    items: PostSummary[]
    nextPage: number
    hasMore: boolean
}

const MAX_ENTRIES = 8
const entries = new Map<string, { list: BlogList; scrollY: number }>()

export function getBlogListEntry(key: string) {
    return entries.get(key)
}

export function saveBlogList(key: string, list: BlogList) {
    const scrollY = entries.get(key)?.scrollY ?? 0
    entries.delete(key)
    entries.set(key, { list, scrollY })
    if (entries.size > MAX_ENTRIES) {
        const oldest = entries.keys().next()
        if (!oldest.done) entries.delete(oldest.value)
    }
}

export function saveBlogScroll(key: string, scrollY: number) {
    const entry = entries.get(key)
    if (entry) entry.scrollY = scrollY
}

export function updateBlogCard(id: string, changes: Partial<Pick<PostSummary, 'title' | 'viewCount' | 'likeCount'>>) {
    for (const entry of entries.values()) {
        if (entry.list.items.some(post => post.id === id)) {
            entry.list = {
                ...entry.list,
                items: entry.list.items.map(post => post.id === id ? { ...post, ...changes } : post),
            }
        }
    }
}

export function clearBlogListCache() {
    entries.clear()
}
