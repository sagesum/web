import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { COMMENTS_READ_EVENT, COMMENTS_READ_KEY, readCommentCursor } from '../util/commentNotifications'

const POLL_MS = 30_000

export function CommentNotificationsLink() {
    const { pathname } = useLocation()
    const [status, setStatus] = useState<{ token: string; latestId: number } | null>(null)
    const [readThrough, setReadThrough] = useState(readCommentCursor)

    useEffect(() => {
        let request: AbortController | null = null

        async function refresh() {
            const token = localStorage.getItem('token')
            if (request || document.hidden) return
            if (!token) {
                setStatus(null)
                return
            }

            const controller = new AbortController()
            request = controller
            try {
                const res = await fetch('/api/admin/comments/status', {
                    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                })
                if (controller.signal.aborted || localStorage.getItem('token') !== token) return
                if (res.status === 401) setStatus(null)
                if (!res.ok) return
                const json = await res.json() as { data: { latestId: number } }
                if (!controller.signal.aborted && localStorage.getItem('token') === token) {
                    setStatus({ token, latestId: json.data.latestId })
                }
            } catch {
                // 下次轮询重试，保留上一次成功读取到的提醒。
            } finally {
                if (request === controller) request = null
            }
        }

        function syncRead() { setReadThrough(readCommentCursor()) }
        function onStorage(event: StorageEvent) {
            if (event.key === COMMENTS_READ_KEY || event.key === null) syncRead()
            if (event.key === 'token' || event.key === null) {
                request?.abort()
                request = null
                setStatus(null)
                void refresh()
            }
        }

        void refresh()
        const timer = window.setInterval(refresh, POLL_MS)
        document.addEventListener('visibilitychange', refresh)
        window.addEventListener('focus', refresh)
        window.addEventListener('storage', onStorage)
        window.addEventListener(COMMENTS_READ_EVENT, syncRead)
        return () => {
            request?.abort()
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', refresh)
            window.removeEventListener('focus', refresh)
            window.removeEventListener('storage', onStorage)
            window.removeEventListener(COMMENTS_READ_EVENT, syncRead)
        }
    }, [pathname])

    if (!status || status.token !== localStorage.getItem('token')) return null
    const unread = status.latestId > readThrough
    return (
        <NavLink to="/admin/comments" className={({ isActive }) => isActive ? 'nav-link is-active' : 'nav-link'}
            aria-label={unread ? '留言，有新留言' : '留言'}>
            留言{unread && <span className="nav-comment-dot" aria-hidden="true" />}
        </NavLink>
    )
}
