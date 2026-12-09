import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { CommentNotificationsLink } from './commentNotificationsLink'
import './header.css'

/* 导航项集中声明，加一项只改这里。
 * end: true 只对首页需要 —— 否则 "/" 会匹配所有路由，一直处于选中态。 */
const NAV_ITEMS = [
    { to: '/', label: '首页', end: true },
    { to: '/resume', label: '简历' },
    { to: '/blog', label: '博客' },
    { to: '/framework', label: '框架' },
    { to: '/galaxy', label: '星图' },
    { to: '/ask', label: '问答' },
]

export function Header() {
    const ref = useRef<HTMLElement>(null)

    /* 把顶栏高度写进 --header-h。
     * 文章页的「返回列表」要 sticky 在顶栏下沿，但它得知道顶栏有多高 ——
     * 顶栏高度由字号、内边距、导航胶囊共同撑开，断点之间还会变，写死必然错位。
     * ResizeObserver 比监听 window.resize 准：字体加载完、窗口缩放、断点切换都能捕捉到。 */
    useEffect(() => {
        const el = ref.current
        if (!el) return

        const sync = () => {
            document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`)
        }

        sync()
        const observer = new ResizeObserver(sync)
        observer.observe(el)
        return () => observer.disconnect()
    }, [])

    return (
        <header className="header" ref={ref}>
            <h1>CatAndFish</h1>
            <nav className="nav" aria-label="主导航">
                {NAV_ITEMS.map(item => (
                    <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) => isActive ? 'nav-link is-active' : 'nav-link'}
                    >
                        {item.label}
                    </NavLink>
                ))}
                <CommentNotificationsLink />
            </nav>
        </header>
    )
}
