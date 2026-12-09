
import { Context, HTTPBody, HTTPContext, HTTPController, HTTPMethod, HTTPMethodEnum, Inject } from "egg";
import AuthService from "../../module/blog/service/AuthService.ts";
import CommentService from "../../module/blog/service/CommentService.ts";

interface LoginReq {
    username: string;
    password: string;
}


@HTTPController()
export class AdminController {
    @Inject()
    authService: AuthService

    @Inject()
    commentService: CommentService

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/admin/comments/status' })
    async commentStatus(@HTTPContext() ctx: Context) {
        this.ensureAdmin(ctx);
        return { data: { latestId: await this.commentService.latestId() } };
    }

    @HTTPMethod({ method: HTTPMethodEnum.GET, path: '/api/admin/comments' })
    async recentComments(@HTTPContext() ctx: Context) {
        this.ensureAdmin(ctx);
        return { data: await this.commentService.listRecent() };
    }

    @HTTPMethod({ method: HTTPMethodEnum.POST, path: '/api/admin/login' })
    async login(@HTTPBody() body: LoginReq, @HTTPContext() ctx: Context) {
        const adminUser = process.env.ADMIN_USER ?? 'admin';        
        const adminPassword = process.env.ADMIN_PASSWORD ?? '';     

        
        if (body.username !== adminUser || !this.authService.safeEqual(body.password, adminPassword)) {
            ctx.throw(401, '用户名或密码错误');                      
        }

        const { token, expiresAt } = this.authService.issue(adminUser); 
        return { data: { token, expiresAt, user: { name: adminUser } } };
    }

    private ensureAdmin(ctx: Context) {
        ctx.set('Cache-Control', 'no-store');
        const token = ctx.headers.authorization?.replace(/^Bearer\s+/, '');
        if (!this.authService.verify(token)) ctx.throw(401, '请先登录');
    }
}
