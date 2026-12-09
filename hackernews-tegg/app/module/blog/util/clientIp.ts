import type { Context } from "egg";

/* Nginx 反代之后 ctx.ip 全是 127.0.0.1，要从 X-Forwarded-For 里取第一个。
   这个头可以被客户端伪造，所以它只用于限流和点赞去重，不参与任何权限判断。 */
export function clientIp(ctx: Context) {
    const forwarded = ctx.headers['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const first = raw?.split(',')[0]?.trim();
    return (first || ctx.ip || '').slice(0, 45);
}
