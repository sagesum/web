import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { homeQuestions } from '../util/blogChatPrompts'
import './blogChat.css'

interface Passage {
  sourcePath: string
  title: string
  heading: string
  text: string
}

type Reply = { passages: Passage[] } & (
  | { mode: 'answer'; answer: string }
  | { mode: 'semantic' | 'retrieval' | 'indexing' | 'no-match' }
)

interface Turn {
  question: string
  reply?: Reply
  error?: string
}

const sitePrompts = [
  ...homeQuestions,
  '这个框架是什么？',
  '为什么频繁 Instantiate 子弹会卡顿？',
]

export function BlogChat() {
  const [searchParams] = useSearchParams()
  const postId = searchParams.get('post') ?? undefined
  const initialQuestion = (searchParams.get('q') ?? '').trim().slice(0, 300)
  return <ChatRoom key={`${postId ?? 'site'}:${initialQuestion}`} postId={postId} initialQuestion={initialQuestion} />
}

function ChatRoom({ postId, initialQuestion }: { postId?: string; initialQuestion: string }) {
  const [question, setQuestion] = useState(initialQuestion)
  const [turns, setTurns] = useState<Turn[]>([])
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  const transcript = useRef<HTMLDivElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    const element = transcript.current
    if (element) element.scrollTop = element.scrollHeight
  }, [turns])

  async function ask(text: string) {
    const next = text.trim()
    if (!next || next.length > 300 || request.current) return

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setQuestion('')
    setTurns(current => [...current, { question: next }])
    const previousQuestion = [...turns].reverse().find(turn => turn.reply?.passages.length)?.question

    function complete(result: Omit<Turn, 'question'>) {
      setTurns(current => current.map((turn, i) => i === current.length - 1 ? { ...turn, ...result } : turn))
    }

    try {
      const response = await fetch('/api/blog-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ question: next, postId, previousQuestion }),
        signal: controller.signal,
      })
      if (!response.ok) {
        complete({ error: response.status === 429 ? '提问太频繁，请稍后再试。' : '问答暂时不可用，请稍后再试。' })
        return
      }
      const json = await response.json() as { data?: Reply }
      if (!json.data || !Array.isArray(json.data.passages)) throw new Error('Invalid reply')
      complete({ reply: json.data })
    } catch {
      if (!controller.signal.aborted) complete({ error: '问答暂时不可用，请稍后再试。' })
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(question)
  }

  return (
    <main className="blog-chat">
      <header className="blog-chat-header">
        <div>
          <h2>{postId ? '问这篇文章' : '站内问答'}</h2>
          <p>{postId ? '根据这篇文章回答你的问题。' : '根据已发布的博客和 CatAndFishFramework 文档回答。'}</p>
        </div>
        {postId && (
          <nav className="blog-chat-scope" aria-label="提问范围">
            <Link to={'/blog/' + encodeURIComponent(postId)}>返回文章</Link>
            <Link to="/ask">全站问答</Link>
          </nav>
        )}
      </header>

      <section className="blog-chat-card" aria-label="站内聊天">
        <div className="blog-chat-log" role="log" aria-label="聊天记录" ref={transcript} tabIndex={0}>
          {turns.length === 0 && (
            <div className="blog-chat-empty">
              <h3>你想了解什么？</h3>
              <ul>
                {(postId ? ['这篇文章主要讲什么？'] : sitePrompts).map(prompt => (
                  <li key={prompt}><button type="button" onClick={() => void ask(prompt)}>{prompt}</button></li>
                ))}
              </ul>
            </div>
          )}
          {turns.map((turn, index) => (
            <div className="blog-chat-turn" key={index}>
              <p className="blog-chat-user"><span>你</span>{turn.question}</p>
              <div className="blog-chat-answer">
                <p className="blog-chat-speaker">站内助理</p>
                {turn.error && <p>{turn.error}</p>}
                {!turn.error && !turn.reply && <p>正在整理回答…</p>}
                {turn.reply?.mode === 'indexing' && <p>正在为站内内容建立语义索引，请稍后再试。</p>}
                {turn.reply?.mode === 'no-match' && (
                  <p>{postId ? '这篇文章里没有找到能回答这个问题的内容。' : '博客和框架文档里暂时没有找到能回答这个问题的内容。'}</p>
                )}
                {turn.reply?.mode === 'answer' && <p className="blog-chat-answer-text">{turn.reply.answer}</p>}
                {(turn.reply?.mode === 'semantic' || turn.reply?.mode === 'retrieval') && (
                  <p>暂时无法生成回答，可以先查看相关原文。</p>
                )}
                {turn.reply && turn.reply.passages.length > 0 && (
                  <details className="blog-chat-sources">
                    <summary>查看原文依据</summary>
                    <ul className="blog-chat-passages">
                      {turn.reply.passages.map((passage, passageIndex) => (
                        <li key={passage.sourcePath + ':' + passageIndex}>
                          <Link to={passage.sourcePath}>{passage.title}</Link>
                          {passage.heading && <p className="blog-chat-passage-heading">{passage.heading}</p>}
                          <blockquote>{passage.text}</blockquote>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>

        <form className="blog-chat-compose" onSubmit={submit}>
          <label htmlFor="blog-question">你的问题</label>
          <div className="blog-chat-input-row">
            <input id="blog-question" value={question} onChange={event => setQuestion(event.target.value)}
              maxLength={300} autoComplete="off" placeholder={postId ? '问问这篇的某一段…' : '输入关于博客或框架的问题…'} />
            <button type="submit" disabled={pending || !question.trim()}>{pending ? '回答中…' : '发送'}</button>
          </div>
        </form>
      </section>
    </main>
  )
}
