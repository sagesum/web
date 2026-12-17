
interface Heading {
    level: number;
    title: string;
}
import type {
    KnowledgeDocument,
    Section
} from '../types/knowledge.ts';

// Markdown 结构切分
export function splitMarkdown(
    document: KnowledgeDocument
): Section[] {
    const sections: Section[] = [];
    const headingStack: Heading[] = [];
    const contentBuffer: string[] = [];

    const lines = document.content.split(/\r?\n/);
    // 记录当前代码块的开始标记
    let codeFence: string | null = null;
    // 保存当前章节
    function flushSection(): void {
        const content = contentBuffer.join('\n').trim();

        if (content.length > 0) {
            sections.push({
                id: `${document.id}_s${sections.length}`,
                documentId: document.id,
                headingPath: headingStack.map(item => item.title),
                content: content,
                index: sections.length
            });
        }

        contentBuffer.length = 0;
    }
    for (const line of lines) {
        // 检测代码块标记
        const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);

        // 当前处于代码块内部
        if (codeFence !== null) {
            // 保存代码内容
            contentBuffer.push(line);

            // 判断代码块是否结束
            if (
                fenceMatch &&
                fenceMatch[1][0] === codeFence[0] &&
                fenceMatch[1].length >= codeFence.length &&
                fenceMatch[2].trim() === ''
            ) {
                codeFence = null;
            }

            // 跳过标题解析
            continue;
        }

        // 判断代码块是否开始
        if (fenceMatch) {
            // 保存代码块开始标记
            codeFence = fenceMatch[1];

            // 保留代码块标记
            contentBuffer.push(line);

            // 跳过标题解析
            continue;
        }
        const heading = parseHeading(line);

        if (heading) {
            flushSection();

            updateHeadingStack(headingStack, heading);
        } else {
            contentBuffer.push(line);
        }
    }
    flushSection();

    return sections;
}
export function parseHeading(line: string): Heading | null {
    const match = line.match(/^ {0,3}(#{1,6})[ \t]+(.+)$/);

    if (!match) {
        return null;
    }

    return {
        level: match[1].length,
        title: match[2].trim()
    };
}
function updateHeadingStack(
    stack: Heading[],
    heading: Heading
): void {
    while (
        stack.length > 0 &&
        stack[stack.length - 1].level >= heading.level
    ) {
        stack.pop();
    }

    stack.push(heading);
}
