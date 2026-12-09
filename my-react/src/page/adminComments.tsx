import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { markCommentsRead } from '../util/commentNotifications'
import { formatDateTime } from '../util/format'
import './adminComments.css'

interface RecentComment {
    id: number
    postId: string
    postTitle: string
    nickname: string
    content: string
    createTime: string
    pending: boolean
}

export function AdminComments() {
    const token = localStorage.getItem('token')
    return token ? <RecentComments token={token} /> : <Navigate to="/admin" replace />
}

function RecentComments({ token }: { token: string }) {
    const [comments, setComments] = useState<RecentComment[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [expired, setExpired] = useState(false)
    const [refresh, setRefresh] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        async function load() {
            setLoading(true)
            setError('')
            try {
                const response = await fetch('/api/admin/comments', {
                    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                })
                if (controller.signal.aborted || localStorage.getItem('token') !== token) return
                if (response.status === 401) {
                    setExpired(true)
                    return
                }
                if (!response.ok) throw new Error('Unable to load comments')
                const result = await response.json() as { data: RecentComment[] }
                if (controller.signal.aborted || localStorage.getItem('token') !== token) return
                setComments(result.data)
                markCommentsRead(result.data[0]?.id ?? 0)
            } catch {
                if (!controller.signal.aborted) setError('留言暂时加载失败，请刷新重试。')
            } finally {
                if (!controller.signal.aborted) setLoading(false)
            }
        }
        void load()
        return () => controller.abort()
    }, [token, refresh])

    if (expired) return <Navigate to="/admin" replace />
    return (
        <main className="admin-comments">
            <div className="admin-comments-heading">
                <h2>最近留言</h2>
                <button type="button" disabled={loading} onClick={() => setRefresh(current => current + 1)}>刷新</button>
            </div>
            {loading && <p role="status">正在加载留言…</p>}
            {error && <p role="alert">{error}</p>}
            {!loading && !error && !comments.length && <p>暂时没有留言。</p>}
            {comments.length > 0 && (
                <ul className="admin-comments-list">
                    {comments.map(comment => (
                        <li key={comment.id}>
                            <Link to={`/blog/${encodeURIComponent(comment.postId)}#${comment.pending ? 'comments' : `comment-${comment.id}`}`}>
                                {comment.postTitle}
                            </Link>
                            <p className="admin-comments-meta">
                                <span>{comment.nickname}</span>
                                <time dateTime={comment.createTime}>{formatDateTime(comment.createTime)}</time>
                                {comment.pending && <span>待审核</span>}
                            </p>
                            <p className="admin-comments-body">{comment.content}</p>
                        </li>
                    ))}
                </ul>
            )}
        </main>
    )
}
