import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { TrashIcon } from './icons'
import { formatDateTime } from '../util/format'
import './comment.css'

interface CommentItem {
    id: number
    nickname: string
    content: string
    createTime: string
}

/* 游客没有账号，删除凭证只能存在浏览器里。
   后端在创建时回传一次 deleteToken，这里按 id 存起来，
   下次打开同一台机器还能删自己发过的留言。 */
const TOKEN_KEY = 'myblog_comment_tokens'
const NICKNAME_KEY = 'myblog_comment_nickname'

function readTokens(): Record<string, string> {
    try {
        const raw = localStorage.getItem(TOKEN_KEY)
        return raw ? JSON.parse(raw) as Record<string, string> : {}
    } catch {
        return {}
    }
}

function saveToken(id: number, token: string) {
    if (!token) return
    const tokens = readTokens()
    tokens[String(id)] = token
    localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
}

function dropToken(id: number) {
    const tokens = readTokens()
    delete tokens[String(id)]
    localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
}

const MAX_CONTENT = 500
const MAX_NICKNAME = 20

export function CommentSection({ postId }: { postId: string }) {
    const { hash } = useLocation()
    const [items, setItems] = useState<CommentItem[]>([])
    const [loading, setLoading] = useState(true)
    const [nickname, setNickname] = useState(() => localStorage.getItem(NICKNAME_KEY) ?? '')
    const [content, setContent] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')
    const [tokens, setTokens] = useState<Record<string, string>>(readTokens)

    useEffect(() => {
        let cancelled = false
        setLoading(true)
        setError('')

        ;(async () => {
            try {
                const response = await fetch(`/api/posts/${postId}/comments`, {
                    method: 'GET',
                    headers: { Accept: 'application/json' },
                })
                const result = await response.json()
                if (cancelled) return
                if (!response.ok) {
                    setError(result.message ?? '留言加载失败')
                    return
                }
                setItems(result.data as CommentItem[])
            } catch {
                if (!cancelled) setError('网络异常，留言加载失败')
            } finally {
                if (!cancelled) setLoading(false)
            }
        })()

        return () => { cancelled = true }
    }, [postId])

    useEffect(() => {
        if (loading || !/^#(?:comments|comment-\d+)$/.test(hash)) return
        const frame = requestAnimationFrame(() => {
            const target = document.getElementById(hash.slice(1)) ?? document.getElementById('comments')
            target?.scrollIntoView()
        })
        return () => cancelAnimationFrame(frame)
    }, [hash, loading])

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        if (submitting) return

        const name = nickname.trim()
        const text = content.trim()
        if (!name) { setError('先填个昵称'); return }
        if (!text) { setError('留言内容不能为空'); return }

        setSubmitting(true)
        setError('')

        try {
            const response = await fetch(`/api/posts/${postId}/comments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ nickname: name, content: text }),
            })
            const result = await response.json()

            if (!response.ok) {
                setError(result.message ?? '留言失败')
                return
            }

            const { deleteToken, ...comment } = result.data as CommentItem & { deleteToken: string }
            setItems(prev => [...prev, comment])
            saveToken(comment.id, deleteToken)
            setTokens(readTokens())
            localStorage.setItem(NICKNAME_KEY, name)
            setContent('')
        } catch {
            setError('网络异常，稍后再试')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleRemove(id: number) {
        const deleteToken = tokens[String(id)]
        if (!deleteToken) return
        if (!window.confirm('删除这条留言？')) return

        setError('')
        try {
            const response = await fetch(`/api/comments/${id}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ deleteToken }),
            })
            const result = await response.json()

            /* 404 说明后端已经没有这条了，本地同步删掉就行，不用报错 */
            if (!response.ok && response.status !== 404) {
                setError(result.message ?? '删除失败')
                return
            }

            setItems(prev => prev.filter(c => c.id !== id))
            dropToken(id)
            setTokens(readTokens())
        } catch {
            setError('网络异常，稍后再试')
        }
    }

    return (
        <section className="comments" id="comments">
            <h3 className="comments-title">
                留言
                {items.length > 0 && <span className="comments-count">{items.length}</span>}
            </h3>

            <form className="comment-form" onSubmit={handleSubmit}>
                <input
                    className="comment-input"
                    type="text"
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                    maxLength={MAX_NICKNAME}
                    placeholder="昵称"
                    aria-label="昵称"
                />

                <textarea
                    className="comment-textarea"
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    maxLength={MAX_CONTENT}
                    rows={4}
                    placeholder="说点什么…"
                    aria-label="留言内容"
                />

                {/* 蜜罐：正常人看不见，机器人会把 name 为 website 的字段填满。
                    用绝对定位挪出可视区域而不是 display:none，
                    因为部分脚本会跳过 display:none 的字段。 */}
                <input
                    className="comment-honeypot"
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                />

                <div className="comment-actions">
                    <span className="comment-counter">
                        {content.length} / {MAX_CONTENT}
                    </span>
                    <button
                        className="comment-submit"
                        type="submit"
                        disabled={submitting || !nickname.trim() || !content.trim()}
                    >
                        {submitting ? '发送中…' : '发送留言'}
                    </button>
                </div>
            </form>

            {error && <p className="comment-error">{error}</p>}

            {loading && <p className="comment-hint">正在加载留言…</p>}

            {!loading && items.length === 0 && !error && (
                <p className="comment-hint">还没有留言，来说两句。</p>
            )}

            {items.length > 0 && (
                <ul className="comment-list">
                    {items.map(item => (
                        <li key={item.id} className="comment-item" id={`comment-${item.id}`}>
                            <span className="comment-avatar" aria-hidden="true">
                                {item.nickname.slice(0, 1)}
                            </span>
                            <div className="comment-body">
                                <div className="comment-head">
                                    <span className="comment-nick">{item.nickname}</span>
                                    <time className="comment-time">{formatDateTime(item.createTime)}</time>
                                    {tokens[String(item.id)] && (
                                        <button
                                            type="button"
                                            className="comment-remove"
                                            onClick={() => handleRemove(item.id)}
                                            aria-label="删除这条留言"
                                            title="删除这条留言"
                                        >
                                            <TrashIcon size={13} />
                                        </button>
                                    )}
                                </div>
                                <p className="comment-text">{item.content}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
