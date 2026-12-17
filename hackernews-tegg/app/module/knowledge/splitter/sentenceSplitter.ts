import type {
    Section,
    Sentence
} from '../types/knowledge.ts';

export function splitSentences(section: Section): Sentence[] {
    const sentences: Sentence[] = [];

    const lines = section.content.split(/\r?\n/);

    const codeBuffer: string[] = [];

    let codeFence: string | null = null;

    // 保存句子
    function addSentence(text: string, isCode: boolean): void {
        if (text.trim().length === 0) {
            return;
        }

        sentences.push({
            text: isCode ? text : text.trim(),
            index: sentences.length,
            isCode: isCode
        });
    }

    for (const line of lines) {
        // 检测代码块标记
        const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);

        // 当前处于代码块内部
        if (codeFence !== null) {
            codeBuffer.push(line);

            // 判断代码块是否结束
            if (
                fenceMatch &&
                fenceMatch[1][0] === codeFence[0] &&
                fenceMatch[1].length >= codeFence.length &&
                fenceMatch[2].trim() === ''
            ) {
                // 将完整代码块作为一个独立单元保存
                addSentence(codeBuffer.join('\n'), true);

                codeBuffer.length = 0;
                codeFence = null;
            }

            continue;
        }

        // 判断代码块是否开始
        if (fenceMatch) {
            codeFence = fenceMatch[1];
            codeBuffer.push(line);
            continue;
        }

        // 普通正文按照标点切分
        const parts = line.split(/(?<=[。！？!?])/);

        for (const part of parts) {
            addSentence(part, false);
        }
    }

    // 防止原文代码块没有正确闭合导致内容丢失
    if (codeBuffer.length > 0) {
        addSentence(codeBuffer.join('\n'), true);
    }

    return sentences;
}