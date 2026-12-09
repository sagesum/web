---
title: 用 ScriptableObject 做配置表，有哪些限制？
date: 2025-07-05 21:40
tags: unity, arch
published: false
---

我把三百多条关卡配置从 JSON 搬到 ScriptableObject。换过去的第一个星期，改配置确实方便。

Inspector 里直接点选引用，拖一个特效 Prefab 进去，不用记字符串路径；改一个数值立刻在 Play 模式里看到效果，不用重启；引用断了编辑器会标红，不像 JSON 里写错一个 key 要跑到运行时才炸。当时我的判断是：SO 就是 Unity 里配置表的标准答案，JSON 那套是历史包袱。

这个判断维持了两个月，后来遇到了三种问题。

## 三种疼法

**第一种，配置的人不是程序员。**

我第一次拿到策划的需求是在 Excel 里填了张表，两百多行，格式规范，还带批注。问题是这张表怎么变成 SO？手工一条条录，工作量两天起，而且每次都这样。写导入工具，就要维护一套"Excel → JSON → SO"的转换链路，转出来的 SO 还要处理 GUID 引用——Excel 里写的是资源路径，工具得把它换成 `AssetReference` 或者直接引用，路径改了还得重跑。

绕了一圈，配置的源头其实一直在 Excel，SO 只是中间产物。中间产物还要专门写工具生成，等于增加了而不是减少了工作量。

**第二种，版本管理。**

SO 是二进制序列化的。改一个数字，`.asset` 文件在 git 里显示成 `Binary files differ`，看不出改了什么。做 code review 的时候，一个"关卡 3 的波次间隔从 2 秒改成 1.5 秒"的改动，在 PR 里表现为一整块乱码 diff。

更麻烦的是合并。两个人分别改了同一份配置的不同字段，git 无从判断，只能说冲突，而二进制冲突没法手工解，只能二选一重录。这种情况在多人协作里出现的频率比想象中高——尤其是关卡数值这种"谁都在调"的文件。

**第三种，热更。**

这是最致命的。SO 会打进 AssetBundle / Addressables 包里，跟着版本走。想改一个掉落概率，得走完整套发版流程：打新包、过审、等玩家更新。如果这个数值是运营活动参数，需要每天调，那这条路根本走不通。

而同样的数据放在远程 JSON 里，改完传到 CDN，客户端下次启动拉一次就生效。

## 所以分工是怎么划的

现在的做法是按**数据的使用者**和**变更频率**分两类：

| 数据类型 | 存法 | 例子 | 理由 |
| --- | --- | --- | --- |
| 需要美术拖引用、编辑器内实时调 | ScriptableObject | 特效配置、音效表、UI 主题、技能表现 | 引用类型是 SO 的天然优势，路径字符串没法比 |
| 需要频繁改、外部工具生成、可能热更 | JSON / CSV | 关卡数值、掉落表、文案、活动参数 | 文本可 diff、可热更、可被 Excel 直接产出 |

先看平时要改这份数据的是谁。

是程序员，SO 更快，因为编辑器里的类型检查、引用拖拽、实时预览都是免费的。是策划、运营、外包，那一定是文本格式——他们不会打开 Unity，也不该为了改一个数字装一个 3 GB 的编辑器。

## JSON 那边怎么做才不难受

从 SO 退回 JSON，最大的顾虑是"丢了类型安全和编辑器体验"。这个问题有解，靠的是三层：

**第一层，JSON 只在编辑期和加载期存在，运行时是结构体。**

```csharp
[Serializable]
public struct LevelConfig
{
    public int id;
    public string name;
    public float waveInterval;
    public int enemyCount;
    public float bossHpScale;
}

public static class LevelTable
{
    private static Dictionary<int, LevelConfig> cache;

    public static LevelConfig Get(int id)
    {
        cache ??= Load();
        return cache.TryGetValue(id, out var cfg)
            ? cfg
            : throw new KeyNotFoundException($"关卡配置缺失：{id}");
    }

    private static Dictionary<int, LevelConfig> Load()
    {
        var text = Resources.Load<TextAsset>("Config/levels").text;
        var list = JsonUtility.FromJson<LevelList>(text).items;
        return list.ToDictionary(c => c.id);
    }
}
```

解析一次，缓存成字典，之后全是索引访问。`struct` 避免了每个配置一个堆对象，也顺带躲开了 GC。

**第二层，加载时做一次校验，把错误提前到启动阶段。**

JSON 最烦的是字段拼错。`waveInterval` 写成 `waveintervel`，解析不报错，只是那个字段永远是 0，然后在第三关表现为"敌人瞬间刷完"。这类 bug 排查成本极高。

解法是加载完立刻跑一遍断言：

```csharp
private static void Validate(List<LevelConfig> list)
{
    var seen = new HashSet<int>();
    foreach (var cfg in list)
    {
        if (!seen.Add(cfg.id))
            throw new Exception($"关卡 id 重复：{cfg.id}");
        if (cfg.waveInterval <= 0f)
            throw new Exception($"关卡 {cfg.id} 的波次间隔非法：{cfg.waveInterval}");
    }
}
```

启动就崩，比运行到第三关才崩好一百倍。这类校验写起来枯燥，但它把"配置错误"从线上事故变成了启动日志里的一行。

**第三层，编辑器里给一个只读预览窗口。**

策划改完 JSON，在 Unity 菜单里点一下，弹窗按关卡顺序列出关键字段，一眼能看出哪一行没填。这个窗口只读，不负责编辑——编辑权留给 Excel，Unity 这边只做验证。

## SO 还是该用在哪

不是说 SO 不好，它的强项非常明确：**引用类型的配置**。

特效配置里要指定一个 ParticleSystem 的 Prefab，音效表里要指定一个 AudioClip，UI 主题里要指定字体和九宫格图。这些东西的"值"本质是一个资源引用，用字符串路径存就是灾难——改名要同步改配置、移动目录要同步改配置、打包时还得处理路径映射。

SO 直接存 `UnityEngine.Object` 引用，Unity 帮你管 GUID 和依赖关系，打包时自动带进 Bundle。这一块没有任何文本方案能比。

```csharp
[CreateAssetMenu(fileName = "FxTable", menuName = "Config/FxTable")]
public class FxTable : ScriptableObject
{
    [Serializable]
    public class Entry
    {
        public string key;
        public GameObject prefab;      // 引用，不是路径
        public AudioClip sound;
        public float lifeTime = 1.5f;
    }

    public List<Entry> entries;
}
```

另一个适合 SO 的场景是"运行时要频繁读、且不需要热更"的常量表，比如伤害公式的系数。SO 加载后就是内存里的对象，读取没有解析成本。

## 一条容易忽略的实践

如果一份配置既需要 SO 的引用能力，又需要热更，那就拆成两层：**结构在 SO 里，数值在 JSON 里**。

SO 里存 `prefab`、`clip` 这些引用和 id 的对应关系；JSON 里存 `damage`、`cooldown` 这些纯数值，运行时按 id 合并。这样改数值能热更，引用关系又不用字符串。

代价是两处要对齐，所以必须加一条校验：JSON 里出现的 id 必须在 SO 里存在，缺一个就直接报错，不允许静默跳过。我在项目里吃过这个亏——SO 里删了一个特效配置，JSON 里还留着它的数值，结果特效不播但逻辑照跑，玩家看到的是"技能放了没反应"，查了两天才发现是配置对不上。

## 检查清单

- 配置的编辑者不是程序员 → 文本格式，不要用 SO
- 配置需要热更 → 必须在包外，SO 做不到
- 配置里有资源引用 → SO，这是它唯一无可替代的地方
- JSON 加载后立即校验并缓存，不要每次都解析
- 运行时的配置用 `struct` + 字典，避免每个条目一个堆对象
- 双层配置（SO 存引用 + JSON 存数值）必须有 id 对齐校验

现在选配置格式，我会先问谁来维护、多久改一次、改完要不要重新发版。回答了这三个问题，再看 SO 和 JSON 哪个合适。
