import { useEffect, useLayoutEffect, useState } from "react"
import type * as data from "../data/blog.ts"
import { Link, useLocation } from "react-router-dom"
import { getBlogListEntry, saveBlogList, saveBlogScroll } from "../data/blogListCache";
import './blog.css'
import { Observer } from "../component/observer.tsx";
import { BlogSkeleton, Loading } from "../component/loading.tsx";
import { EyeIcon, HeartIcon } from "../component/icons.tsx";
import { formatDate } from "../util/format.ts";
const PAGE_SIZE = 10;
let cachedTags: data.PostTag[] = []

export function Blog() {
    const { key, search } = useLocation()
    const activeTag = new URLSearchParams(search).get('tag')?.trim() || ''
    const [tags, setTags] = useState(() => cachedTags)
    const [tagError, setTagError] = useState(false)
    const [token] = useState(() => localStorage.getItem('token'))

    useEffect(() => {
        const controller = new AbortController()
        async function loadTags() {
            try {
                const response = await fetch('/api/tags', { signal: controller.signal })
                if (!response.ok) throw new Error('Tag list unavailable')
                const { data }: { data: data.PostTag[] } = await response.json()
                if (!controller.signal.aborted) {
                    cachedTags = data
                    setTags(data)
                }
            } catch {
                if (!controller.signal.aborted && cachedTags.length === 0) setTagError(true)
            }
        }
        void loadTags()
        return () => controller.abort()
    }, [])

    return (
        <>
            <nav className="blog-toolbar" aria-label="文章标签">
                <div className="blog-tags">
                    <Link to="/blog" className="blog-tag" aria-current={activeTag === '' ? 'page' : undefined}>全部</Link>
                    {tags.map(({ name, label }) => (
                        <Link
                            key={name}
                            to={`/blog?${new URLSearchParams({ tag: name })}`}
                            className="blog-tag"
                            aria-current={activeTag === name ? 'page' : undefined}
                        >
                            {label}
                        </Link>
                    ))}
                    {tagError && <span className="blog-tag-error" role="status">标签加载失败</span>}
                </div>
                {token && (
                    <Link to="/admin/new" className="create-post">
                        <PlusIcon />
                        新建文章
                    </Link>
                )}
            </nav>
            <BlogResults key={key} listKey={key} tag={activeTag} />
        </>
    )
}

function BlogResults({ listKey, tag }: { listKey: string; tag: string }) {
    const [list, setList] = useState(() => getBlogListEntry(listKey)?.list ?? {
        items: [],
        nextPage: 1,
        hasMore: true,
    })
    const [requestedPage, setRequestedPage] = useState<number | null>(() => getBlogListEntry(listKey) ? null : 1)
    const [errorMessage, setErrorMessage] = useState("")
    const [visible, setVisible] = useState(false)
    const { items, nextPage, hasMore } = list
    const loading = requestedPage !== null

    const rememberScroll = () => saveBlogScroll(listKey, window.scrollY)

    useLayoutEffect(() => {
        const savePosition = () => saveBlogScroll(listKey, window.scrollY)
        window.addEventListener('scroll', savePosition, { passive: true })
        return () => window.removeEventListener('scroll', savePosition)
    }, [listKey])

    useEffect(() => {
        if (requestedPage === null) return

        const page = requestedPage
        const controller = new AbortController()
        const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
        if (tag) query.set('tag', tag)
        async function load() {
            setErrorMessage("")
            try {
                const response = await fetch(`/api/posts?${query}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                })
                const json = await response.json()
                if (controller.signal.aborted) return
                if (!response.ok) {
                    setErrorMessage(json.message ?? '加载失败')
                    return
                }
                const previous = getBlogListEntry(listKey)?.list.items ?? []
                const merged = new Map(previous.map(post => [post.id, post]))
                for (const item of json.data as data.PostSummary[]) merged.set(item.id, item)
                const next = { items: [...merged.values()], nextPage: page + 1, hasMore: Boolean(json.hasMore) }
                saveBlogList(listKey, next)
                setList(next)
            } catch {
                if (!controller.signal.aborted) setErrorMessage('网络异常，请稍后重试')
            } finally {
                if (!controller.signal.aborted) setRequestedPage(null)
            }
        }
        void load()
        return () => controller.abort()
    }, [listKey, requestedPage, tag])

    useEffect(() => {
        if (visible && !loading && hasMore && !errorMessage) setRequestedPage(nextPage)
    }, [visible, loading, hasMore, errorMessage, nextPage])

    return (
        <>
            <BlogList items={items} onOpen={rememberScroll} />
            {loading && items.length === 0 && <BlogSkeleton />}
            {loading && items.length > 0 && <Loading text="正在加载更多" />}
            {errorMessage && <p className="blog-hint blog-error">{errorMessage}</p>}
            {!hasMore && items.length === 0 && (
                <p className="blog-hint blog-empty" role="status">{tag ? '这个标签下还没有文章' : '还没有文章'}</p>
            )}
            {!hasMore && items.length > 0 && <p className="blog-hint">没有更多了</p>}
            <Observer onVisibleChange={setVisible} />
        </>
    )
}

function BlogList({ items, onOpen }: { items: data.PostSummary[]; onOpen: () => void }) {
    if (items.length === 0) return null                       
    return (
        <ul>
            {items.map(e => <li key={e.id}><BlogCard postSummary={e} onOpen={onOpen} /></li>)}
        </ul>
    )
}

function BlogCard({ postSummary, onOpen }: { postSummary: data.PostSummary; onOpen: () => void }) {
    return (
        <Link to={`/blog/${postSummary.id}`} state={{ fromBlogList: true }} onClick={onOpen}>
            <h4>{postSummary.title}</h4>

            {/* 用 span 而不是 div：a 里放块级元素虽然合法，
                但这里只用一行行内内容，span + flex 更省事 */}
            <span className="post-meta">
                <time className="post-meta-date">{formatDate(postSummary.createTime)}</time>

                <span className="post-meta-item" title={`${postSummary.viewCount} 次阅读`}>
                    <EyeIcon className="post-meta-icon" />
                    {postSummary.viewCount}
                </span>

                <span className="post-meta-item" title={`${postSummary.likeCount} 次点赞`}>
                    <HeartIcon className="post-meta-icon" />
                    {postSummary.likeCount}
                </span>
            </span>
        </Link>
    )
}

/* 加号图标：stroke 用 currentColor，跟按钮文字同色 */
function PlusIcon() {
    return (
        <svg
            className="create-post-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
        >
            <path d="M12 5v14M5 12h14" />
        </svg>
    )
}
