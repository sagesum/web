import { AccessLevel, SingletonProto } from "egg";
import { Post, PostRow } from "../data/blog.ts";
import { database } from "../data/database.ts";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { buildLinks, countWords, extractKeywords } from "../util/keywords.ts";

interface GraphRow extends RowDataPacket {
    id: string;
    title: string;
    content: string;
    create_time: Date;
    view_count: number;
}

interface PostTagRow extends RowDataPacket {
    name: string;
    label: string;
}

@SingletonProto({
    accessLevel: AccessLevel.PUBLIC,
})
export default class PostService {
    /* 星图数据全量算一次要几十毫秒，而访问频率远高于文章更新频率，
       所以缓存 60 秒。不做失效通知，改文章最多一分钟后自动生效。 */
    private graphCache?: { at: number; payload: unknown }
    async getPostSummary(page: number, pageSize: number, tag?: string) {
        const offset = (page - 1) * pageSize;
        const tagFilter = tag ? `AND EXISTS (
            SELECT 1 FROM post_tags pt
            WHERE pt.post_id = p.id COLLATE utf8mb4_unicode_ci AND pt.tag_name = ?
        )` : '';
        const pagination = [pageSize + 1, offset];
        const [rows] = await database.execute<PostRow[]>(
            `SELECT p.id, p.title, p.cover_url, p.create_time, p.is_published, p.view_count, p.like_count
            FROM posts p WHERE p.is_published = 1 ${tagFilter}
            ORDER BY p.create_time DESC, p.id DESC LIMIT ? OFFSET ?`,
            tag ? [tag, ...pagination] : pagination,
        );
        return {
            items: rows.slice(0, pageSize).map(r => this.toSummary(r)),
            hasMore: rows.length > pageSize,
        };
    }

    async getPostTags() {
        const [rows] = await database.execute<PostTagRow[]>(
            `SELECT t.name, t.label FROM tags t
            WHERE EXISTS (
                SELECT 1 FROM post_tags pt
                JOIN posts p ON pt.post_id = p.id COLLATE utf8mb4_unicode_ci
                WHERE pt.tag_name = t.name AND p.is_published = 1
            )
            ORDER BY t.sort_no, t.name`,
        );
        return rows;
    }
    async getPostById(id: string) {
        const [rows] = await database.execute<PostRow[]>(
            'select id,title,content,cover_url,create_time,is_published,view_count,like_count from posts where id=? and is_published=?',
            [id, 1],
        );
        const row = rows[0];
        return row ? this.toPost(row) : undefined;
    }

    async recordRead(id: string, readerId: string) {
        const connection = await database.getConnection();
        try {
            await connection.beginTransaction();
            const [rows] = await connection.execute<PostRow[]>(
                'SELECT id, view_count FROM posts WHERE id = ? AND is_published = 1 FOR UPDATE',
                [id],
            );
            const post = rows[0];
            if (!post) {
                await connection.rollback();
                return undefined;
            }

            const [result] = await connection.execute<ResultSetHeader>(
                'INSERT IGNORE INTO post_reads (post_id, reader_id) VALUES (?, UNHEX(?))',
                [post.id, readerId],
            );
            const counted = result.affectedRows === 1;
            if (counted) {
                await connection.execute('UPDATE posts SET view_count = view_count + 1 WHERE id = ?', [post.id]);
            }
            await connection.commit();
            return { counted, viewCount: post.view_count + Number(counted) };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    /* 先锁定文章，再在同一事务中记录点赞并更新计数。 */
    async like(id: string, ip: string) {
        const connection = await database.getConnection();
        try {
            await connection.beginTransaction();
            const [rows] = await connection.execute<RowDataPacket[]>(
                'SELECT like_count FROM posts WHERE id = ? AND is_published = 1 FOR UPDATE',
                [id],
            );
            const post = rows[0];
            if (!post) {
                await connection.rollback();
                return undefined;
            }
            const [result] = await connection.execute<ResultSetHeader>(
                'INSERT IGNORE INTO post_likes (post_id, ip) VALUES (?, ?)',
                [id, ip],
            );
            const liked = result.affectedRows === 1;
            let likeCount = Number(post.like_count);
            if (liked) {
                likeCount += 1;
                await connection.execute('UPDATE posts SET like_count = ? WHERE id = ?', [likeCount, id]);
            }
            await connection.commit();
            return { liked, likeCount };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
    
    /* 编辑器可读取草稿正文。 */
    async getPostForEdit(id: string) {
        const [rows] = await database.execute<PostRow[]>(
            'select id,title,content,cover_url,create_time,is_published,view_count,like_count from posts where id=?',
            [id],
        );
        const row = rows[0];
        return row ? this.toPost(row) : undefined;
    }

    /* 只改标题和正文。create_time 不动：改错别字不该让文章跳到时间轴最前面。 */
    async updatePost(id: string, title: string, content: string) {
        const [result] = await database.execute<ResultSetHeader>(
            'UPDATE posts SET title = ?, content = ? WHERE id = ?',
            [title, content, id],
        );
        if (result.affectedRows === 0) return undefined;

        /* 正文变了，关键词和连线跟着变，星图缓存必须作废。
           不然改完文章，星图要等一分钟才反映新内容。 */
        this.graphCache = undefined;

        /* 这里不能用 getPostById：它带 is_published = 1，
           编辑草稿会返回 undefined，前端会以为更新失败。 */
        return this.getPostForEdit(id);
    }

    async createPost(title: string, content: string) {
        const [rows] = await database.execute<RowDataPacket[]>(
            'SELECT MAX(CAST(SUBSTRING(id, 2) AS UNSIGNED)) AS maxId FROM posts',
        );
        const nextId = `p${Number(rows[0]?.maxId ?? 0) + 1}`;
        await database.execute(
            `INSERT INTO posts (id, title, content, cover_url, create_time, is_published)
        VALUES (?, ?, ?, ?, NOW(), 1)`,
            [nextId, title, content, null],
        );
        this.graphCache = undefined;
        return this.getPostById(nextId);
    }
    
    async deletePost(id: string) {
        const connection = await database.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute<ResultSetHeader>('DELETE FROM posts WHERE id = ?', [id]);
            const deleted = result.affectedRows > 0;
            if (deleted) {
                await connection.execute('DELETE FROM post_reads WHERE post_id = ?', [id]);
                await connection.execute('DELETE FROM post_tags WHERE post_id = ?', [id]);
            }
            await connection.commit();
            if (deleted) this.graphCache = undefined;
            return deleted;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    /* 首页星图用的数据：节点（文章）+ 边（关键词相似度）。
       这里读全量正文，但只向外吐关键词与正文长度，正文本身不出服务端。 */
    async getGraph() {
        const now = Date.now();
        if (this.graphCache && now - this.graphCache.at < 60_000) {
            return this.graphCache.payload;
        }

        const [rows] = await database.execute<GraphRow[]>(
            `SELECT id, title, content, create_time, view_count
             FROM posts WHERE is_published = 1
             ORDER BY create_time DESC, id DESC`,
        );

        const keywords = extractKeywords(rows.map(r => ({ id: r.id, text: `${r.title}\n${r.content}` })));
        const links = buildLinks(keywords);

        const payload = {
            nodes: rows.map(r => ({
                id: r.id,
                title: r.title,
                createTime: r.create_time.toISOString(),
                viewCount: Number(r.view_count ?? 0),
                wordCount: countWords(r.content),
                keywords: (keywords.get(r.id) ?? []).slice(0, 5).map(k => k.term),
            })),
            links,
        };

        this.graphCache = { at: now, payload };
        return payload;
    }

    toSummary(postRow: PostRow) {
        return {
            id: postRow.id,
            title: postRow.title,
            coverUrl: postRow.cover_url ?? undefined,        
            createTime: postRow.create_time.toISOString(),
            isPublished: postRow.is_published === 1,
            viewCount: Number(postRow.view_count ?? 0),
            likeCount: Number(postRow.like_count ?? 0),
        }
    }
    toPost(r: PostRow): Post {
        return { ...this.toSummary(r), content: r.content };
    }
}
