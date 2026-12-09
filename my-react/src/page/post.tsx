import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { Post } from "../data/blog";
import { clearBlogListCache, updateBlogCard } from "../data/blogListCache";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { PostSkeleton } from "../component/loading";
import { CommentSection } from "../component/comment";
import { EyeIcon, HeartIcon, PencilIcon, TrashIcon } from "../component/icons";
import { formatDate } from "../util/format";
import { renderMarkdown } from "../util/markdown";
import { usePostRead } from "../util/usePostRead";
import './post.css'

export function Post() {
    const { id } = useParams();
    const navigate = useNavigate()
    const [post, setPost] = useState<Post | null>(null)
    const [loading, setLoading] = useState(true)
    const [notFound, setNotFound] = useState(false)
    const [token] = useState(() => localStorage.getItem('token'))   
    const [deleting, setDeleting] = useState(false)
    const [errorMessage, setErrorMessage] = useState('')
    const [liking, setLiking] = useState(false)
    const [liked, setLiked] = useState(() => localStorage.getItem(`liked_${id}`) === '1')

    const updateReadCount = useCallback((postId: string, viewCount: number) => {
        updateBlogCard(postId, { viewCount })
        setPost(current => current?.id === postId && current.viewCount < viewCount
            ? { ...current, viewCount }
            : current)
    }, [])

    useEffect(() => {
        setLiked(localStorage.getItem(`liked_${id}`) === '1')
    }, [id])

    useEffect(() => {
        let cancelled = false
        setPost(null)
        setNotFound(false)
        setLoading(true);
        (async () => {
            const respone = await fetch(`/api/posts/${id}`, { method: 'GET', headers: { Accept: 'application/json' } })
            const result = await respone.json()
            if (cancelled) return
            if (!respone.ok) {
                setNotFound(true)
            } else {
                setPost(result.data)
            }
            setLoading(false)
        })()
        return ()=>{cancelled=true}
    },[id])

    
    async function handleDelete() {
        if (!window.confirm('删除后无法恢复，确定要删吗？')) return   

        setDeleting(true)
        setErrorMessage('')
        try {
            const response = await fetch(`/api/posts/${id}`, {
                method: 'DELETE',
                
                headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
            })
            const result = await response.json()

            if (response.status === 401) {
                localStorage.removeItem('token')     
                navigate('/admin')
                return
            }
            if (!response.ok) {
                setErrorMessage(result.message ?? '删除失败')
                return
            }

            
            console.log('已删除文章', result.data.id)
            clearBlogListCache()
            navigate('/blog')                        
        } catch {
            setErrorMessage('网络异常，请稍后重试')
        } finally {
            setDeleting(false)
        }
    }

    async function handleLike() {
        if (liked || liking) return

        setLiking(true)
        try {
            const response = await fetch(`/api/posts/${id}/like`, {
                method: 'POST',
                headers: { Accept: 'application/json' },
            })
            const result = await response.json()
            if (!response.ok) return

            const likeCount = result.data.likeCount
            if (post) updateBlogCard(post.id, { likeCount })
            setPost(prev => prev ? { ...prev, likeCount } : prev)

            /* liked 为 false 说明这个 IP 之前点过，后端没重复加数，
               本地也标成已赞，避免按钮一直是可点状态 */
            setLiked(true)
            localStorage.setItem(`liked_${id}`, '1')
        } catch {
            /* 点赞失败不值得打断阅读，静默处理 */
        } finally {
            setLiking(false)
        }
    }

    if (loading) return (
        <>
            <PostToolbar />
            <PostSkeleton />
        </>
    )
    if (notFound || !post) return (
        <>
            <PostToolbar />
            <p>文章不存在</p>
        </>
    )
    return (
        <>
            <PostToolbar>
                <span className="post-toolbar-actions">
                    <Link className="post-edit post-chat-link" to={'/ask?post=' + encodeURIComponent(post.id)}>问这篇</Link>
                    {token && <>
                        <button
                            type="button"
                            className="post-edit"
                            onClick={() => navigate(`/blog/${id}/edit`)}
                        >
                            <PencilIcon className="post-delete-icon" />
                            编辑
                        </button>
                        <button
                            type="button"
                            className="post-delete"
                            onClick={handleDelete}
                            disabled={deleting}
                        >
                            <TrashIcon className="post-delete-icon" />
                            {deleting ? '删除中…' : '删除文章'}
                        </button>
                    </>}
                </span>
            </PostToolbar>
            <h2>{post.title}</h2>

            {/* 元信息行。必须带 class：post.css 里 `#root > p` 是正文样式
                （17px / 行高 1.9 / 72px 下边距），不加类会把这行字撑成正文 */}
            <p className="post-detail-meta">
                <time className="post-detail-date">{formatDate(post.createTime)}</time>

                <span className="post-detail-item" title="读到正文末尾后计入阅读">
                    <EyeIcon className="post-detail-icon" />
                    {post.viewCount}
                </span>

                <button
                    type="button"
                    className={liked ? 'post-like is-liked' : 'post-like'}
                    onClick={handleLike}
                    disabled={liking || liked}
                    aria-pressed={liked}
                    title={liked ? '已经赞过了' : '点个赞'}
                >
                    <HeartIcon className="post-detail-icon" filled={liked} />
                    {post.likeCount}
                </button>
            </p>

            <PostBody postId={post.id} content={post.content} onRead={updateReadCount} />
            {errorMessage && <p className="post-error">{errorMessage}</p>}
            <CommentSection postId={post.id} />
        </>
    )
}

/* 正文里的站内链接要不要交给 Router，按这张表判断。
   必须和 App.tsx 里注册的路由保持同步 —— 新增一级路由时记得加进来，
   否则那个路由在正文里点不动（会被当成静态文件交给浏览器整页跳转）。 */
const ROUTE_SEGMENTS = new Set(['', 'resume', 'blog', 'galaxy', 'admin', 'ask'])

/* 正文
 *
 * 用 article 而不是 div：home.css 的 `#root > div:not(.resume-page)`
 * 会把任何顶层 div 当成首页容器（flex:1 + 90px 内边距 + 垂直居中），
 * 正文套进去整页布局立刻崩。顶栏工具条和评论区踩的是同一个坑，
 * 项目里统一用 nav / section / article 避开，这里跟随该约定。
 *
 * 渲染结果走 useMemo：点个赞、发条评论都会让 Post 重渲染，
 * 不缓存的话每次都要把整篇 Markdown 重新解析一遍。
 *
 * 这里用 dangerouslySetInnerHTML 是有前提的 —— 内容已经过
 * util/markdown.ts 里的 DOMPurify.sanitize，不是直接吃接口返回。
 */
function PostBody({ postId, content, onRead }: {
    postId: string
    content: string
    onRead: (postId: string, viewCount: number) => void
}) {
    const html = useMemo(() => renderMarkdown(content), [content])
    const navigate = useNavigate()
    const bodyRef = useRef<HTMLElement>(null)
    usePostRead(postId, bodyRef, onRead)

    /* 手写的 <a target="_blank"> 默认不带 rel，新标签页能通过
       window.opener 把原页面导航到钓鱼站（tabnabbing）。
       DOMPurify 只负责"放行 rel"，不会自己补，所以渲染后统一加一遍。 */
    useEffect(() => {
        const root = bodyRef.current
        if (!root) return
        for (const a of root.querySelectorAll('a[target="_blank"]')) {
            a.setAttribute('rel', 'noopener noreferrer')
        }
    }, [html])

    /* .fx-reveal 的触发
     *
     * 正文里写 <div class="fx-reveal"> 的元素初始是 opacity: 0，
     * 靠这里在进入视口时补 .is-visible 才会淡入。观察器不可用时必须
     * 立刻补上 —— 否则那些内容永远看不见，不是"没动画"而是"没内容"。 */
    useEffect(() => {
        const root = bodyRef.current
        if (!root) return

        const targets = root.querySelectorAll<HTMLElement>('.fx-reveal')
        if (targets.length === 0) return

        if (typeof IntersectionObserver === 'undefined') {
            targets.forEach(el => el.classList.add('is-visible'))
            return
        }

        const io = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue
                entry.target.classList.add('is-visible')
                io.unobserve(entry.target)   /* 只播一次，来回滚不再闪 */
            }
        }, {
            /* 底部收 12%：元素刚露头就播完，等它完全进入视口反而看不到过程 */
            rootMargin: '0px 0px -12% 0px',
            threshold: 0.1,
        })

        targets.forEach(el => io.observe(el))
        return () => io.disconnect()
    }, [html])

    /* 正文里的链接分三种走法，全靠这一处事件委托。
       不逐个绑定：正文是 dangerouslySetInnerHTML 塞进来的，
       每次内容变化都要重新绑一遍，委托在容器上只挂一次。 */
    const handleLinkClick = (e: ReactMouseEvent<HTMLElement>) => {
        /* 浏览器自己的行为要留着：右键、中键、Ctrl/⌘ 点击开新标签、
           Shift 点击开窗口。这些场景抢过来只会让用户困惑。 */
        if (e.defaultPrevented || e.button !== 0) return
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return

        const anchor = (e.target as HTMLElement).closest('a')
        if (!anchor) return
        if (anchor.hasAttribute('download')) return
        if (anchor.target && anchor.target !== '_self') return

        const href = anchor.getAttribute('href')
        if (!href) return

        /* 1. 页内锚点：平滑滚到目标标题。
           浏览器原生跳转会瞬移，长文里根本看不清自己到哪了。 */
        if (href.startsWith('#')) {
            e.preventDefault()
            let id = href.slice(1)
            try {
                id = decodeURIComponent(id)
            } catch {
                /* href 里有非法百分号编码，按原样找 */
            }
            document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            return
        }

        let url: URL
        try {
            url = new URL(href, window.location.href)
        } catch {
            return
        }

        /* 2. 站外链接照常交给浏览器（配合 target 走新窗口） */
        if (url.origin !== window.location.origin) return

        /* 3. 站内链接：走 Router。原生跳转会整页重载，
           顶栏、主题、滚动位置全部重建，白屏一下很像出错。
           但「同源」不等于「都是 React 路由」—— public/ 下的静态页
           （/interactive/xxx.html）就在同源内，交给 navigate 会跳进一个
           没有匹配规则、也没有渲染任何东西的路径。所以只放行 App.tsx
           里真正注册过的第一段路径，其余交给浏览器自己导航。 */
        const segment = url.pathname.split('/')[1] ?? ''
        if (!ROUTE_SEGMENTS.has(segment)) return

        e.preventDefault()
        navigate(`${url.pathname}${url.search}${url.hash}`)
    }

    return (
        <article
            ref={bodyRef}
            className="post-body"
            onClick={handleLinkClick}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    )
}

/* 阅读页顶部工具条
 *
 * 用 nav 当容器，不用 div —— home.css 的 `#root > div:not(.resume-page)`
 * 会把任何顶层 div 当成首页容器（flex:1 + padding 90px + 垂直居中），
 * 包一层详情页布局立刻崩。
 *
 * 布局是 space-between：左边"离开"，右边"危险操作"，中间留空。
 * 删除按钮通过 children 传进来，这样工具条本身不需要知道删除逻辑，
 * 加载中和"文章不存在"两种状态只渲染左半边。
 *
 * 从列表点进来时回到原来的历史记录。直接打开文章时进入博客列表。
 */
function PostToolbar({ children }: { children?: ReactNode }) {
    const navigate = useNavigate()
    const { state } = useLocation()

    function goBack() {
        if (state?.fromBlogList === true) {
            navigate(-1)
        } else {
            navigate('/blog')
        }
    }

    return (
        <nav className="post-toolbar">
            <button type="button" className="post-back" onClick={goBack}>
                <span className="post-back-arrow" aria-hidden="true">←</span>
                返回列表
            </button>
            {children}
        </nav>
    )
}
