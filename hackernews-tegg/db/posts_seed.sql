-- 30 篇示例文章（Unity / React / Egg.js）
--
-- 用法：mysql -uroot -p --default-character-set=utf8mb4 myblog < db/posts_seed.sql
--
-- 第一行 DELETE 会清空 posts 表里现有的测试数据。
-- 如果你的库里已经有想保留的内容，先把下面这行注释掉（前面加 --）。
--
-- 注意：comments 表通过 post_id 关联，清空 posts 后旧评论会变成孤儿数据，
-- 需要一并清理的话执行：DELETE FROM comments;

DELETE FROM posts;

INSERT INTO posts (id, title, content, cover_url, create_time, is_published) VALUES

('p1', 'Unity 生命周期里最容易被忽略的执行顺序', 'Awake 到 Start 之间的那一帧，是很多诡异 bug 的来源。正常流程是 Awake、OnEnable、Start 依次执行，Start 会等到本帧所有 Awake 和 OnEnable 跑完之后才调用，所以你在 Awake 里赋值、在 Start 里读取，顺序是安全的。但对象池打破了这个假设：池里取出的对象调用 SetActive(true) 时，OnEnable 立刻执行，而 Start 因为早就跑过了，不会再来一次。结果是初始化逻辑只跑第一次，后续复用全部落在 OnEnable 里，如果那段逻辑写的是累加，数值会一路涨上去。我后来把池化对象的初始化统一挪到 OnEnable，并且保证它是幂等的，同时给所有池化对象加了一个 ResetState 方法，出池和回池各调一次。另外 Update 和 LateUpdate 也常被混淆：LateUpdate 适合做跟随相机这类依赖别人位置已经算完的事情，放在 Update 里会因为脚本执行顺序未定义而抖动。', NULL, '2025-05-03 21:10:00', 1),

('p2', '在 FixedUpdate 里检测按键为什么读不到', '把输入检测从 Update 挪到 FixedUpdate 之后，空格跳跃开始偶尔失灵，十次里漏两次。原因不在输入系统，而在两个循环的频率不同：FixedUpdate 默认每秒固定执行 50 次，而 Update 跟着渲染帧走。当渲染帧率高于物理帧率时，一帧之内可能一次 FixedUpdate 都没跑，GetKeyDown 那个「本帧按下」的标记在两帧之间就被清掉了，于是这次按键彻底消失。反过来当帧率很低时，一次 Update 里会连着跑多次 FixedUpdate，同一次按键会被读到好几遍，角色连跳。正确做法只有一条：输入采集放在 Update，把意图记下来，物理逻辑在 FixedUpdate 里消费这个意图并立刻清掉标记。换成新的 Input System 之后这个问题依然存在，甚至更隐蔽，因为 InputAction 的 performed 回调默认在 Update 时机触发，如果你在回调里直接改 Rigidbody 的速度，等于在物理帧之外改了物理状态。', NULL, '2024-03-30 20:35:00', 1),

('p3', 'Unity 中什么时候用协程，什么时候用 async？', 'Unity 的协程可以用 WaitForSeconds 等待游戏时间，适合需要随暂停停止的技能冷却和拖尾。Task.Delay 使用系统时间，Unity 的 timeScale 不会影响它。等待网络结果时，可以用 await 接收结果并处理异常。对象销毁不会自动取消 Task，需要把 destroyCancellationToken 传给支持取消的 API。对象池只停用组件时，应按这次使用的生命周期在 OnDisable 处理取消。可复用的异步方法优先返回 Task 或 Task<T>。写回 Unity 对象前，确认仍在主线程且对象有效。', NULL, '2025-12-13 19:50:00', 1),

('p4', 'Addressables 内存不降，是因为句柄没有释放（下篇）', '用 Addressables 把场景资源改成远程加载之后，切了五次场景，内存涨到 1.2G 再也没下来。Profiler 里看不出泄漏点，因为资源本身确实还在被引用，只是引用它的那个东西你以为已经没了。问题在 AsyncOperationHandle：LoadAssetAsync 返回的不是资源，是一个句柄，每次调用都会让内部引用计数加一，只有配对调用 Release 才会减。加载成功的路径里我写了 Release，加载失败的分支直接 return 了，异常分支也没有。后来把所有加载收口到一个封装方法里，返回值必须 using 或者显式 Release，加载失败的分支统一走 finally。还有一处更隐蔽：InstantiateAsync 出来的实例，销毁时不会自动释放句柄，需要在 OnDestroy 里补一次 ReleaseInstance。判断有没有泄漏有个笨办法但很准，连续进出同一个场景二十次，看 Profiler 里那个资源的引用计数是不是稳定，只要在涨就说明有一处没配对。', NULL, '2026-09-19 22:20:00', 1),

('p5', 'URP 下手写光照模型，主光方向为什么不起作用', '从内置管线迁到 URP 之后，一个自定义的水面 Shader 不管太阳怎么转，高光位置都不动。原因是我还在用 _WorldSpaceLightPos0 取光源方向，这个变量在 URP 里虽然存在，但语义变了，而且当主光被配置成方向光以外的类型时它根本不可靠。URP 提供了统一的取光入口：include 进 Lighting.hlsl 之后调用 GetMainLight，返回结构里带方向、颜色、距离衰减，附加光则用 GetAdditionalLightsCount 和 GetAdditionalLight 循环取。取到方向之后还要注意空间，GetMainLight 给的方向是世界空间，而顶点着色器里算出来的法线往往是对象空间，必须先 TransformObjectToWorldNormal 再参与点乘，否则模型一转高光就乱。另一个坑是阴影：URP 里要用 TransformWorldToShadowCoord 拿到阴影坐标，再配 MainLightRealtimeShadow，自己用 UNITY_SHADOW_COORDS 那套写法在 URP 下已经不通用了。', NULL, '2024-05-19 20:05:00', 0),

('p6', '用 ScriptableObject 做配置表，有哪些限制？', '把三百多条关卡配置从 JSON 迁到 ScriptableObject 之后，编辑器里改参数确实爽，Inspector 直接点选、引用不会断、改完立刻生效。但两个月后开始疼：策划要在 Excel 里配，导出 JSON 再转 SO 需要写一套导入工具；版本管理里 SO 是二进制序列化，diff 出来全是乱码，两个人同时改同一个资源必然冲突；最要命的是没法热更，SO 打在包里，改一个数值就要重新发版。后来的分工是这样的：需要美术拖引用、需要编辑器内实时调的（特效配置、音效表、UI 主题）用 SO；需要频繁改、需要外部工具生成、可能热更的（关卡数值、掉落表、文案）用 JSON，运行时解析成结构体再缓存。判断标准其实就一句：这份数据的使用者是不是程序员。是程序员，SO 更快；是策划或者运营，一定是文本格式。', NULL, '2025-07-05 21:40:00', 0),

('p7', '把框架拆成独立程序集，编译时间从 40 秒降到 6 秒', '项目所有代码都堆在 Assembly-CSharp 里，改一行 UI 逻辑要等四十秒。Unity 的编译粒度是程序集，同一个程序集里任何一个文件变动都会导致整个程序集重编，所以只要业务代码和框架代码在同一个程序集里，改业务就等于全量编译。拆分的做法是新建 asmdef，把 Core 和各个 Kit 各自独立成程序集，业务侧只做引用。拆完编译时间直接掉到六秒，因为改业务只重编业务那一个程序集，框架的 dll 完全不动。代价是循环依赖立刻暴露：Core 里引用了 Toolkits 的某个管理器，Toolkits 又反过来要用 Core 的事件总线，同一个程序集里这叫互相调用，拆开就是编译错误。解法不是加引用，而是抽接口：把被依赖的那一侧定义成接口放在更底层，具体实现由上层注入。这一步做完，架构反而比原来干净，因为编译器强制你不许乱引。', NULL, '2024-07-14 18:30:00', 0),

('p8', 'Job System 不是万能加速器', '听说 Job System 能把计算搬到多核，我把一个每帧遍历两千个敌人的寻路逻辑改成了 IJobParallelFor，结果帧率反而降了三帧。原因是数据量不够大：调度一个 Job 本身有固定开销，包括数据拷贝、依赖同步、主线程等待，两千个元素的计算量摊下来还抵不过这个开销。Job 真正的收益门槛大概在几万个元素以上，而且是纯数学运算。还有几条硬限制必须提前知道：Job 里不能访问 UnityEngine.Object，也就是拿不到 Transform、GameObject、Material，只能传值类型和 NativeArray；Burst 编译器只认 unmanaged 结构体，用了 class 或者 List 就直接退化成普通编译；NativeArray 必须手动 Dispose，忘了就是内存泄漏，而且泄漏提示要等到下次分配同尺寸时才报出来，追查起来很痛苦。我的结论是先用 Profiler 确认瓶颈真的在 CPU 计算上，再考虑 Job，大部分项目的瓶颈其实在 Draw Call 和 GC。', NULL, '2026-06-27 22:15:00', 1),

('p9', '每秒生成一百颗子弹时，GC Alloc 来自哪里？', '射击游戏里子弹用 Instantiate 生成、命中后 Destroy，单发看起来毫无问题，连射的时候帧率开始锯齿状波动。Profiler 里 GC Alloc 每帧几 MB，GC.Collect 一触发就是十几毫秒的卡顿。Instantiate 的开销不只是构造对象，还包括组件注册、序列化字段还原、Transform 层级挂载，Destroy 则要等一帧之后才真正回收。换成对象池之后波动消失，但引入了新问题：复用的对象带着上一次的残留状态。血条还是空的、粒子还在播、协程还在跑、事件还挂着。所以池化真正的难点不是池本身，而是 ResetState 要写全。我的做法是给池化对象定一个接口，里面只有 OnSpawn 和 OnDespawn 两个方法，出池时重置所有可变字段并重新订阅事件，回池时退订、停协程、停粒子。漏一个，就会在某个特定顺序下复现出一个几乎无法定位的 bug。', NULL, '2025-03-29 20:45:00', 0),

('p10', 'UI 里改一个数字，为什么整块 Canvas 都在重建', '战斗界面每帧刷新伤害数字，CPU 里 Canvas.BuildBatch 稳定占 4 毫秒。Unity 的 UGUI 是按 Canvas 为单位合批的，任何子元素发生几何或材质变化，整个 Canvas 下的网格都要重新构建并重新合批。我的界面上百个元素全在一个 Canvas 里，于是改一个 Text 等于让一百个元素重算。拆 Canvas 之后掉到 1.2 毫秒，原则是：静态不动的背景和边框放一个 Canvas，会变的数值放一个，需要单独排序的弹窗各自一个。另外几个常见的隐形开销：Text 的文本内容不变但字符串是新建的，也会触发重建，要先比较再赋值；Layout 组件嵌套太深，每次重建要跑多遍布局；SetActive 切换元素会导致父级 Layout 重算，能用改 alpha 或者移出屏幕就别用 SetActive。', NULL, '2025-05-24 19:25:00', 1),

('p11', 'LayerMask 传错了，射线检测为什么打不中？（下篇）', 'Physics.Raycast 的最后一个参数是 layerMask，我随手写了 LayerMask.NameToLayer("Ground")，结果射线穿过地面。原因是 NameToLayer 返回的是层的索引，范围 0 到 31，而 raycast 要的是位掩码，第 8 层对应的掩码是 256 而不是 8。正确写法有两种：直接 1 << LayerMask.NameToLayer("Ground")，或者更易读的 LayerMask.GetMask("Ground", "Wall")。还有一个反向的坑，Physics.Raycast 传 int 是「只检测这些层」，而 GetComponentInChildren 之类传 bool 的 includeInactive 是完全不同的语义，混着记很容易出错。另外 LayerMask 变量在 Inspector 里暴露时，要声明成 LayerMask 类型而不是 int，否则会变成一个让你填 0 到 31 的数字框，很容易填错。我现在把常用的层掩码统一放在一个静态类里，需要的时候直接引用，不再在业务代码里现算。', NULL, '2024-11-09 21:05:00', 1),

('p12', '移动端纹理压缩该选 ASTC 还是 ETC2？', '安卓包体从 180M 涨到 260M，查下来是贴图全用了 RGBA32 未压缩格式。换成 ASTC 4x4 之后体积降了一半，但在两台老机器上出现了花屏。这两台机器的 GPU 不支持 ASTC，只支持 ETC2。

Unity 的纹理导入设置允许给同一个贴图指定多个平台格式，安卓那边正确的做法是勾选 ASTC 同时保留 ETC2 作为兜底，让运行时的 Graphics 根据设备能力挑选。

压缩块也要看贴图用在哪儿。UI 和近处的角色用 4x4，远景地形和特效图集可以用 6x6，甚至 8x8，同样的显存能多放一倍资源。再检查哪些图用到了透明度。对用不到 alpha 的图关掉 alpha 通道，可以省四分之一显存。

iOS 那边反而简单，A8 之后全部支持 ASTC，配置一套就够。', NULL, '2025-10-18 20:10:00', 0),

('p13', 'Profiler 里的 Managed Heap 到底该看什么', '看到 Managed Heap 是 80MB 就以为内存要爆，准备大改架构。其实这个数字是 Mono 托管堆的总容量，包含大量已经不再使用但还没被回收的空洞，它涨到某个值之后会稳定下来，本身不代表泄漏。真正要看的是 GC Alloc 这一列，它表示每帧新分配了多少托管内存，正常应该接近零。只要它在持续增长，就一定有每帧 new 出来的东西：字符串拼接、闭包捕获、LINQ、装箱、GetComponent 返回数组。定位方法是开 Deep Profile 抓几帧，按 GC Alloc 排序看调用栈，一般问题集中在字符串格式化上，比如每帧把分数拼成文本。改法也很朴素：把拼接挪到数值变化时才做，用 StringBuilder 复用，或者干脆用 TextMeshPro 的 SetText 加格式化参数避免中间字符串。', NULL, '2025-01-11 22:30:00', 0),

('p14', 'SerializeField 和 public 的真正区别不在可见性', '脚本里写了 `100` 点初始生命，敌人进场却有 `150` 点血。先看 Unity 保存了什么，再看其他脚本能改什么。

## Inspector 能改，其他脚本也能改吗？

`public`、`private` 决定 C# 的访问权限。`[SerializeField]` 可以让符合规则的私有字段被 Unity 保存，也能在默认 Inspector 里配置。

| 组件里的声明 | 其他脚本能直接赋值 | Unity 保存到场景或 Prefab | 默认 Inspector 可编辑 |
| --- | --- | --- | --- |
| `public int health;` | 能 | 会 | 能 |
| `private int health;` | 不能 | 不会 | 不能 |
| `[SerializeField] private int health;` | 不能 | 会 | 能 |
| `[HideInInspector] public int health;` | 能 | 会 | 不能 |
| `public int Health { get; private set; }` | 只读 | 不会 | 不能 |

表里说的是场景和 Prefab 的持久化，热重载另有规则。`Dictionary<TKey, TValue>` 即使是 `public`，默认也不会被 Unity 保存。Inspector 直接改底层字段，属性的 `set` 不会执行。[Unity 序列化规则](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/code-reload-serialization/script-serialization/rules) · [Inspector 如何读写字段](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/code-reload-serialization/script-serialization/how-unity-uses) · [HideInInspector](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/hideininspector)

## 把敌人的初始生命和当前生命分开

Inspector 配置初始生命。进入 Play 后，攻击脚本调用 `TakeDamage`，UI 读取 `CurrentHealth`。

```csharp
using UnityEngine;

public sealed class EnemyHealth : MonoBehaviour
{
    [SerializeField, Min(1)] private int startingHealth = 100;

    public int CurrentHealth { get; private set; }

    private void Awake()
    {
        CurrentHealth = Mathf.Max(1, startingHealth);
        Debug.Log($"初始生命：{CurrentHealth}", this);
    }

    public void TakeDamage(int damage)
    {
        if (damage <= 0)
            return;

        CurrentHealth = Mathf.Max(0, CurrentHealth - damage);
    }

    [ContextMenu("测试扣除 30 点生命")]
    private void TestDamage()
    {
        if (!Application.isPlaying)
            return;

        TakeDamage(30);
        Debug.Log($"当前生命：{CurrentHealth}", this);
    }
}
```

把 `EnemyHealth.cs` 挂到场景对象上，将 `Starting Health` 设成 `150` 并保存。进 Play，在组件菜单里点「测试扣除 30 点生命」。日志应从 `150` 变成 `120`，Inspector 里的初始配置仍是 `150`。

用 `TakeDamage` 集中修改生命，伤害参数和生命下限都在这一处检查。

## 改了脚本里的 100，为什么还是 150？

退出 Play，把 `startingHealth = 100` 改成 `200`，再给另一个对象加同一组件。旧组件读回场景里保存的 `150`，新组件从代码里的 `200` 开始。

碰到旧值时，先查它存在哪一层。

- **场景对象**在 Inspector 改值后要保存场景。`Reset` 会重置整个组件。
- **Prefab 实例**先查字段有没有 Override。对该字段执行 `Revert` 后，会重新继承资源值。
- **运行时状态**从 `Awake` 的日志看起，再查后续谁调用了 `TakeDamage`。

[Unity Reset](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/monobehaviour/reset) · [Prefab 与实例覆盖](/blog/p43)

我会把编辑时的参数留给 Inspector，把运行时的修改集中到组件方法里，界面通过只读属性取值。', NULL, '2024-03-23 19:15:00', 1),

('p15', 'GPU Resident Drawer 解决的是哪一层开销', 'Unity 6 的 GPU Resident Drawer 主要省的是 CPU 提交绘制的时间。场景里有几千个相同材质的物体时，传统路径每个物体都要走一次 culling 和一次 draw call 提交，主线程压力很大。

GPU Resident Drawer 基于 BatchRendererGroup，把这些物体的变换数据常驻在 GPU 缓冲里，主线程只需要更新变化的部分。实测在八千个植被的场景里，主线程渲染耗时从 9 毫秒降到 3 毫秒。

要复现这类收益，先检查场景里的网格、材质和目标设备。物体必须共享同一个 Mesh 和 Material，材质属性不同的会被拆出去；大量使用 MaterialPropertyBlock 反而会打断合批；移动端支持有限，需要确认目标设备的图形 API。如果场景里物体本来就少，材质还各不相同，能省掉的提交工作就少。', NULL, '2026-08-22 21:20:00', 1),

('p16', '引擎的收费模式，也是选型时要算的一笔账', '2024 年下半年 Unity 宣布取消运行时费用，回到按席位订阅的模式，不少团队因此松了一口气。收费方式改了，原来算好的项目成本可能也得重算。

当时很多团队做的第一件事是盘点自己的技术栈可迁移性，结论是渲染层和业务逻辑层只要不深度绑定引擎专有 API，换引擎的代价是可以估算的。

平时就能先做几件事。Shader 尽量走可移植的写法，不要用太多引擎私有的宏；资源加载、存档、配置这些不依赖引擎的部分抽成纯 C# 程序集，将来可以原样搬走；业务逻辑和 MonoBehaviour 解耦，用接口通信，这样即使不换引擎，也方便做单元测试。把这些边界留出来，收费方式再变时，才有办法估算换引擎要花多少。', NULL, '2026-09-05 20:40:00', 0),

('p17', 'useEffect 的依赖数组不是提示，是唯一依据', 'React 判断要不要重新执行 effect，只看依赖数组里每一项的引用有没有变，不看你在函数体里用了什么。漏写依赖时，effect 里的回调可能继续读创建那次闭包时的 state。我遇到的具体症状是一个轮询请求每次都带着初始页码，翻页之后再也没变过。

反过来多写依赖也会出问题，把一个每次渲染都新建的对象放进依赖，effect 每次渲染都执行，里面又有 setState，就是无限循环。

排查时把 effect 读到的外部变量列出来。需要跟着变化重新执行的就写进依赖，有些读取也可以用函数式更新或 ref 处理。函数式更新能解决大部分问题，setCount(c => c + 1) 不需要把 count 放进依赖。如果确实需要读最新值但不想触发重跑，才用 ref。', NULL, '2026-05-02 21:55:00', 1),

('p18', '回调放进 ref，observer 才不会反复重建', '用 IntersectionObserver 做无限滚动时，组件每渲染一次就重新 observe 一次，滚动到下方时触发好几次加载。检查 useEffect 的依赖时，能看到一个每次渲染都会重新创建的箭头函数。函数引用一变，effect 就会清理并重建 observer。而重建的过程里 observe 会立刻回调一次，于是每渲染一次就多触发一次加载。

这里可以把回调存进 ref，effect 只负责创建 observer 并在卸载时断开，依赖数组留空。回调更新时只改 ref.current，不触发 observer 重建。这个模式在社区里叫 useLatest，ref 本身保持不变，回调可以换。封装成 hook 大概十行代码，之后凡是「注册一次、内部要读最新状态」的场景都能用：事件监听、定时器、WebSocket 的消息回调。', NULL, '2026-06-20 19:30:00', 1),

('p19', 'IntersectionObserver 是边沿触发，不是状态查询', '做无限滚动时，我碰到过列表翻到第二页就停住的情况。IntersectionObserver 只在「相交状态发生变化」时回调，哨兵元素一直停在视口里，它就只回调一次，不管你之后又做了多少事。

我最初的写法是用一个 loadingRef 挡住重复加载，结果第一次回调时 loading 恰好是 true，这次回调被丢弃，此后哨兵一直在视口里没有新的状态变化，就再也不会回调，列表卡在第二页。

可以把可见和加载分开判断。把「哨兵是否可见」存成 state，另一个 effect 监听这个 state，满足条件就翻页。加载完成后列表变长，哨兵可能被推出视口，再次滚到底时状态从不可见变回可见，回调自然又来了。刚调用 observe 也会收到一次初始通知，判断首屏要不要加载时，把这次算上。', NULL, '2026-06-06 22:05:00', 1),

('p20', '乐观更新：先改界面，再等接口', '点赞、发评论这类操作，等接口回来再更新界面会让人感觉卡。React 19 里可以给 useOptimistic 一个基准状态和一个合并函数。请求还在跑时，界面先显示合并后的值。操作结束后，再显示真实状态。请求失败时，临时显示的状态会撤掉，界面回到原样。

使用上有两个约束：乐观更新必须在 transition 或者 action 里调用，否则会报警告；合并函数必须是纯函数，不能在里面发请求。

以发评论为例，可以先在列表里显示带临时 id 的评论，接口返回真实 id 后再替换。如果不需要 React 19，用 useState 手动做也一样，只是失败回滚的逻辑要自己写。', NULL, '2026-11-07 20:20:00', 1),

('p21', '受控和非受控，大表单里差的是渲染次数', '受控组件把输入框的值交给 state 管，每敲一个字符就触发一次渲染。两个字段时很难感觉到差别。换成三十个字段的后台配置页，每敲一个字整个页面都重新渲染，输入就明显慢了。

非受控组件改用 defaultValue 加 ref 或者表单提交时读 FormData，输入过程不经过 React 的渲染流程，浏览器自己维护输入状态，快得多。代价是失去实时校验和联动，比如输入框旁边要实时显示字数，就得加 onChange 自己管。

我会看这个字段需不需要即时反馈。需要实时反馈的字段（搜索框、字数限制的文本域）用受控，其余纯收集数据的字段用非受控。如果 React 提示 value 从 undefined 变成了字符串，先检查受控字段的初始值有没有设成空字符串。', NULL, '2026-05-23 21:45:00', 1),

('p22', '单页应用不会帮你管滚动位置', '从一长串列表点进详情页，页面停在中间；返回列表又回到顶部，用户得重新滚。SPA 切换路由时是应用在替换页面内容，滚动位置可能还停在上一页。

可以加一个组件，在路径变更时调用 window.scrollTo 回顶。依赖要写 pathname 而不是整个 location，因为 query 变化（比如翻页参数）通常不希望回顶；另外滚动要放在 useEffect 里而不是渲染期间，等新页面 DOM 挂载之后执行才有效。

如果还想「返回时恢复原来的位置」，就得自己记：离开前把 scrollY 存进 history.state，回到同一路径时再滚回去。列表如果是异步加载的，等数据渲染完再滚。列表还没撑开时，滚不到之前那么远。', NULL, '2026-04-11 19:40:00', 1),

('p23', '列表 key 用 index，删除时会串状态', '一个待办列表用 index 当 key，删掉中间一条之后，下面所有项的输入框内容都错位了一格。React 用 key 判断删除后留下的哪一项对应原来的哪一项。用 index 时，删除后第 3 项变成了原来第 4 项，key 却还是 2，React 认为这一项没变，只更新了文本，于是内部维护的输入状态（光标位置、非受控的 DOM 值、组件的 useState）全留在了旧的元素上。

列表只做展示，既不重排也不删除时，用 index 很难看出问题。但只要出现插入、删除、排序，就必须用稳定的业务 id。如果数据本身没有 id，可以在拿到数据时生成一次 uuid 存进数据里，而不是在渲染时现生成，现生成等于每次都是新 key，效果比用 index 还差。', NULL, '2026-04-07 20:50:00', 1),

('p24', 'tegg 的 HTTPParam 和 HTTPBody 分别从哪里取值？', 'Egg 的 tegg 模式和 NestJS 一样用装饰器取参数。tegg 里的 HTTPParam 必须能在路由 path 里找到对应的名字，找不到时服务启动就会报错。我第一次写登录接口时用 HTTPParam 去接用户名和密码，以为框架会从请求体里读，结果启动就挂。

回头对照参数的来源就清楚了。路径里的占位用 HTTPParam，查询串用 HTTPQuery，整个请求体用 HTTPBody，取到的对象要自己定义接口并做校验。

查询参数还要单独处理类型。HTTPQuery 取到的永远是字符串，哪怕你声明成 number，框架也不会转换，要做 clamp 必须自己 Number 之后再处理 NaN，否则一个 page=abc 就能让接口抛 500 并把堆栈泄露出去。', NULL, '2026-04-15 22:25:00', 1),

('p25', 'mysql2 的 execute 和 query，不是同一个东西', 'execute 走的是预编译语句。数据库先处理 SQL 模板，参数再单独传过去，能防止值被当成 SQL 指令，也能复用同一个语句。query 是直接拼字符串，参数由客户端做转义后塞进语句。

选 execute 之前还要检查数据库版本和结果类型。不同版本的 MySQL 对预编译语句支持范围不同，某些语法（比如在旧版本里 LIMIT 后面跟占位符）会报错，只能退回 query。代码里要分清 Rows 和 ResultSetHeader。把查询行当成写入结果来读，affectedRows 就是 undefined。

我的做法是写操作和带参数的查询一律 execute，动态拼接表名、排序字段这种参数化做不到的场景才用 query，而且这些字段必须来自白名单枚举，不能来自用户输入。', NULL, '2026-04-22 21:00:00', 1),

('p26', '自己签一个 token，比引入 JWT 库更省事', '只有一个管理员要登录，这个场景里用 Node 自带的 crypto 模块做 HMAC-SHA256 就够了。把 payload 转成 JSON 再 base64url 编码，用密钥算出签名，拼成 payload.signature 两段。

校验时先重新算签名比对，一致才解析 payload，顺便检查过期时间。比签名时用 timingSafeEqual 做定长比较，因为普通字符串比较在第一个不同字符处就返回，攻击者可以通过响应时间差逐字节猜出签名。timingSafeEqual 要求两个 Buffer 长度相同，所以要先判断长度，长度不同直接失败，否则它会抛异常。

密钥从环境变量读。没配就让启动失败，避免程序拿着预设值继续跑。token 放请求头里用 Bearer 前缀，比放 cookie 省掉一整套 CSRF 的考虑。', NULL, '2026-07-18 20:15:00', 1),

('p27', '分页接口里的 hasMore，两种实现各有代价', '可以先用条数判断。查到的记录数等于 pageSize，就以为还有下一页。代价是总数恰好是 pageSize 整数倍时，用户会多发一次请求拿到一个空数组，界面上表现为到底了又转了一下圈。

要判断得准一点，就在 LIMIT 里多查一条。如果查到多出的记录，说明还有下一页，返回前把它去掉。多写三行代码，换来少一次无意义的请求。我最后选了第二种，因为在无限滚动的场景里那次空请求会触发一次「加载中」的闪烁，体验上比多写三行更贵。

分页排序还要带一个唯一的次级排序键，比如 ORDER BY create_time DESC, id DESC，否则时间相同的记录在翻页时可能重复出现或者漏掉；参数要做上限，pageSize 不设上限的话，一个 pageSize=100000 就能把内存打满。', NULL, '2026-04-25 19:55:00', 1),

('p28', '连接池开多大，取决于服务器剩多少内存', '本地开发时沿用默认配置，一百个连接也跑得动。搬到 1G 内存的服务器上，前端一并发请求，MySQL 的连接数往上涨，然后 Egg 进程被系统杀掉。

排序缓冲、读缓冲和连接栈加起来，一个连接接近 2MB。一百个连接理论上就要 200MB，而这台机器可用内存只有四百多。

池子该留多少连接，要看并发数和 SQL 耗时，粗略估算公式是「并发数 × 单次查询耗时」，个人博客这种场景五个连接绰绰有余。同时要把 MySQL 的 max_connections 从默认的 500 降到 50，两个数字要配套，池子开到 50 但数据库只允许 20，多出来的连接会在握手阶段超时。', NULL, '2026-06-13 21:30:00', 1),

('p29', '一个域名同时跑前后端，用路径分流最省事', '前后端分离常见的部署方式是开两个域名或者两个端口，但那样要么有跨域，要么前端得写死接口地址，本地和生产两套配置。

这里可以用同一个域名。根路径走前端静态文件，以 /api 开头的请求转发到 Node 服务。前端始终用相对路径，开发时由 Vite 的 proxy 转发。

部署时先核对 Nginx 的三个配置。proxy_pass 后面如果带斜杠，会把匹配到的路径前缀吃掉，接口就全 404；单页应用必须有 try_files 兜底到 index.html，否则刷新子路由直接 404；server_name 要留一个兜底，不然用 IP 访问会落到默认站点上。有时光找其中一处就会花半小时。', NULL, '2026-08-15 20:35:00', 1),

('p30', '如何在 1 GB 内存的服务器上配置 MySQL 8？', '免费试用的轻量服务器只有 1G 内存，宝塔装完 MySQL 8 之后，可用内存只剩四百多兆。

innodb_buffer_pool_size 默认 128M，光看这个数字还不算多。把连接缓冲、排序缓冲和临时表空间也加上，有并发时就容易触顶。

我改了三个数。buffer pool 降到 16M，博客这点数据全放得下，单表几百 KB 的场景调大纯属浪费。max_connections 从 500 降到 50，这一条最容易被忽略，500 个连接的理论内存开销超过机器总内存。再把 swap 加到 2G 作为兜底，避免瞬时峰值直接把进程杀掉。

改完这些，MySQL 常驻内存稳定在 300M 左右，加上面板和 Node，整机还有余量。排查这种 502 时可以翻一下系统日志。重启以后网页虽然好了，日志里可能还留着进程被 killed 的那一行。', NULL, '2026-10-24 21:15:00', 1);
