/* Markdown 渲染
 *
 * 管线：Markdown 源码 → marked 转 HTML → highlight.js 给代码上色 → DOMPurify 消毒
 *
 * 三条约束：
 * 1. 数据库里存的始终是 Markdown 原文，转换只发生在展示层。以后换渲染器、
 *    或者做 RSS 输出，都不用回刷历史数据。
 * 2. highlight.js 只注册真正会写的几种语言。全量包 900KB+，
 *    `import hljs from 'highlight.js'` 会把它整个拖进首屏；走 lib/core 按需注册后
 *    压到 40KB 以内，构建产物里能直接量到差别。
 * 3. 渲染结果必须过 DOMPurify。下方是 dangerouslySetInnerHTML，
 *    直接把 marked 的输出塞进 DOM 等于给正文开了 XSS 后门。
 */
import { marked, type Tokens } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'

/* 按需注册。别名（ts / js / sh…）由 registerAliases 补，不然 ```ts 会落空 */
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import bash from 'highlight.js/lib/languages/bash'
import sql from 'highlight.js/lib/languages/sql'
import css from 'highlight.js/lib/languages/css'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import plaintext from 'highlight.js/lib/languages/plaintext'
import csharp from 'highlight.js/lib/languages/csharp'
import cpp from 'highlight.js/lib/languages/cpp'

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('css', css)
hljs.registerLanguage('json', json)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('plaintext', plaintext)
hljs.registerLanguage('csharp', csharp)
hljs.registerLanguage('cpp', cpp)

hljs.registerAliases(['js', 'jsx', 'mjs', 'cjs'], { languageName: 'javascript' })
hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' })
hljs.registerAliases(['sh', 'shell', 'zsh', 'console', 'shellsession'], { languageName: 'bash' })
hljs.registerAliases(['mysql'], { languageName: 'sql' })
hljs.registerAliases(['html', 'vue', 'svg'], { languageName: 'xml' })
hljs.registerAliases(['jsonc'], { languageName: 'json' })
hljs.registerAliases(['text', 'txt'], { languageName: 'plaintext' })
hljs.registerAliases(['cs'], { languageName: 'csharp' })
/* HLSL / ShaderLab 没有官方语言定义，走 cpp：宏、float4、struct、return
   这些关键字和 C 系一致，比完全不上色好读。ShaderLab 的 Properties/SubShader
   块被识别成普通标识符，不影响阅读。 */
hljs.registerAliases(['hlsl', 'shader', 'shaderlab'], { languageName: 'cpp' })

/* 转义顺序不能颠倒：& 必须第一个换，否则会把后面生成的 &lt; 再转一次 */
const escapeHtml = (input: string) =>
    input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escapeAttr = (input: string) => escapeHtml(input).replace(/"/g, '&quot;')

/* ---------------------------------------------------------------------------
 * 标题锚点
 *
 * 给 h2/h3/h4 生成 id，正文里就能写 [跳到某节](#某节) 或者 <a href="#id">。
 * 这一步是站内跳转能用的前提 —— 没有 id 的标题，点锚点链接什么都不会发生。
 *
 * 保留中文：老式 slug 会把中文全丢掉，得到空字符串，反而没法跳。
 * 只去标点、空格转连字符，这样 `## 为什么是 0.09` → `为什么是-009`。
 * ------------------------------------------------------------------------- */

const slugCount = new Map<string, number>()

function slugify(text: string) {
    const base = text
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        /* 去掉标点但保留汉字、字母、数字、连字符。
           `\w` 在 JS 里只匹配 ASCII，所以汉字要单独列出来 */
        .replace(/[^\w\u4e00-\u9fa5-]/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')

    if (!base) return ''

    /* 同一篇里可能出现两个同名小节，重复 id 会让锚点永远只跳第一个 */
    const n = (slugCount.get(base) ?? 0) + 1
    slugCount.set(base, n)
    return n === 1 ? base : `${base}-${n}`
}

marked.use({
    gfm: true,

    /* breaks: true —— 单个换行也当换行。
     * 标准 Markdown 要求空一行才分段，但中文博客更接近随手记的习惯，
     * 按回车就该换行；否则写的人会觉得"我明明换行了，出来却挤成一坨"。 */
    breaks: true,

    renderer: {
        /* 代码块：包一层 figure，把语言名做成角标。
         * 没标语言的块不做高亮猜测 —— highlightAuto 在只注册 8 种语言时
         * 很容易把普通文本认成代码，随机上色比不上色更难看。 */
        code({ text, lang }: Tokens.Code) {
            const name = (lang ?? '').trim().toLowerCase().split(/\s+/)[0]
            const known = name.length > 0 && hljs.getLanguage(name) !== undefined

            const body = known
                ? hljs.highlight(text, { language: name, ignoreIllegals: true }).value
                : escapeHtml(text)

            return (
                '<figure class="code-block">' +
                `<figcaption>${known ? name : 'text'}</figcaption>` +
                `<pre><code class="hljs">${body}</code></pre>` +
                '</figure>'
            )
        },

        /* 标题：补 id，供锚点跳转。
         * this.parser.parseInline 会把标题里的 `code`、**加粗** 正常渲染，
         * 同时取纯文本算 slug —— 直接拿 token.text 会带上 Markdown 标记。 */
        heading(this: any, token: Tokens.Heading) {
            const inner = this.parser.parseInline(token.tokens) as string
            const plain = inner.replace(/<[^>]+>/g, '')
            const slug = slugify(plain)
            const idAttr = slug ? ` id="${escapeAttr(slug)}"` : ''
            const level = token.depth
            return `<h${level}${idAttr}>${inner}</h${level}>`
        },

        /* 图片：加 lazy，长文里几十张图不再全部阻塞首屏。
         * 必须自己转义属性和 alt，marked 的 renderer 返回的是原样 HTML。 */
        image({ href, title, text }: Tokens.Image) {
            const titleAttr = title ? ` title="${escapeAttr(title)}"` : ''
            return `<img src="${escapeAttr(href)}" alt="${escapeAttr(text)}"${titleAttr} loading="lazy" decoding="async">`
        },
    },
})

/* 供页面调用。同步渲染：文章最长也就几万字，异步化只会让调用方多写一层 await */
export function renderMarkdown(source: string): string {
    /* 计数器是模块级的，每渲染一篇必须清零：
       否则第二篇文章的「小结」会拿到 `小结-2`，锚点链接指向别处。 */
    slugCount.clear()

    const html = marked.parse(source, { async: false }) as string

    return DOMPurify.sanitize(html, {
        /* target / rel 是外链需要的；loading / decoding 来自上面的 image renderer，
           默认白名单里没有这两个，不显式放行会被剥掉 */
        ADD_ATTR: ['target', 'rel', 'loading', 'decoding'],

        /* 正文里不该出现的东西。style 标签能改整页样式，
           iframe / form 在个人博客里没有使用场景，一律禁掉 */
        FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input', 'button'],
    })
}
