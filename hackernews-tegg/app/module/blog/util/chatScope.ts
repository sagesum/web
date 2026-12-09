import { searchTerms, type ChatPassage } from './chatEvidence.ts'

const frameworkReference = /cat\s*and\s*fish(?:\s*framework)?|(?:你?(?:这个|这套)|(?:你们|咱们|作者|本站|你|我)的(?:这个|这套)?|本|该|这)(?:新|Unity)?框架/i
const frameworkApi = /\b(?:NetworkService|StartServer|StartHost|HostSteam|JoinSteamAsync|ArchitectureBootstrap|ArchitectureManifest|ArchitectureBuilder|NetworkSync|SendToServer|SendToClient|ServerManagedPerPlayer|IResourceService|GameObjectPoolService|ObjectPoolService|IUIService|SaveService|SceneService|InitializeAfter)\b|网络模块/i
const platform = /\b(?:Unity|React|JavaScript|TypeScript|Node\.js|Egg\.js|MySQL)\b|\bC\s*#|\.NET\b/i
const concept = /\b(?:UGUI|MonoBehaviour|GameObject|ScriptableObject|Addressables|URP|Burst|ECS|IoC|MVC|MVVM|satisfies|typeof)\b|依赖注入|依赖倒置|控制反转|构造函数注入|状态绑定|数据绑定|事件总线|观察者模式|发布订阅|对象池|垃圾回收|寻路|六边形网格|协变|逆变|协程|反射|序列化|闭包|多态|联机同步|网络同步|多人联机/i

export function isFrameworkOverview(question: string) {
    const text = question.normalize('NFKC').replace(/[\s，,。?!！]/g, '')
    if (text === '这是什么框架' || /^(?:(?:这个|这套|该|本)?框架|CatAndFishFramework)(?:有(?:哪些|什么)(?:功能|模块|特性)|包含哪些模块)$/i.test(text)) return true
    const intent = text.replace(frameworkReference, '')
    return intent !== text && /^(?:什么是|(?:请|能否|能不能|可以|帮我|给我|简单|大致|详细)*(?:介绍|讲讲|说明)(?:一下)?|(?:主要)?(?:是(?:个)?什么(?:样的?框架|框架|东西)?|是用来做什么的|是(?:做|干)什么的|做什么的|用来做什么|有什么(?:用途|特点|核心功能)|能做什么))$/.test(intent)
}

export function refersToFramework(text: string) {
    const normalized = text.normalize('NFKC')
    return isFrameworkOverview(normalized) || frameworkReference.test(normalized) || frameworkApi.test(normalized)
}

export function frameworkSearchQuestion(question: string) {
    return question.normalize('NFKC')
        .replace(new RegExp(frameworkReference.source, 'gi'), '')
        .replace(/(?:断线|掉线)?重连/g, ' ReconnectAsync ')
        .replace(/开房/g, '创建房间')
        .replace(/^(?:的|里(?:面)?|中(?:的)?)+/, '')
        .trim() || question
}

export function passagesForTechnicalQuestion(passages: ChatPassage[], question: string, previousQuestion?: string) {
    const topic = [question, previousQuestion].filter(Boolean).join('\n').normalize('NFKC')
    const concepts = topic.match(new RegExp(concept.source, 'gi')) ?? []
    const subject = topic.replace(new RegExp(platform.source, 'gi'), '').replace(new RegExp(frameworkReference.source, 'gi'), '')
    const topics = concepts.length ? concepts.map(value => value.toLowerCase()) : searchTerms(subject).filter(term => /^[a-z]/.test(term))
    if (!topics.length) return passages
    return passages.filter(({ title, heading, text }) => {
        const evidence = [title, heading, text].join('\n').normalize('NFKC').toLowerCase()
        const words: readonly string[] = evidence.match(/[a-z][a-z0-9_+#*]*/g) ?? []
        return topics.some(value => /^[a-z]/.test(value) ? words.includes(value) : evidence.includes(value))
    })
}
