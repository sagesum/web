/* 文章关键词与关联强度计算。
 *
 * 为什么放在服务端：
 *   1. 详情接口 /api/posts/:id 会自增浏览数，星图逐篇拉详情等于把浏览量刷成假数据；
 *   2. 几十篇正文加起来上百 KB，一次算完比发几十个请求省得多。
 *
 * 中文切词用 Intl.Segmenter —— Node 内置的 ICU 分词器，带真实词典，
 * 能把"对象池""六边形""轴向坐标"切成整词。自己滑 n-gram 必然切出
 * "形网""时器""象池"这类碎片，再靠统计去补只能是打补丁；
 * 而装 jieba 又要多几 MB 依赖，ICU 本来就在运行时里。
 */

// 英文功能词：出现频率高但完全没有主题性
const STOP_EN = new Set([
    'the', 'and', 'for', 'not', 'with', 'this', 'that', 'you', 'are', 'was', 'were',
    'but', 'can', 'will', 'would', 'have', 'has', 'had', 'from', 'they', 'them',
    'its', 'our', 'your', 'their', 'what', 'when', 'where', 'which', 'who',
    'how', 'why', 'all', 'any', 'each', 'more', 'most', 'some', 'such', 'than',
    'then', 'there', 'these', 'those', 'into', 'out', 'off', 'over', 'under',
    'about', 'after', 'before', 'also', 'just', 'only', 'very', 'too', 'use',
    'used', 'using', 'string', 'number', 'boolean', 'true', 'false',
    'const', 'let', 'var', 'function', 'return', 'import', 'export', 'default',
    'class', 'interface', 'type', 'void', 'null', 'undefined', 'new',
    'public', 'private', 'static', 'async', 'await', 'else', 'while', 'case',
])

// 中文虚词：分词之后成词但没有任何主题性的那些
const STOP_CN = new Set([
    '我们', '你们', '他们', '这个', '那个', '这些', '那些', '什么', '怎么', '为什么',
    '可以', '就是', '如果', '因为', '所以', '但是', '不是', '一个', '没有', '这样',
    '时候', '需要', '已经', '还是', '自己', '现在', '然后', '其中', '由于', '以及',
    '或者', '而且', '之后', '之前', '一样', '只是', '其实', '比较', '非常', '应该',
    '可能', '知道', '看到', '第一', '第二', '第三', '这种', '那种', '这里', '那里',
    '一次', '一直', '一定', '开始', '结束', '出现', '问题', '东西', '地方',
    '不会', '不能', '不要', '很多', '两个', '三个', '上面', '下面', '里面', '外面',
    '的话', '来说', '起来', '下去', '出来', '过来', '一下', '一点', '有些', '有点',
    '当然', '不过', '于是', '虽然', '无论', '只要', '除了', '另外', '同时',
    '要么', '加上', '还有', '最后', '两次', '一半', '恰好', '结论', '其实',
    '一件事', '一件事', '换句话说', '简单来说', '举个例子',
])

export interface Keyword {
    term: string
    weight: number
}

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })

/* 去掉代码块、行内代码、链接地址和 Markdown 标记，只留自然语言。
   代码块必须去掉：`const`、`return` 这类词会在几十篇里重复出现，
   把所有文章两两连成一张网，星图就失去意义了。 */
function stripMarkup(text: string) {
    return text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`[^`]*`/g, ' ')
        .replace(/!?\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/^\s*#{1,6}\s*/gm, ' ')
        .replace(/[*_>|~]/g, ' ')
}

/* 英文 token：允许 C++、C#、egg.js、@HTTPController 这类写法，
   统一小写后作为主题词。 */
function englishTokens(text: string): string[] {
    const raw = text.match(/[A-Za-z@][A-Za-z0-9_+#.*/-]{1,}/g) ?? []
    return raw
        .map(w => w.toLowerCase().replace(/[.*/-]+$/, ''))
        .filter(w => w.length > 2 && !STOP_EN.has(w))
}

function chineseWords(text: string): string[] {
    const out: string[] = []
    for (const seg of segmenter.segment(text)) {
        if (!seg.isWordLike) continue
        const w = seg.segment
        if (w.length < 2) continue                       // 单字（"的""是"）没有主题性
        if (!/[\u4e00-\u9fa5]/.test(w)) continue         // 英文和数字走另一条路
        if (STOP_CN.has(w)) continue
        out.push(w)
    }
    return out
}

function termFrequency(text: string) {
    const tf = new Map<string, number>()
    const bump = (t: string, w: number) => tf.set(t, (tf.get(t) ?? 0) + w)

    const plain = stripMarkup(text)
    for (const t of englishTokens(plain)) bump(`e:${t}`, 1)
    // 长词信息量更大："对象池"比"对象"更能说明这篇讲什么
    for (const t of chineseWords(plain)) bump(`c:${t}`, t.length >= 3 ? 1.2 : 0.8)

    return tf
}

// 前缀（e: / c:）都是 2 个字符，输出前剥掉
const strip = (term: string) => term.slice(2)

/* 文档频率过滤：只出现在 1 篇里的词（人名、一次性表述）没有连接价值；
   出现在超过一半文章里的词（"代码""函数"）会把所有节点连成一团。
   夹在中间的才是主题词。 */
export function extractKeywords(texts: { id: string; text: string }[], topN = 12) {
    const tfs = texts.map(t => termFrequency(t.text))

    const df = new Map<string, number>()
    for (const tf of tfs) for (const term of tf.keys()) df.set(term, (df.get(term) ?? 0) + 1)

    const total = texts.length
    const maxDf = Math.max(2, Math.ceil(total * 0.5))

    const result = new Map<string, Keyword[]>()
    texts.forEach((doc, i) => {
        const scored: Keyword[] = []
        for (const [rawTerm, freq] of tfs[i]) {
            const d = df.get(rawTerm) ?? 0
            if (d < 2 || d > maxDf) continue
            // 简化 TF-IDF：词频取对数压一压长文的堆叠，再乘 idf
            const idf = Math.log((total + 1) / (d + 1)) + 1
            scored.push({ term: strip(rawTerm), weight: Math.log1p(freq) * idf })
        }
        scored.sort((a, b) => b.weight - a.weight)
        result.set(doc.id, scored.slice(0, topN))
    })

    return result
}

export interface GraphLink {
    source: string
    target: string
    weight: number
    shared: string[]
}

/* 余弦相似度。每篇文章的向量取上面 top-N 的关键词权重，
   交集为空直接跳过，避免算一堆恒为 0 的点积。

   阈值和 topK 一起决定图的疏密：37 个节点想要"看起来像张网"，
   平均每个点得有 3~4 条边，也就是 60~70 条。阈值取 0.15 只有 30 条，
   看着像撒了一地豌豆；放到 0.09 才能看出哪几篇是一伙的。 */
export function buildLinks(keywords: Map<string, Keyword[]>, minWeight = 0.09, topK = 4) {
    const ids = [...keywords.keys()]
    const vectors = new Map<string, Map<string, number>>()
    for (const id of ids) {
        vectors.set(id, new Map((keywords.get(id) ?? []).map(k => [k.term, k.weight])))
    }

    const links: GraphLink[] = []
    for (let i = 0; i < ids.length; i++) {
        const a = ids[i]
        const va = vectors.get(a)!
        const normA = Math.sqrt([...va.values()].reduce((s, v) => s + v * v, 0)) || 1

        const candidates: GraphLink[] = []
        for (let j = i + 1; j < ids.length; j++) {
            const b = ids[j]
            const vb = vectors.get(b)!
            const shared: string[] = []
            let dot = 0
            for (const [term, wa] of va) {
                const wb = vb.get(term)
                if (wb === undefined) continue
                dot += wa * wb
                shared.push(term)
            }
            if (dot === 0) continue

            const normB = Math.sqrt([...vb.values()].reduce((s, v) => s + v * v, 0)) || 1
            const weight = dot / (normA * normB)
            if (weight < minWeight) continue
            // 短词更适合当"为什么连在一起"的说明，长词放后面
            shared.sort((x, y) => x.length - y.length)
            candidates.push({ source: a, target: b, weight, shared: shared.slice(0, 4) })
        }

        candidates.sort((x, y) => y.weight - x.weight)
        links.push(...candidates.slice(0, topK))
    }

    return links
}

// 正文字数：去掉代码块和标记后的中文 + 英文词数，用来决定节点大小
export function countWords(text: string) {
    const plain = stripMarkup(text)
    const cn = (plain.match(/[\u4e00-\u9fa5]/g) ?? []).length
    const en = (plain.match(/[A-Za-z]+/g) ?? []).length
    return cn + en
}
