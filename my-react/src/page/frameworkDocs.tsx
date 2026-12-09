import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import csharp from 'highlight.js/lib/languages/csharp'
import modulesDocument from '../../../content/drafts/framework-pages/framework-modules-preview.html?raw'
import explorerDocument from '../../../content/drafts/framework-pages/core-explorer.html?raw'
import { FrameworkNetwork } from './frameworkNetwork'
import { FrameworkLayers } from './frameworkLayers'
import './frameworkDocs.css'

const draftDetails = import.meta.glob<string>([
  '../../../content/drafts/framework-pages/details/*.html',
  '!../../../content/drafts/framework-pages/details/module-network.html',
], { query: '?raw', import: 'default', eager: true })

const detailSources = new Map(Object.entries(draftDetails).map(([path, source]) => [
  path.slice(path.lastIndexOf('/') + 1, -5), source,
]))

function readDocument(source: string) {
  const document = new DOMParser().parseFromString(source, 'text/html')
  const main = document.querySelector('main')
  const header = main?.querySelector('header')
  const title = header?.querySelector('h1')?.textContent
  if (!main || !header || !title) throw new Error('Framework document is missing its main heading')

  const intro = header.querySelector('p')?.textContent
  const backLink = header.querySelector('a[href]')
  const parentLink = backLink?.getAttribute('href')
  header.remove()

  const routeFor = (href: string) => {
    const sourceMatch = href.match(/^(?:[^?#]*\/)?([^/?#]+)\.html(#[^\s]*)?$/)
    if (!sourceMatch) return href
    const [, page, hash = ''] = sourceMatch
    if (page === 'framework-layers-preview') return '/framework' + hash
    if (page === 'framework-modules-preview') return '/framework/modules' + hash
    if (detailSources.has(page) || page === 'module-network') return '/framework/' + page + hash
    return href
  }

  for (const link of main.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')
    if (href) link.setAttribute('href', routeFor(href))
  }

  if (!hljs.getLanguage('csharp')) hljs.registerLanguage('csharp', csharp)
  for (const code of main.querySelectorAll('pre > code')) {
    const pre = code.parentElement
    if (!pre) continue
    const figure = document.createElement('figure')
    const caption = document.createElement('figcaption')
    caption.textContent = 'C#'
    figure.className = 'code-block'
    pre.before(figure)
    figure.append(caption, pre)
    code.classList.add('hljs')
    code.innerHTML = hljs.highlight(code.textContent ?? '', { language: 'csharp', ignoreIllegals: true }).value
  }

  return {
    title,
    intro,
    parentPath: parentLink ? routeFor(parentLink) : '/framework',
    backLabel: backLink?.textContent?.trim() || '← 返回框架总览',
    markup: {
      __html: DOMPurify.sanitize(main.innerHTML, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'script', 'iframe', 'form'],
        FORBID_ATTR: ['style'],
      }),
    },
  }
}

function FrameworkDocument({ source, isModules = false }: { source: string; isModules?: boolean }) {
  const doc = useMemo(() => readDocument(source), [source])
  const ref = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    if (!hash) return
    const target = document.getElementById(hash.slice(1))
    if (!target || !ref.current?.contains(target)) return
    const frame = requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hash, doc])

  function followDocumentLink(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="/framework"]') : null
    const href = link?.getAttribute('href')
    if (!href) return
    event.preventDefault()
    void navigate(href)
  }

  return (
    <main className="network-page framework-doc-page" ref={ref} aria-labelledby="framework-doc-title">
      <header className="network-page-heading">
        <Link className="framework-doc-back" to={doc.parentPath}>{doc.backLabel}</Link>
        <h1 id="framework-doc-title">{doc.title}</h1>
        {doc.intro && <p>{doc.intro}</p>}
      </header>
      <div
        className={isModules ? 'post-body framework-module-overview' : 'post-body framework-detail-body'}
        onClick={followDocumentLink}
        dangerouslySetInnerHTML={doc.markup}
      />
    </main>
  )
}

function explorerWithTheme() {
  const theme = getComputedStyle(document.documentElement)
  const aliases = {
    paper: '--bg', white: '--surface', ink: '--text-h', muted: '--text', line: '--border',
    blue: '--brand-strong', 'blue-bg': '--code-bg', teal: '--brand-strong', 'teal-bg': '--code-bg',
    orange: '--brand-strong', 'orange-bg': '--code-bg', violet: '--brand-2', 'violet-bg': '--code-bg',
    red: '--danger', shadow: '--shadow-sm',
  }
  const variables = Object.entries(aliases).map(([key, name]) => `--${key}:${theme.getPropertyValue(name)};`).join('')
  return explorerDocument.replace('</head>', `<style>
    :root {${variables} color-scheme:${theme.colorScheme};}
    .topbar, .stage[aria-current=step], .zoom-card, .zoom-back {background:var(--white);}
    .archbox, .zoom-toolbar {background:var(--blue-bg);}
    .wire-label {fill:var(--muted);stroke:var(--paper);}
  </style></head>`)
}

function FrameworkExplorer() {
  const [source, setSource] = useState(explorerWithTheme)
  useLayoutEffect(() => {
    const observer = new MutationObserver(() => setSource(explorerWithTheme()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return (
    <main className="network-page framework-explorer-page" aria-labelledby="framework-explorer-title">
      <header className="network-page-heading">
        <Link className="framework-doc-back" to="/framework">← 返回框架总览</Link>
        <h1 id="framework-explorer-title">核心框架交互手册</h1>
      </header>
      <iframe title="核心框架交互手册" sandbox="allow-scripts" srcDoc={source} />
    </main>
  )
}

function FrameworkChapter() {
  const { chapter = '' } = useParams()
  if (chapter === 'module-network') return <FrameworkNetwork />
  const source = detailSources.get(chapter)
  if (source) return <FrameworkDocument source={source} />
  return (
    <main className="network-page">
      <h1>找不到这个章节</h1>
      <Link to="/framework">返回框架总览</Link>
    </main>
  )
}

export function FrameworkDocs() {
  const { hash } = useLocation()
  useLayoutEffect(() => {
    if (!hash) return
    const section = document.getElementById(hash.slice(1))
    if (!section?.closest('.framework-layer-page')) return
    const frame = requestAnimationFrame(() => section.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [hash])
  return (
    <Routes>
      <Route index element={<FrameworkLayers />} />
      <Route path="modules" element={<FrameworkDocument source={modulesDocument} isModules />} />
      <Route path="core-explorer" element={<FrameworkExplorer />} />
      <Route path=":chapter" element={<FrameworkChapter />} />
    </Routes>
  )
}
