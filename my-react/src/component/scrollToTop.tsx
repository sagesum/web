
import { useLayoutEffect } from 'react'
import { matchPath, useLocation } from 'react-router-dom'
import { getBlogListEntry } from '../data/blogListCache'

export function ScrollToTop() {
    const { pathname, key } = useLocation()
    const blogKey = matchPath('/blog', pathname) ? key : undefined

    useLayoutEffect(() => {
        const previous = window.history.scrollRestoration
        window.history.scrollRestoration = 'manual'
        return () => { window.history.scrollRestoration = previous }
    }, [])

    useLayoutEffect(() => {
        const scrollY = blogKey ? getBlogListEntry(blogKey)?.scrollY ?? 0 : 0
        window.scrollTo(0, scrollY)
    }, [pathname, blogKey])

    return null
}
