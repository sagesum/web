import { useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import csharp from 'highlight.js/lib/languages/csharp'
import networkDocument from '../../../content/drafts/framework-pages/details/module-network.html?raw'
import './frameworkNetwork.css'

function readNetworkGuide() {
  const document = new DOMParser().parseFromString(networkDocument, 'text/html')
  const layout = document.querySelector('.network-layout')
  const title = document.querySelector('main > header h1')?.textContent
  const intro = document.querySelector('.network-intro')?.textContent

  if (!layout || !title || !intro) throw new Error('Network guide is missing its title or chapters')

  layout.querySelector('.network-guide')?.classList.add('post-body')
  if (!hljs.getLanguage('csharp')) hljs.registerLanguage('csharp', csharp)
  for (const code of layout.querySelectorAll('figure.listing pre > code')) {
    code.closest('figure')?.classList.add('code-block')
    code.classList.add('hljs')
    code.innerHTML = hljs.highlight(code.textContent ?? '', { language: 'csharp', ignoreIllegals: true }).value
  }

  return {
    title,
    intro,
    markup: { __html: DOMPurify.sanitize(layout.outerHTML, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'script', 'iframe', 'form'],
      FORBID_ATTR: ['style'],
    }) },
  }
}

export function FrameworkNetwork() {
  const content = useMemo(readNetworkGuide, [])
  const pageRef = useRef<HTMLElement>(null)
  const { hash } = useLocation()

  useLayoutEffect(() => {
    const page = pageRef.current
    const nav = page?.querySelector<HTMLElement>('.network-nav')
    const guide = page?.querySelector<HTMLElement>('.network-guide')
    const menu = nav?.querySelector<HTMLElement>('#chapter-menu')
    const progress = nav?.querySelector<HTMLElement>('.network-progress')
    const progressText = nav?.querySelector<HTMLOutputElement>('#chapter-progress-text')
    const progressBar = nav?.querySelector<HTMLProgressElement>('#chapter-progress-bar')
    const searchControls = guide?.querySelector<HTMLElement>('#search-ui')
    const search = guide?.querySelector<HTMLInputElement>('#api-search')
    const result = guide?.querySelector<HTMLElement>('#search-result')
    if (!page || !nav || !guide || !menu || !progress || !progressText || !progressBar || !searchControls || !search || !result) return

    const chapters = [...menu.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')].flatMap(link => {
      const section = document.getElementById(link.hash.slice(1))
      return section && guide.contains(section) ? [{ link, section }] : []
    })
    const rows = [...guide.querySelectorAll<HTMLTableRowElement>('#api-table tbody tr')]
    const rowTerms = rows.map(row => (row.textContent ?? '').toLowerCase())
    const events = new AbortController()
    const { signal } = events
    let current = -1
    let frame: number | undefined

    function updateProgress() {
      frame = undefined
      if (!chapters.length || !progressBar || !progressText || !menu) return

      const scrollRange = document.documentElement.scrollHeight - window.innerHeight
      const atEnd = scrollRange > 0 && window.scrollY >= scrollRange - 2
      const offset = parseFloat(getComputedStyle(chapters[0].section).scrollMarginTop) + 8
      let next = 0
      for (const [index, { section }] of chapters.entries()) {
        if (!atEnd && section.getBoundingClientRect().top > offset) break
        next = index
      }

      if (next !== current) {
        chapters[current]?.link.removeAttribute('aria-current')
        const { link } = chapters[next]
        link.setAttribute('aria-current', 'location')
        progressText.value = `${next + 1} / ${chapters.length} · ${link.textContent}`
        const menuBounds = menu.getBoundingClientRect()
        const linkBounds = link.getBoundingClientRect()
        if (linkBounds.left < menuBounds.left) menu.scrollLeft += linkBounds.left - menuBounds.left
        if (linkBounds.right > menuBounds.right) menu.scrollLeft += linkBounds.right - menuBounds.right
        current = next
      }

      progressBar.value = scrollRange > 0 ? Math.min(100, window.scrollY * 100 / scrollRange) : 100
    }

    const scheduleProgress = () => {
      if (frame === undefined) frame = requestAnimationFrame(updateProgress)
    }
    const measureNav = () => {
      page.style.setProperty('--network-nav-height', `${nav.offsetHeight}px`)
      scheduleProgress()
    }
    const filterApis = () => {
      const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
      let visible = 0
      for (const [index, row] of rows.entries()) {
        row.hidden = !terms.every(term => rowTerms[index].includes(term))
        if (!row.hidden) visible++
      }
      result.textContent = visible ? `显示 ${visible} 组 API` : '没有匹配的 API'
      scheduleProgress()
    }

    progress.hidden = false
    searchControls.hidden = false
    measureNav()
    filterApis()
    search.addEventListener('input', filterApis, { signal })
    window.addEventListener('scroll', scheduleProgress, { passive: true, signal })
    window.addEventListener('resize', measureNav, { signal })
    window.addEventListener('hashchange', scheduleProgress, { signal })
    const resize = new ResizeObserver(measureNav)
    resize.observe(nav)
    resize.observe(guide)

    return () => {
      events.abort()
      resize.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [content])

  useLayoutEffect(() => {
    if (!hash) return
    const target = document.getElementById(hash.slice(1))
    if (!target || !pageRef.current?.contains(target)) return
    // 等顶栏高度写入主题变量，再定位直接访问的章节链接。
    const frame = requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hash])

  return (
    <main className="network-page" ref={pageRef} aria-labelledby="network-page-title">
      <header className="network-page-heading">
        <Link className="framework-doc-back" to="/framework/modules#network">← 返回功能模块</Link>
        <h1 id="network-page-title">{content.title}</h1>
        <p>{content.intro}</p>
      </header>
      <div dangerouslySetInnerHTML={content.markup} />
    </main>
  )
}
