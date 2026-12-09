import { Context, HTTPBody, HTTPContext, HTTPController, HTTPMethod, HTTPMethodEnum, HTTPParam, Inject } from "egg";
import CommentService from "../../module/blog/service/CommentService.ts";
import PostService from "../../module/blog/service/PostService.ts";
import { clientIp } from "../../module/blog/util/clientIp.ts";

interface CreateCommentReq {
    nickname: string
    content: string
    /* 蜜罐字段：表单里被 CSS 藏起来，正常人看不见也不会填，
       机器人会照着 HTML 里的 name 无脑填满。有值就说明是脚本。 */
    website?: string
}

const MAX_NICKNAME = 20
const MAX_CONTENT = 500
const MAX_LINKS = 2

@HTTPController()
export default class CommentController {

    @Inject()
    commentService: CommentService
    @Inject()
    postService: PostService

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/posts/:id/comments' })
    async list(@HTTPParam() id: string) {
        const items = await this.commentService.listByPost(id)
        return { data: items }
    }

    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/posts/:id/comments' })
    async create(
        @HTTPParam() id: string,
        @HTTPBody() body: CreateCommentReq,
        @HTTPContext() ctx: Context,
    ) {
        /* 蜜罐命中：直接返回一个假的成功响应，不写库。
           不返回 400 是为了让脚本以为发成功了，不会换一种方式重试。 */
        if (body?.website) {
            return { data: { id: 0, postId: id, nickname: '', content: '', createTime: new Date().toISOString(), deleteToken: '' } }
        }

        const nickname = typeof body?.nickname === 'string' ? body.nickname.trim() : ''
        const content = typeof body?.content === 'string' ? body.content.trim() : ''

        if (!nickname) ctx.throw(400, '昵称不能为空')
        if (nickname.length > MAX_NICKNAME) ctx.throw(400, `昵称不能超过 ${MAX_NICKNAME} 个字`)
        if (!content) ctx.throw(400, '留言内容不能为空')
        if (content.length > MAX_CONTENT) ctx.throw(400, `留言不能超过 ${MAX_CONTENT} 个字`)
        if (this.countLinks(content) > MAX_LINKS) ctx.throw(400, '留言里的链接太多了')

        /* 文章不存在就别让留言挂上去，否则会攒一堆孤儿数据 */
        const post = await this.postService.getPostById(id)
        if (!post) ctx.throw(404, '文章不存在')

        const ip = clientIp(ctx)
        if (await this.commentService.tooFrequent(ip)) {
            ctx.throw(429, '留言太频繁了，休息一分钟再试')
        }

        const comment = await this.commentService.create(id, nickname, content, ip)
        return { data: comment }
    }

    /* 删除凭 deleteToken，不凭登录状态：
       游客发完留言时后端把这个 token 回传一次，前端存 localStorage。
       只有拿着 token 的人能删，别人就算猜到了留言 id 也删不掉。 */
    @HTTPMethod({ method: HTTPMethodEnum.DELETE, path: '/api/comments/:id' })
    async remove(
        @HTTPParam() id: string,
        @HTTPBody() body: { deleteToken?: string },
        @HTTPContext() ctx: Context,
    ) {
        const commentId = Number(id)
        if (!Number.isInteger(commentId) || commentId <= 0) ctx.throw(400, '留言 id 不合法')

        const deleteToken = typeof body?.deleteToken === 'string' ? body.deleteToken : ''
        if (!deleteToken) ctx.throw(400, '缺少删除凭证')

        const ok = await this.commentService.remove(commentId, deleteToken)
        if (!ok) ctx.throw(404, '留言不存在或已删除')

        return { data: { id: commentId } }
    }

    private countLinks(text: string) {
        const matched = text.match(/https?:\/\//gi)
        return matched ? matched.length : 0
    }
}
