import { AccessLevel, SingletonProto } from "egg";
import { randomBytes } from "node:crypto";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { Comment, CommentRow } from "../data/comment.ts";
import { database } from "../data/database.ts";

/* 单篇文章最多返回多少条留言。
   个人博客的评论区不会真有一千条，加个上限是防止有人灌进来之后把接口拖慢。 */
const MAX_LIST = 200;
const MAX_RECENT = 50;

const visibleToAdmin = `FROM comments c INNER JOIN posts p ON p.id COLLATE utf8mb4_general_ci = c.post_id
                        WHERE p.is_published = 1 AND c.status IN (0, 1)`;

interface AdminCommentRow extends CommentRow {
    post_title: string;
    status: number;
}

/* 同一 IP 两条留言之间的最小间隔（秒） */
const MIN_INTERVAL_SEC = 60;

@SingletonProto({
    accessLevel: AccessLevel.PUBLIC,
})
export default class CommentService {
    async latestId() {
        const [rows] = await database.query<(RowDataPacket & { id: number })[]>(
            `SELECT c.id ${visibleToAdmin} ORDER BY c.id DESC LIMIT 1`,
        );
        return rows[0]?.id ?? 0;
    }

    async listRecent() {
        const [rows] = await database.execute<AdminCommentRow[]>(
            `SELECT c.id, c.post_id, c.nickname, c.content, c.create_time, c.status, p.title AS post_title
             ${visibleToAdmin} ORDER BY c.id DESC LIMIT ?`,
            [MAX_RECENT],
        );
        return rows.map(row => ({ ...this.toComment(row), postTitle: row.post_title, pending: row.status === 0 }));
    }

    async listByPost(postId: string) {
        const [rows] = await database.execute<CommentRow[]>(
            `SELECT id, post_id, nickname, content, create_time
             FROM comments
             WHERE post_id = ? AND status = 1
             ORDER BY id ASC
             LIMIT ?`,
            [postId, MAX_LIST],
        );
        return rows.map(r => this.toComment(r));
    }

    /* 返回 deleteToken，前端存进 localStorage，之后删留言要带上它 */
    async create(postId: string, nickname: string, content: string, ip: string) {
        const deleteToken = randomBytes(16).toString("hex");

        /* 审核开关：COMMENT_REVIEW=1 时先存待审（status=0），前台看不到 */
        const status = process.env.COMMENT_REVIEW === '1' ? 0 : 1;

        const [result] = await database.execute<ResultSetHeader>(
            `INSERT INTO comments (post_id, nickname, content, delete_token, ip, status)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [postId, nickname, content, deleteToken, ip, status],
        );

        return {
            id: result.insertId,
            postId,
            nickname,
            content,
            createTime: new Date().toISOString(),
            deleteToken,
        };
    }

    /* 软删除：把 status 改成 2，数据还在，但列表和删除接口都不再命中。
       token 对不上就当作删不掉，不告诉调用方「这条存在但不是你的」。 */
    async remove(id: number, deleteToken: string) {
        const [result] = await database.execute<ResultSetHeader>(
            `UPDATE comments SET status = 2
             WHERE id = ? AND delete_token = ? AND status = 1`,
            [id, deleteToken],
        );
        return result.affectedRows > 0;
    }

    /* 秒数直接拼进 SQL：INTERVAL 后面用占位符在部分 MySQL 版本会报
       Incorrect arguments to mysqld_stmt_execute，而这里拼进去的是
       一个写死的常量，不存在注入问题。 */
    async tooFrequent(ip: string) {
        const [rows] = await database.execute<RowDataPacket[]>(
            `SELECT id FROM comments
             WHERE ip = ? AND create_time > DATE_SUB(NOW(), INTERVAL ${MIN_INTERVAL_SEC} SECOND)
             LIMIT 1`,
            [ip],
        );
        return rows.length > 0;
    }

    toComment(row: CommentRow): Comment {
        return {
            id: row.id,
            postId: row.post_id,
            nickname: row.nickname,
            content: row.content,
            createTime: row.create_time.toISOString(),
        };
    }
}
