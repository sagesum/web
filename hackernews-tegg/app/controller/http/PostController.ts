import { Context, HTTPBody, HTTPContext, HTTPController, HTTPMethod, HTTPMethodEnum, HTTPParam, HTTPQuery, Inject } from "egg";
import PostService from "../../module/blog/service/PostService.ts";
import AuthService from "../../module/blog/service/AuthService.ts";
import { clientIp } from "../../module/blog/util/clientIp.ts";
interface CreatePostReq {
    title: string
    content: string
    coverUrl?: string
}
@HTTPController()
export default class PostController {

    @Inject()
    postService: PostService
    @Inject()
    authService: AuthService

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/posts' })
    async getPostSummary(
        @HTTPQuery() page?: string,
        @HTTPQuery() pageSize?: string,
        @HTTPQuery() tag?: string,
    ) {
        const pageNumber = Math.max(1, Math.floor(Number(page) || 1));
        const pageSizeNumber = Math.min(50, Math.max(1, Math.floor(Number(pageSize) || 10)));     
        const result = await this.postService.getPostSummary(pageNumber, pageSizeNumber, tag)
        return { data: result.items, hasMore: result.hasMore }   

    }

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/tags' })
    async getPostTags() {
        return { data: await this.postService.getPostTags() }
    }

    /* 放在 /api/posts/:id 之外单独一条路径，避免 "graph" 被当成文章 id。
       只读，不自增浏览数。 */
    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/graph' })
    async getGraph() {
        return { data: await this.postService.getGraph() }
    }

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/posts/:id' })
    async getPostByid(@HTTPParam() id: string, @HTTPContext() ctx: Context) {
        const result = await this.postService.getPostById(id)
        if (!result) ctx.throw(404, '文章不存在')
        return { data: result }
    }

    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/posts/:id/read' })
    async recordRead(
        @HTTPParam() id: string,
        @HTTPBody() body: { readerId?: string },
        @HTTPContext() ctx: Context,
    ) {
        const readerId = body?.readerId
        if (typeof readerId !== 'string' || !/^[a-f0-9]{32}$/.test(readerId)) return ctx.throw(400, '阅读标识无效')
        const result = await this.postService.recordRead(id, readerId)
        if (!result) ctx.throw(404, '文章不存在')
        return { data: result }
    }

    /* 点赞不需要登录，按 IP 去重：同一 IP 对同一篇文章只会成功加一次，
       重复点返回 liked=false 和当前总数，前端据此提示「已经赞过了」。 */
    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/posts/:id/like' })
    async like(@HTTPParam() id: string, @HTTPContext() ctx: Context) {
        const result = await this.postService.like(id, clientIp(ctx))
        if (!result) ctx.throw(404, '文章不存在')
        return { data: result }
    }
    /* 仅管理员可以通过此接口读取草稿正文。 */
    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/posts/:id/raw' })
    async getPostRaw(@HTTPParam() id: string, @HTTPContext() ctx: Context) {
        this.ensureAdmin(ctx)
        const result = await this.postService.getPostForEdit(id)
        if (!result) ctx.throw(404, '文章不存在')
        return { data: result }
    }

    @HTTPMethod({ method: HTTPMethodEnum.PUT, path: '/api/posts/:id' })
    async updatePost(
        @HTTPParam() id: string,
        @HTTPBody() body: CreatePostReq,
        @HTTPContext() ctx: Context,
    ) {
        this.ensureAdmin(ctx);

        const title = body?.title?.trim()
        const content = body?.content?.trim()
        if (!title || !content) ctx.throw(400, '标题和正文都不能为空')

        const post = await this.postService.updatePost(id, title, content)
        if (!post) ctx.throw(404, '文章不存在')
        return { data: post }
    }

    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/posts' })
    async createPost(@HTTPBody() body: CreatePostReq, @HTTPContext() ctx: Context) {
        this.ensureAdmin(ctx);
        
        const title = body?.title?.trim()
        const content = body?.content?.trim()
        if (!title || !content) ctx.throw(400, '标题和正文都不能为空')

        
        const post = await this.postService.createPost(title, content)
        return { data: post }
    }
    @HTTPMethod({ method: HTTPMethodEnum.DELETE, path: '/api/posts/:id' })
    async deletePost(@HTTPParam() id: string, @HTTPContext() ctx: Context) {
        this.ensureAdmin(ctx);
        const result = await this.postService.deletePost(id)
        if (!result) ctx.throw(404, '文章不存在')
        return { data: { id } }        

    }

    private ensureAdmin(ctx: Context) {
        const token = ctx.headers.authorization?.replace(/^Bearer\s+/, '')
        if (!this.authService.verify(token)) ctx.throw(401, '请先登录')
    }
}
