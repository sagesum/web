export interface PublishedArticle {
    id: string
    title: string
    content: string
}

export interface FrameworkChapter {
    sourcePath: string
    title: string
    heading: string
    content: string
}

type ChatDocument = PublishedArticle | FrameworkChapter

export interface ChatPassage {
    sourcePath: string
    postId?: string
    title: string
    heading: string
    text: string
}

const wordSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
const ignoredWords = new Set([
    '什么', '怎么', '如何', '为什么', '怎样', '能不能', '可以', '帮我', '一下',
    '这个', '那个', '这篇', '文章', '博客', '主要', '内容', '告诉', '介绍', '讲讲',
    '问题', '时候', '使用', '不是', '是不是', '需要', '有哪些', '什么样', '具体',
    '为什么会', '什么时候', '何时', '哪些', '导致', '触发', '改动', '频繁', '解决', '能否', '关于',
    'the', 'and', 'what', 'how', 'why', 'does', 'can', 'about', 'explain', 'please',
    'is', 'are', 'with', 'of', 'to', 'for', 'in', 'an', 'it', 'my', 'use',
])

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
const englishWords = (value: string) => value.match(/[a-z][a-z0-9_+#*]*/g) ?? []
const broadTopics = new Set(['unity', 'react', 'egg', 'c#'])

export function searchTerms(question: string) {
    const normalized = normalize(question)
    const terms = new Set(englishWords(normalized).filter(word => word.length >= 2))
    for (const word of wordSegmenter.segment(normalized)) {
        if (word.isWordLike && /^[\p{Script=Han}]{2,}$/u.test(word.segment)) terms.add(word.segment)
    }
    const meaningful = [...terms].filter(term => !ignoredWords.has(term))
    const specific = meaningful.filter(term => !broadTopics.has(term))
    return (specific.length ? specific : meaningful).slice(0, 18)
}

function plainText(markdown: string) {
    return markdown
        .replace(/!\[[^\]]*\]\([^\n)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^\n)]*\)/g, '$1')
        .replace(/<\/?[a-zA-Z][\w-]*(?:\s[^<>]*)?\s*\/?>/g, '')
        .replace(/^\s*(?:>\s*|[-*+]\s+|\d+\.\s+)/gm, '')
        .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '$1$2')
        .replace(/`+([^`\n]+)`+/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
}

export function passagesFor(article: ChatDocument): ChatPassage[] {
    if ('sourcePath' in article) {
        const { title, heading, sourcePath, content } = article
        return content.split('\n\n').filter(text => text.length >= 10).map(text => ({ sourcePath, title, heading, text }))
    }

    const articleSource = { postId: article.id, sourcePath: '/blog/' + encodeURIComponent(article.id), title: article.title }
    const content = article.content
        .replace(/<!--[^]*?-->/g, '')
        .replace(/<(script|style|iframe)\b[^>]*>[^]*?<\/\1\s*>/gi, '')
        .replace(/^\s*(?:```|~~~)[^\r\n]*\r?\n[^]*?^\s*(?:```|~~~)\s*$/gm, '')
    const passages: ChatPassage[] = []
    let heading = ''
    let paragraph: string[] = []

    function addParagraph() {
        const text = plainText(paragraph.join('\n'))
        paragraph = []
        if (text.length < 12 || text.startsWith('|')) return
        for (let start = 0; start < text.length; start += 450) {
            passages.push({ ...articleSource, heading, text: text.slice(start, start + 450) })
        }
    }

    for (const line of content.split(/\r?\n/)) {
        const title = line.match(/^\s*#{1,6}\s+(.+)$/)
        if (title || !line.trim()) {
            addParagraph()
            if (title) heading = plainText(title[1])
        } else {
            paragraph.push(line)
        }
    }
    addParagraph()
    return passages
}

export function isArticleSummary(question: string) {
    return /^(?:(?:请|帮我|给我)\s*)*(?:总结(?:一下)?(?:这篇(?:文章)?|本文)|(?:这篇(?:文章)?|本文)(?:主要)?(?:讲了?什么|说了?什么))[？?。\s]*$/.test(question)
}

export function relevantPassages(
    documents: ChatDocument[],
    passages: ChatPassage[],
    question: string,
    previousQuestion?: string,
): ChatPassage[] {
    const terms = searchTerms(previousQuestion ? previousQuestion + ' ' + question : question)
    if (!terms.length) return []

    const documentTerms = documents.map(document => {
        const heading = 'heading' in document ? document.heading + '\n' : ''
        const text = normalize(document.title + '\n' + heading + document.content)
        return { text, words: new Set(englishWords(text)) }
    })
    const weights = terms.map(term => {
        const frequency = documentTerms.filter(document =>
            /^[a-z]/.test(term) ? document.words.has(term) : document.text.includes(term)).length
        return 1 + Math.log((documents.length + 1) / (frequency + 1))
    })

    const ranked = passages.flatMap(passage => {
        const title = normalize(passage.title)
        const section = normalize(passage.heading)
        const body = normalize(passage.text)
        const titleWords = new Set(englishWords(title))
        const sectionWords = new Set(englishWords(section))
        const bodyWords = new Set(englishWords(body))
        let matches = 0
        let bodyMatches = 0
        let score = 0
        for (const [index, term] of terms.entries()) {
            const isLatin = /^[a-z]/.test(term)
            const inTitle = isLatin ? titleWords.has(term) : title.includes(term)
            const inSection = isLatin ? sectionWords.has(term) : section.includes(term)
            const inBody = isLatin ? bodyWords.has(term) : body.includes(term)
            if (inTitle || inSection || inBody) matches++
            if (inBody) bodyMatches++
            score += (Number(inTitle) * 3 + Number(inSection) * 2 + Number(inBody) * 4) * weights[index]
        }
        if (matches < Math.ceil(terms.length * .6) || !bodyMatches) return []
        return [{ passage, score: score * matches / terms.length }]
    }).sort((left, right) => right.score - left.score)

    return ranked.slice(0, 8).map(item => item.passage)
}

function numericDetails(text: string) {
    const withoutListMarkers = text.normalize('NFKC').replace(/(^|[\n:;。!?])[\t ]*\d+(?:\.[\t ]+|[)、][\t ]*)/g, '$1')
    return withoutListMarkers.match(/\d+(?:\.\d+)*/g) ?? []
}

export function readChatAnswer(content: unknown, candidates: ChatPassage[]) {
    if (typeof content !== 'string') return undefined
    try {
        const { answer, sources } = JSON.parse(content) as { answer?: unknown; sources?: unknown }
        if (!Array.isArray(sources) || sources.length > 4 ||
            !sources.every(id => Number.isInteger(id) && id >= 1 && id <= candidates.length)) return undefined
        if (answer === null && !sources.length) return null
        if (typeof answer !== 'string' || !answer.trim() || answer.length > 1600 || !sources.length) return undefined
        const plainAnswer = answer.trim().replace(/\*\*([^*\n]+)\*\*/g, '$1')
        const passages = [...new Set<number>(sources)].map(id => candidates[id - 1])
        const supportedNumbers = new Set(passages.flatMap(({ title, heading, text }) => numericDetails(title + '\n' + heading + '\n' + text)))
        if (numericDetails(answer).some(value => !supportedNumbers.has(value))) return undefined
        return { answer: plainAnswer, passages }
    } catch {
        return undefined
    }
}
