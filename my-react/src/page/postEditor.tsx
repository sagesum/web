/* 写文章 / 改文章
 *
 * 一个组件两种模式，靠路由参数区分：
 *   /admin/new      → 新建，POST
 *   /blog/:id/edit  → 编辑，PUT
 *
 * 编辑模式通过 /api/posts/:id/raw 读取正文，支持未发布的草稿。
 */
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { clearBlogListCache, updateBlogCard } from "../data/blogListCache"
import { renderMarkdown } from "../util/markdown"
import './post.css'   /* 预览区要用正文的排版规则，不引这里样式会缺一半 */
import './postEditor.css'

export function PostEditor() {
    const { id } = useParams<{ id: string }>()
    const isEdit = Boolean(id)
    const navigate = useNavigate()

    const [title, setTitle] = useState('')
    const [content, setContent] = useState('')
    const [loading, setLoading] = useState(isEdit)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [preview, setPreview] = useState(false)

    /* 预览和正文走同一个渲染函数，所见即所得；
       不缓存的话每次敲一个字符都要重新解析整篇 */
    const previewHtml = useMemo(
        () => (preview ? renderMarkdown(content) : ''),
        [preview, content],
    )

    useEffect(() => {
        if (!id) return

        let cancelled = false
        setLoading(true)
        setError('')

        ;(async () => {
            try {
                const res = await fetch(`/api/posts/${id}/raw`, {
                    headers: {
                        Accept: 'application/json',
                        Authorization: `Bearer ${localStorage.getItem('token')}`,
                    },
                })

                if (cancelled) return

                /* token 过期就当没登录处理，回登录页而不是在这里报错 */
                if (res.status === 401) {
                    localStorage.removeItem('token')
                    navigate('/admin')
                    return
                }

                const json = await res.json()
                if (!res.ok) {
                    setError(json.message ?? '读取原文失败')
                    return
                }

                setTitle(json.data.title ?? '')
                setContent(json.data.content ?? '')
            } catch {
                if (!cancelled) setError('网络异常，读取不到原文')
            } finally {
                if (!cancelled) setLoading(false)
            }
        })()

        return () => { cancelled = true }
    }, [id, navigate])

    async function handleSubmit(e: FormEvent) {
        e.preventDefault()
        if (saving) return

        setSaving(true)
        setError('')

        try {
            const res = await fetch(isEdit ? `/api/posts/${id}` : '/api/posts', {
                method: isEdit ? 'PUT' : 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    Authorization: `Bearer ${localStorage.getItem('token')}`,
                },
                body: JSON.stringify({ title, content }),
            })
            const json = await res.json()

            if (res.status === 401) {
                localStorage.removeItem('token')
                navigate('/admin')
                return
            }

            if (!res.ok) {
                setError(json.message ?? '保存失败')
                return
            }

            /* 编辑后回文章本身，新建后回列表：
               改完最想确认的是"改对了没有"，不是"列表多了一行" */
            if (isEdit) {
                updateBlogCard(json.data.id, { title: json.data.title })
            } else {
                clearBlogListCache()
            }
            navigate(`/blog/${json.data.id}`)
        } catch {
            setError('网络异常，请稍后重试')
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return <section className="editor editor-state">正在读取原文…</section>
    }

    return (
        <form
            className={preview ? 'editor is-previewing' : 'editor'}
            onSubmit={handleSubmit}
        >
            <header className="editor-bar">
                <span className="editor-mode">
                    {isEdit ? (
                        <>
                            编辑 <code>{id}</code>
                            <Link className="editor-view" to={`/blog/${id}`}>查看</Link>
                        </>
                    ) : '写新文章'}
                </span>

                <button
                    type="button"
                    className="editor-ghost"
                    onClick={() => setPreview(v => !v)}
                    aria-pressed={preview}
                >
                    {preview ? '关闭预览' : '预览'}
                </button>
            </header>

            <input
                className="editor-title"
                placeholder="标题"
                value={title}
                onChange={e => setTitle(e.target.value)}
                disabled={saving}
            />

            <div className="editor-panes">
                <textarea
                    className="editor-content"
                    placeholder="正文，支持 Markdown 和 HTML：## 标题、- 列表、**加粗**、`代码`、三个反引号围出代码块；也可以直接写 <details> <mark> <kbd>，或 <div class=&quot;fx-note&quot;> 做提示框"
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    disabled={saving}
                />

                {preview && (
                    <article
                        className="post-body editor-preview"
                        dangerouslySetInnerHTML={{ __html: previewHtml }}
                    />
                )}
            </div>

            <footer className="editor-foot">
                <span className="editor-hint">
                    支持 HTML：<code>&lt;details&gt;</code> 折叠、<code>&lt;mark&gt;</code> 高亮、
                    <code>class="fx-note"</code> 提示框、<code>[文字](#标题)</code> 页内跳转
                </span>

                {error && <span className="editor-error" role="alert">{error}</span>}

                <button
                    type="submit"
                    className="editor-submit"
                    disabled={saving || !title.trim() || !content.trim()}
                >
                    {saving ? '保存中…' : isEdit ? '保存修改' : '发布'}
                </button>
            </footer>
        </form>
    )
}
