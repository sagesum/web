// 把 content/posts/*.md 里带 front matter 的文章同步到数据库
// 用法：node content/import.mjs            同步全部（新增 + 更新）
//       node content/import.mjs --dry-run  只打印不写库
//       node content/import.mjs a.md       只处理一个文件
//       node content/import.mjs --keep-short 内容比库里短时也覆盖（默认不覆盖，防手滑丢正文）
//
// front matter 格式：
// ---
// title: 标题
// date: 2026-11-15
// tags: unity, perf
// ---
import { readFile, readdir } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from '../hackernews-tegg/node_modules/mysql2/promise.js'

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(here, '..')
const envPath = join(projectRoot, 'hackernews-tegg', '.env')
const postsDir = join(here, 'posts')

async function readEnv() {
    const text = await readFile(envPath, 'utf8')
    const env = {}
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^([A-Z_]+)=(.*)$/)
        if (m) env[m[1]] = m[2].trim()
    }
    return {
        host: env.DB_HOST || '127.0.0.1',
        port: Number(env.DB_PORT || 3306),
        user: env.DB_USER || 'root',
        password: env.DB_PASSWORD || '',
        database: env.DB_NAME || 'myblog',
        charset: 'utf8mb4',
    }
}

// tags 支持 `tags: a, b` 和 `tags: [a, b]` 两种写法
function parseTags(raw) {
    if (!raw) return []
    return raw
        .replace(/^\[|\]$/g, '')
        .split(/[,，]/)
        .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean)
}

function parse(fileName, raw) {
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
    if (!m) throw new Error(`${fileName}: 缺少 front matter（文件开头需要 --- title/date/tags ---）`)
    const meta = {}
    for (const line of m[1].split(/\r?\n/)) {
        const kv = line.match(/^(\w+):\s*(.*)$/)
        if (kv) meta[kv[1]] = kv[2].trim()
    }
    if (!meta.title) throw new Error(`${fileName}: front matter 缺少 title`)
    return {
        title: meta.title,
        date: meta.date || null,
        isPublished: meta.published !== 'false',
        tags: parseTags(meta.tags),
        content: m[2].trim(),
    }
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const keepShort = args.includes('--keep-short')
const only = args.find(a => a.endsWith('.md'))

const files = only
    ? [resolve(only)]
    : (await readdir(postsDir)).filter(f => f.endsWith('.md')).map(f => join(postsDir, f))

const conn = await mysql.createConnection(await readEnv())

const [tagRows] = await conn.query('SELECT name FROM tags')
const whitelist = new Set(tagRows.map(r => r.name))

let inserted = 0
let updated = 0
let skipped = 0
let shortSkipped = 0

for (const file of files.sort()) {
    const name = file.split(/[\\/]/).pop()
    const post = parse(name, await readFile(file, 'utf8'))

    const unknown = post.tags.filter(t => !whitelist.has(t))
    if (unknown.length) {
        console.warn(`  ! ${name}: 标签不在白名单里，已忽略 ${unknown.join(', ')}`)
        post.tags = post.tags.filter(t => whitelist.has(t))
    }

    const [dup] = await conn.execute('SELECT id, char_length(content) AS len FROM posts WHERE title = ?', [post.title])

    let id
    if (dup.length) {
        id = dup[0].id
        const oldLen = Number(dup[0].len)
        const newLen = post.content.length
        if (!keepShort && newLen < oldLen) {
            console.log(`跳过（库里正文更长 ${oldLen} > ${newLen}）：${post.title}`)
            shortSkipped++
            continue
        }
        if (dryRun) {
            console.log(`[dry-run] 更新 ${id}  ${oldLen} → ${newLen} 字  [${post.tags.join(' ')}]  ${post.title}`)
            continue
        }
        await conn.execute(
            'UPDATE posts SET content = ?, is_published = ? WHERE id = ?',
            [post.content, post.isPublished, id],
        )
        if (post.date) {
            await conn.execute('UPDATE posts SET create_time = ? WHERE id = ?', [post.date.replace('T', ' '), id])
        }
        updated++
        console.log(`已更新 ${id}：${oldLen} → ${newLen} 字  ${post.title}`)
    } else {
        const [rows] = await conn.query('SELECT id FROM posts')
        const maxNo = rows.reduce((max, r) => {
            const n = Number(String(r.id).replace(/^p/, ''))
            return Number.isFinite(n) && n > max ? n : max
        }, 0)
        id = `p${maxNo + 1}`

        if (dryRun) {
            console.log(`[dry-run] 新增 ${id}  ${post.content.length} 字  [${post.tags.join(' ')}]  ${post.title}`)
            continue
        }
        await conn.execute(
            'INSERT INTO posts (id, title, content, create_time, is_published) VALUES (?, ?, ?, COALESCE(?, NOW()), ?)',
            [id, post.title, post.content, post.date ? post.date.replace('T', ' ') : null, post.isPublished],
        )
        inserted++
        console.log(`已新增 ${id}：${post.content.length} 字  ${post.title}`)
    }

    // 标签整组替换：先清后写，保证 md 是唯一数据源
    if (!dryRun) {
        await conn.execute('DELETE FROM post_tags WHERE post_id = ?', [id])
        for (const t of post.tags) {
            await conn.execute('INSERT INTO post_tags (post_id, tag_name) VALUES (?, ?)', [id, t])
        }
    }
}

console.log(
    `\n完成：新增 ${inserted}，更新 ${updated}，跳过 ${skipped + shortSkipped}` +
    `${shortSkipped ? `（其中 ${shortSkipped} 篇因正文更短被保护）` : ''}` +
    `${dryRun ? '（dry-run 未写库）' : ''}`,
)
await conn.end()
