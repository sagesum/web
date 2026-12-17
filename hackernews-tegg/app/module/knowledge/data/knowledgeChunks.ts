import type { RowDataPacket } from 'mysql2/promise';
import { database } from '../../blog/data/database.ts';
import { decodeVector, encodeVector } from '../util/vectorBuffer.ts';

export interface ChunkInput {
    content: string;
    embedding: number[];
}

interface ChunkRow extends RowDataPacket {
    document_id: string;
    title: string;
    content: string;
    chunk_index: number;
    embedding: Buffer;
}

// 以文章为单位更新，全部写入成功后才让新版本生效。
export async function replaceDocumentChunks(documentId: string, title: string, chunks: ChunkInput[]) {
    if (!documentId.trim() || !title.trim() || !chunks.length) {
        throw new Error('文档 ID、标题和文本块不能为空');
    }
    const rows = chunks.map(({ content, embedding }, index) => {
        if (!content.trim()) throw new Error('文本块不能为空');
        return [documentId, title, content, encodeVector(embedding), index];
    });

    const connection = await database.getConnection();
    try {
        await connection.beginTransaction();
        await connection.execute('DELETE FROM knowledge_chunks WHERE document_id = ?', [documentId]);
        for (const row of rows) {
            await connection.execute(
                'INSERT INTO knowledge_chunks (document_id, title, content, embedding, chunk_index) VALUES (?, ?, ?, ?, ?)',
                row
            );
        }
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

export async function readDocumentChunks(documentId: string | undefined, publishedOnly = false) {
    if (!documentId && !publishedOnly) throw new Error('请提供文档编号');
    const published = publishedOnly
        ? " LEFT JOIN posts p ON CAST(p.id AS BINARY) = CAST(c.document_id AS BINARY) AND p.is_published = 1 WHERE (p.id IS NOT NULL OR c.document_id LIKE 'framework:%')"
        : '';
    const [rows] = await database.execute<ChunkRow[]>(
        'SELECT c.document_id, c.title, c.content, c.embedding, c.chunk_index FROM knowledge_chunks c' +
        published + (documentId ? (publishedOnly ? ' AND ' : ' WHERE ') + 'c.document_id = ?' : '') + ' ORDER BY c.document_id, c.chunk_index',
        documentId ? [documentId] : []
    );
    return rows.map(row => ({
        documentId: row.document_id,
        title: row.title,
        index: row.chunk_index,
        content: row.content,
        embedding: decodeVector(row.embedding),
    }));
}
