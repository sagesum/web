import { Context, HTTPBody, HTTPContext, HTTPController, HTTPMethod, HTTPMethodEnum, Inject } from 'egg'
import BlogChatService from '../../module/blog/service/BlogChatService.ts'
import { clientIp } from '../../module/blog/util/clientIp.ts'

@HTTPController()
export default class BlogChatController {
    @Inject()
    chat: BlogChatService

    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/blog-chat' })
    async ask(
        @HTTPBody() body: { question?: unknown; postId?: unknown; previousQuestion?: unknown },
        @HTTPContext() ctx: Context,
    ) {
        ctx.set('Cache-Control', 'no-store')
        const question = typeof body?.question === 'string' ? body.question.trim() : ''
        if (!question || question.length > 300) ctx.throw(400, '请输入 1 到 300 字的问题。')
        const postId = body?.postId
        if (postId !== undefined && (typeof postId !== 'string' || !/^[a-zA-Z0-9_-]{1,36}$/.test(postId))) {
            ctx.throw(400, '文章编号无效。')
        }
        const previous = body?.previousQuestion
        const previousQuestion = typeof previous === 'string' && previous.length <= 300 ? previous.trim() : undefined
        if (!this.chat.allowRequest(clientIp(ctx))) ctx.throw(429, '提问太频繁，请稍后再试。')

        return { data: await this.chat.ask(question, typeof postId === 'string' ? postId : undefined, previousQuestion) }
    }
}
