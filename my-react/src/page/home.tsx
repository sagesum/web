import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { PostSummary } from '../data/blog'
import { homeQuestions } from '../util/blogChatPrompts'
import { formatDate } from '../util/format'
import './home.css'

/* 首页门面那一句 */
const QUOTE = '学然后知不足，教然后知困。'

/* 门面标题，拆成单字后每个字都能被鼠标推开 */
const TITLE = '欢迎来到我的博客'

/* 标点不参与字符悬浮，否则逗号会从字缝里浮起来 */
const PUNCT = /[，。、；：？！「」『』（）《》\s]/

/* 一次请求两处用：状态行算文章数与围观数，最近更新取前三条。
 * pageSize=50 是后端上限，够覆盖一个还在长大的博客。 */
const LIST_URL = '/api/posts?page=1&pageSize=50'

type Health = 'checking' | 'up' | 'down'

/* 首页
 *
 * 一句名句当门面 + 一行站点状态 + 最新三篇，整块居中。
 * 交互都在这里做，样式细节在 home.css：
 *   - 标题里的字会被鼠标推开，指针离开后自己弹回去
 *   - 名句拆成单字，鼠标划过的字会浮起来
 * 没有入场动画，页面一出来就是完整的。
 */
export function Home() {
    const titleRef = useRef<HTMLHeadingElement>(null)
    useTitleRepel(titleRef)

    const { posts, health } = useLatestPosts()

    return (
        <div>
            <h2 ref={titleRef}>
                {Array.from(TITLE).map((ch, i) => (
                    <span key={i}>{ch}</span>
                ))}
            </h2>

            {/* 用 blockquote 而不是 div：这里是引用，不是自己的话 */}
            <blockquote className="hero-intro">
                {/* 拆成单字只是为了让鼠标能逐个划过 */}
                <p>
                    {Array.from(QUOTE).map((ch, i) => (
                        <span key={i} className={PUNCT.test(ch) ? 'is-punct' : undefined}>
                            {ch}
                        </span>
                    ))}
                </p>
            </blockquote>

            <HeroStats posts={posts} health={health} />

            <RecentPosts posts={posts} health={health} />

            <section className="home-ask" aria-labelledby="home-ask-title">
                <div className="home-ask-heading">
                    <h3 id="home-ask-title">站内问答</h3>
                    <Link to="/ask">进入问答 <span aria-hidden="true">→</span></Link>
                </div>
                <p>根据博客文章和框架导览回答。</p>
                <ul>
                    {homeQuestions.map(question => (
                        <li key={question}><Link to={`/ask?q=${encodeURIComponent(question)}`}>{question}</Link></li>
                    ))}
                </ul>
            </section>
        </div>
    )
}

/* 文章列表
 *
 * 这一个请求同时兼任健康检查：拿到数组才亮「运行中」，
 * 502 / 超时 / 解析失败一律算后端离线 —— 否则后端挂了首页还亮着绿灯。
 */
function useLatestPosts() {
    const [posts, setPosts] = useState<PostSummary[] | null>(null)
    const [health, setHealth] = useState<Health>('checking')

    useEffect(() => {
        let cancelled = false

        async function load() {
            try {
                const res = await fetch(LIST_URL, { headers: { Accept: 'application/json' } })
                if (cancelled) return

                // 后端进程挂了时 nginx 直接回 502，这里拿到的是 HTML 错误页而不是 JSON
                if (!res.ok) {
                    setHealth('down')
                    return
                }

                const json = await res.json()
                const list = json?.data as PostSummary[] | undefined
                if (cancelled) return
                if (!Array.isArray(list)) {
                    setHealth('down')
                    return
                }

                setPosts(list)
                setHealth('up')
            } catch {
                // 网络断了、跨域被拦、请求超时，都算后端不可达
                if (!cancelled) setHealth('down')
            }
        }

        load()
        return () => { cancelled = true }
    }, [])

    return { posts, health }
}

/* 标题逐字避让鼠标
 *
 * 位移直接写 element.style.transform，不走 setState —— 指针每帧都在动，
 * 进 state 会触发整页重渲染，而这里只涉及八个 span 的位移。
 *
 * 位置用 offsetLeft / offsetTop 算，不用 getBoundingClientRect：
 * 后者量的是"位移之后"的位置，字被推开后会自己追自己，抖动会越滚越大。
 * offsetLeft 是布局值，不受 transform 影响，量出来始终是静止位置。
 */
function useTitleRepel(ref: RefObject<HTMLHeadingElement | null>) {
    useEffect(() => {
        const el = ref.current
        if (!el) return

        const chars = Array.from(el.querySelectorAll('span'))

        /* 每个字铺同一幅渐变，再按自己的位置切走一段，拼起来就是原来整句的渐变。
         * 字体加载完、窗口缩放都会改变字的排布，所以用 ResizeObserver 跟着重算。 */
        function paint() {
            const w = el!.offsetWidth
            const h = el!.offsetHeight

            for (const ch of chars) {
                ch.style.backgroundSize = `${w}px ${h}px`
                ch.style.backgroundPosition = `${-ch.offsetLeft}px ${-ch.offsetTop}px`
            }
        }

        paint()
        const resize = new ResizeObserver(paint)
        resize.observe(el)

        // 触屏、无精确指针、系统开了「减少动态效果」：只保留渐变，不接管避让
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return () => resize.disconnect()
        }

        const RADIUS = 120 // 影响半径，指针进不到这个圈里字就不动
        const PUSH = 18    // 贴到字中心时的最大推开距离
        let frame = 0

        function move(cx: number, cy: number) {
            const base = el!.getBoundingClientRect()

            for (const ch of chars) {
                const x = base.left + ch.offsetLeft + ch.offsetWidth / 2
                const y = base.top + ch.offsetTop + ch.offsetHeight / 2

                const dx = x - cx
                const dy = y - cy
                const d = Math.hypot(dx, dy)

                // 圈外、或者指针正好压在字中心（方向算不出来）都归位
                if (d >= RADIUS || d < 0.01) {
                    ch.style.transform = ''
                    continue
                }

                // 平方衰减：边缘几乎不动，越近推得越急，过渡不带硬边
                const k = (1 - d / RADIUS) ** 2
                const ox = ((dx / d) * PUSH * k).toFixed(1)
                const oy = ((dy / d) * PUSH * k).toFixed(1)
                ch.style.transform = `translate(${ox}px, ${oy}px)`
            }
        }

        function onMove(e: PointerEvent) {
            const { clientX, clientY } = e
            // 一帧只算一次，鼠标回报率再高也不重算
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => move(clientX, clientY))
        }

        function reset() {
            cancelAnimationFrame(frame)
            for (const ch of chars) ch.style.transform = ''
        }

        window.addEventListener('pointermove', onMove, { passive: true })
        // 指针移出窗口时字必须归位，否则会停在歪掉的位置
        document.addEventListener('pointerleave', reset)

        return () => {
            cancelAnimationFrame(frame)
            window.removeEventListener('pointermove', onMove)
            document.removeEventListener('pointerleave', reset)
            resize.disconnect()
        }
    }, [ref])
}

/* 站点状态行 */
function HeroStats({ posts, health }: { posts: PostSummary[] | null; health: Health }) {
    const count = posts?.length ?? 0
    const views = posts?.reduce((sum, p) => sum + (p.viewCount ?? 0), 0) ?? 0

    const liveLabel = health === 'checking' ? '检测中' : health === 'up' ? '运行中' : '后端离线'

    return (
        <p className="hero-stats">
            {count > 0 && (
                <>
                    {/* 满 50 说明被 pageSize 截断了，标个 + 号避免数字说谎 */}
                    <span>{count}{count >= 50 ? '+' : ''} 篇文章</span>
                    <span>{views.toLocaleString('en-US')} 次阅读</span>
                </>
            )}

            <span className={`hero-live${health === 'down' ? ' is-down' : ''}`}>
                <span className="hero-live-dot" aria-hidden="true" />
                {liveLabel}
            </span>
        </p>
    )
}

/* 最近更新：最新三篇的入口
 *
 * 加载中先占住三行高度，否则内容突然长出来会把上面整块顶上去。
 * 后端离线时不渲染 —— 首页退化成「标题 + 名句 + 后端离线」，不留下半截空行。
 */
function RecentPosts({ posts, health }: { posts: PostSummary[] | null; health: Health }) {
    if (health === 'down') return null

    if (!posts) {
        return (
            <section className="hero-recent is-loading" aria-hidden="true">
                <span className="hero-recent-label">最近更新</span>
                <span className="hero-recent-bar" />
                <span className="hero-recent-bar" />
                <span className="hero-recent-bar" />
            </section>
        )
    }

    const latest = posts.slice(0, 3)
    if (latest.length === 0) return null

    return (
        <section className="hero-recent">
            <span className="hero-recent-label">最近更新</span>
            <ol>
                {latest.map(post => {
                    // 首页只留月-日，年份交给博客列表
                    const date = formatDate(post.createTime).slice(5)

                    return (
                        <li key={post.id}>
                            <Link to={`/blog/${post.id}`}>
                                <span className="hero-recent-title">{post.title}</span>
                                {date && <time className="hero-recent-date">{date}</time>}
                            </Link>
                        </li>
                    )
                })}
            </ol>
        </section>
    )
}
