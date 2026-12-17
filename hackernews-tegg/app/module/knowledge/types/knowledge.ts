export interface KnowledgeDocument {
    id: string;
    title: string;
    content: string;
    type: 'blog' | 'framework';
    format: 'markdown' | 'html';
    source: string;
}
export interface Section {
    id: string;
    documentId: string;
    headingPath: string[];
    content: string;
    index: number;
}
export interface Sentence {
    text: string;
    index: number;
    isCode: boolean;
    embedding?: number[];
}
export interface Chunk {
    id: string;
    documentId: string;
    parentId: string | null;

    title: string;
    headingPath: string[];
    content: string;

    index: number;
    source: string;

    contentHash: string;
    embedding?: number[];
}

export interface ChunkOptions {
    minSize: number;
    targetSize: number;
    maxSize: number;

    overlap: number;

    semanticEnabled: boolean;
    similarityThreshold: number;
}
export const defaultChunkOptions: ChunkOptions = {
    minSize: 100,
    targetSize: 400,
    maxSize: 800,

    overlap: 50,

    semanticEnabled: true,
    similarityThreshold: 0.6
};