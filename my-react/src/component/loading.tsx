import './loading.css'

/* 加载态的三种形态，都避免了"外层套 div"：
 * home.css 里的 `#root > div:not(.resume-page)` 会把任何顶层 div 当成首页容器
 * （flex: 1 + padding 90px + 垂直居中），包一层布局立刻崩。
 * 所以这里分别用 section / ul 当根元素。 */

/* ---- 旋转环 ---- */

interface SpinnerProps {
    size?: number
}

export function Spinner({ size = 16 }: SpinnerProps) {
    return (
        <span
            className="spinner"
            style={{ width: size, height: size }}
            aria-hidden="true"
        />
    )
}

/* ---- 一行提示：环 + 文字，用于翻页 ----
 * role="status" + aria-live 让读屏软件能读出来，普通文字提示做不到。 */

interface LoadingProps {
    text?: string
}

export function Loading({ text = '加载中' }: LoadingProps) {
    return (
        <section className="loading-state" role="status" aria-live="polite">
            <Spinner size={14} />
            <span>{text}</span>
        </section>
    )
}

/* ---- 博客列表骨架 ----
 * 用 ul 是为了和真正的列表共用 #root > ul 那套 grid + padding，
 * 加载完成切过去时位置不会跳动。 */

interface BlogSkeletonProps {
    rows?: number
}

export function BlogSkeleton({ rows = 3 }: BlogSkeletonProps) {
    return (
        <ul className="blog-skeleton" aria-hidden="true">
            {Array.from({ length: rows }, (_, i) => (
                <li key={i}>
                    <div className="skeleton-card">
                        <span className="skeleton-line skeleton-card-title" />
                        <span className="skeleton-line skeleton-card-sub" />
                    </div>
                </li>
            ))}
        </ul>
    )
}

/* ---- 文章详情骨架 ---- */

export function PostSkeleton() {
    return (
        <section className="post-skeleton" aria-hidden="true">
            <span className="skeleton-line skeleton-post-title" />
            <span className="skeleton-line" />
            <span className="skeleton-line" />
            <span className="skeleton-line skeleton-post-short" />
        </section>
    )
}
