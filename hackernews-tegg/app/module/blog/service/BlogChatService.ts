import { AccessLevel, SingletonProto } from 'egg'
import type { RowDataPacket } from 'mysql2/promise'
import { database } from '../data/database.ts'
import { frameworkGuide } from '../data/frameworkGuide.ts'
import { ChatEmbeddings } from '../util/chatEmbeddings.ts'
import { isArticleSummary, passagesFor, relevantPassages, type ChatPassage, type FrameworkChapter, type PublishedArticle } from '../util/chatEvidence.ts'
import { generateAnswer } from '../util/chatAnswer.ts'
import { KnowledgeAnswerService } from '../../knowledge/service/KnowledgeAnswerService.ts'
import { frameworkSearchQuestion, isFrameworkOverview, passagesForTechnicalQuestion, refersToFramework } from '../util/chatScope.ts'

interface PublicArticleRow extends PublishedArticle, RowDataPacket {}

const minute = 60_000
const frameworkIntroduction: FrameworkChapter = {
    sourcePath: '/framework',
    title: 'CatAndFishFramework',
    heading: '框架分层',
    content: 'CatAndFishFramework 是面向 Unity 的游戏框架。Unity 启动器读取配置并启动 Architecture。Model 负责保存共享状态，Service 负责执行业务规则，Unity 表现层把玩家操作交给 Service，并根据 Model 的状态变化或事件更新界面。功能模块包括资源加载、对象池、界面、存档、场景切换和网络。',
}
const frameworkDocuments = [frameworkIntroduction, ...frameworkGuide]
const frameworkIntroductionPassages = passagesFor(frameworkIntroduction)

function refersToPreviousQuestion(question: string) {
    const followUp = question.replace(/^那(?:么)?[，,\s]*/, '')
    return /^(?:(?:它|这个)(?:是|会|要|能|应该|怎么|如何|为什么)|这一点|刚才(?:说的|提到的)|继续|(?:能|可以)?举个例子)/.test(followUp)
        || /^(?:怎么|如何|该怎么|要怎么|为什么(?:会)?)(?:做|改|用|解决|优化|排查|验证|实现|判断|处理|这样|发生|出错)[？?。！!\s]*$/.test(followUp)
}

function overviewPassages(passages: ChatPassage[]) {
    const substantial = passages.filter(passage => passage.text.length >= 28)
    if (substantial.length <= 8) return substantial
    return Array.from({ length: 8 }, (_, index) => substantial[Math.round(index * (substantial.length - 1) / 7)])
}

function includeNearbyPassages(candidates: ChatPassage[], passages: ChatPassage[]) {
    const first = candidates[0]
    const start = passages.indexOf(first) + 1
    const nearby = passages.slice(start, start + 4).filter(passage => passage.sourcePath === first.sourcePath)
    return [...new Set([first, ...nearby, ...candidates])].slice(0, 8)
}

@SingletonProto({ accessLevel: AccessLevel.PUBLIC })
export default class BlogChatService {
    private windowEnds = 0
    private requests = 0
    private requestsByIp = new Map<string, number>()
    private readonly embeddings = new ChatEmbeddings()
    private readonly knowledge = new KnowledgeAnswerService()

    allowRequest(ip: string) {
        const now = Date.now()
        if (now >= this.windowEnds) {
            this.windowEnds = now + minute
            this.requests = 0
            this.requestsByIp.clear()
        }
        const count = this.requestsByIp.get(ip) ?? 0
        if (count >= 12 || this.requests >= 60) return false
        this.requestsByIp.set(ip, count + 1)
        this.requests++
        return true
    }

    async ask(question: string, postId?: string, previousQuestion?: string) {
        const context = previousQuestion && refersToPreviousQuestion(question) ? previousQuestion : undefined
        const frameworkOnly = !postId && (refersToFramework(question) || Boolean(context && refersToFramework(context)))
        const frameworkOverview = frameworkOnly && isFrameworkOverview(question)
        const indexed = process.env.BLOG_CHAT_KNOWLEDGE === '1'
        if (indexed && !frameworkOverview && !(postId && isArticleSummary(question))) {
            try {
                const result = await this.knowledge.ask(question, postId, 0.55, context, frameworkOnly)
                if (result.mode !== 'no-match') return result
            } catch {
                console.warn('知识库检索不可用，回退到原文关键词检索')
            }
        }
        // 每次从已发布内容取证，文章下架后的下一次提问就不会再命中。
        const [articles] = frameworkOnly ? [[]] : postId
            ? await database.execute<PublicArticleRow[]>(
                'SELECT id, title, content FROM posts WHERE is_published = 1 AND id = ?', [postId],
            )
            : await database.query<PublicArticleRow[]>(
                'SELECT id, title, content FROM posts WHERE is_published = 1 ORDER BY create_time DESC, id DESC',
            )
        const documents = postId ? articles : [...articles, ...frameworkDocuments]
        const passages = documents.flatMap(passagesFor)
        const query = frameworkOnly ? frameworkSearchQuestion(question) : question
        const queryContext = frameworkOnly && context ? frameworkSearchQuestion(context) : context
        const searchable = frameworkOnly ? passages : passagesForTechnicalQuestion(passages, query, queryContext)
        if (!searchable.length) return { mode: 'no-match', passages: [] }
        const summary = Boolean(postId) && isArticleSummary(question)
        const semantic = indexed || summary || frameworkOverview ? undefined : await this.embeddings.search(
            searchable, queryContext ? queryContext + '\n' + query : query, Boolean(postId) || frameworkOnly || searchable !== passages,
        )
        const candidates = frameworkOverview
            ? [...frameworkIntroductionPassages, ...passages.filter(passage => passage.sourcePath.startsWith('/framework/modules#') && passage.text.length >= 24)]
            : summary
            ? overviewPassages(passages)
            : Array.isArray(semantic) && semantic.length ? semantic : relevantPassages(documents, searchable, query, queryContext)
        if (!candidates.length) return { mode: semantic === 'indexing' ? 'indexing' : 'no-match', passages: [] }

        const references = summary || frameworkOverview ? candidates : includeNearbyPassages(candidates, passages)
        const generated = await generateAnswer(question, references, context)
        if (generated) return { mode: 'answer', ...generated }
        if (generated === null) return { mode: 'no-match', passages: [] }

        const first = candidates[0]
        const other = candidates.find(passage => passage.sourcePath !== first.sourcePath || passage.heading !== first.heading)
        return { mode: candidates === semantic ? 'semantic' : 'retrieval', passages: other ? [first, other] : [first] }
    }
}
