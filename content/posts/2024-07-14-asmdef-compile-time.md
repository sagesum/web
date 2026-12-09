---
title: 把框架拆成独立程序集，编译时间从 40 秒降到 6 秒
date: 2024-07-14 18:30
published: false
tags: unity, arch, perf
---

项目跑到第三个月的时候，改一行 UI 逻辑要等四十秒。

这四十秒的开销不在 UI 上。整个项目的代码都堆在 `Assembly-CSharp` 里——业务脚本、框架核心、各个工具模块、第三方适配层，全在同一个程序集里。Unity 的编译粒度是程序集，任何一个文件变动都会导致整个程序集重编，所以"改一行 UI"实际触发的是全量编译。

四十秒里大概三十秒花在框架代码上，而那些代码我一个字符都没动。

## 编译粒度这件事

Unity 默认给几个固定程序集：`Assembly-CSharp-firstpass`（Plugins 目录）、`Assembly-CSharp-Editor`、`Assembly-CSharp`。不写 asmdef 的脚本全部落进最后一个。

这个设计对小项目没问题，对中型项目就是灾难：随着代码量增长，全量编译时间线性上升，而日常改动只涉及其中很小一部分。

`asmdef`（Assembly Definition）就是用来切分粒度的。每个 asmdef 定义一个程序集，程序集之间的依赖必须显式声明，编译器只重编受影响的那个。改动 A 程序集里的文件，只重编 A；引用 A 的 B 不需要重编，它只是重新链接。

所以拆分的收益完全取决于**边界画在哪**。如果按"UI / 逻辑 / 框架"三个粗粒度拆，改 UI 只重编 UI，框架的 dll 不动，时间立刻掉下来。

实际的拆法：

```json
// Assets/Framework/Core/CatAndFish.Core.asmdef
{
    "name": "CatAndFish.Core",
    "rootNamespace": "CatAndFish.Core",
    "references": [],
    "autoReferenced": true
}
```

```json
// Assets/Framework/Toolkits/UIKit/CatAndFish.UIKit.asmdef
{
    "name": "CatAndFish.UIKit",
    "references": ["CatAndFish.Core"],
    "autoReferenced": true
}
```

业务侧的 `Assembly-CSharp` 引用这两个，改业务代码只重编 `Assembly-CSharp`，框架的 dll 完全不参与。

拆完之后编译时间从 40 秒掉到 6 秒。这 6 秒里还有 2 秒是 Unity 的域重载（domain reload），真正的编译只剩 4 秒左右。

## 拆完立刻暴露的东西

代价来得比收益还快：**循环依赖一个都藏不住了。**

原来的代码里，`Core` 里的某个管理器引用了 `Toolkits` 的 `UIManager`，而 `Toolkits` 又要用 `Core` 的事件总线。在同一个程序集里这叫"互相调用"，完全合法，甚至看起来还挺自然。

拆成两个程序集之后，asmdef 的 `references` 是单向的，你只能选一边。写 `UIToolkit` 引用 `Core`，那 `Core` 里那行 `using CatAndFish.UIKit` 立刻编译失败。

第一反应是给 `Core` 也加上对 `UIKit` 的引用，让它俩互相引用。Unity 会直接拒绝：程序集循环引用是硬错误，不是警告。

## 解法是抽接口，不是加引用

唯一的路是把被依赖的那一侧抽成接口，放到更底层。

具体到我们的情况：`Core` 需要通知 UI 显示一个弹窗，但不该知道 UI 是怎么实现的。于是在 `Core` 里定义一个接口：

```csharp
namespace CatAndFish.Core
{
    public interface IUIService
    {
        void Show(string key, object payload = null);
        void Hide(string key);
    }
}
```

`UIKit` 引用 `Core`，实现这个接口：

```csharp
namespace CatAndFish.UIKit
{
    public class UIService : IUIService
    {
        public void Show(string key, object payload = null) { /* 真正打开面板 */ }
        public void Hide(string key) { /* 关闭 */ }
    }
}
```

`Core` 内部只持有接口引用，实现由启动流程注入：

```csharp
public static class GameArchitecture
{
    public static IUIService UI { get; private set; }

    public static void Install(IUIService ui)
    {
        UI = ui;
    }
}
```

这样依赖方向变成单向：`UIKit` → `Core`，`Core` 完全不认识 `UIKit`。编译通过，循环消失。

顺带的好处是，`Core` 里的逻辑现在可以在没有 UI 的环境下测试——传一个假的 `IUIService` 进去就行。这个能力在拆分之前是没有的，因为 `Core` 直接 `new UIManager()`。

## 拆分带出来的几个坑

**坑一：Editor 代码必须单独成程序集。**

`#if UNITY_EDITOR` 包起来的代码，如果和运行时代码在同一个 asmdef 里，打包时会出问题——程序集引用了一个只在编辑器存在的类型，构建直接失败。

正确做法是给所有 Editor 目录单独建 asmdef，`includePlatforms` 设为 `["Editor"]`，然后引用对应的运行时程序集。工具脚本、自定义 Inspector、资源导入器全部放这里。

**坑二：`internal` 变成了跨程序集的墙。**

原来同一个程序集里，`internal` 是可见的，很多辅助类顺手就标了 `internal`。拆开之后，上层程序集访问不到这些类型，编译报"不可访问"。

三种处理方式：改成 `public`（代价是暴露 API 面）、加 `[assembly: InternalsVisibleTo("上层程序集名")]`（代价是要维护这份名单）、或者把需要共享的类型移到更底层的程序集。我倾向第三种，前两种都是把问题往后推。

**坑三：引用关系会自然长成一张网。**

拆到七八个程序集之后，很容易出现 `A → B, A → C, B → C, C → D` 这种随便加引用的局面。半年后没人说得清哪个模块能删。

我的做法是在 asmdef 里坚持一条规则：**只允许引用"比自己更底层"的程序集**，层级在文档里写死（Core → Toolkits → Modules → 业务）。新增引用时先问一句"这是往上层引了吗"，是的话就说明接口该往下沉。

**坑四：`autoReferenced` 别乱关。**

这个开关控制"没写 asmdef 的脚本能不能自动引用本程序集"。关掉之后，`Assembly-CSharp` 里的代码必须显式引用才能用，好处是依赖更清晰，坏处是每个新脚本都要检查引用。小项目建议保持默认（开），程序集数量上去了再关。

## 什么时候值得拆

不是所有项目都需要。判断标准很简单：**全量编译时间是否已经影响你的迭代节奏。**

十秒以内，忍着；二十秒以上，每次改代码都要刷一下手机，那就该拆了。经验值是项目代码超过两三万行、或者有明确的框架/业务分层时，拆分的收益开始明显。

反过来，代码量很小的时候拆 asmdef 是负收益——每个模块都要维护引用列表，跨程序集的 `internal` 限制会逼着你改一堆可见性，换来的编译加速只有一两秒。

## 检查清单

- 先量一下全量编译时间，确认瓶颈真在编译上（不是资源导入）
- 按"变更频率"切边界，不是按代码目录切
- 程序集引用必须单向，出现循环就抽接口下沉
- 所有 Editor 代码单独 asmdef，`includePlatforms: ["Editor"]`
- 定期检查 asmdef 的引用图，别让它长成网状
- 拆完后量一次时间，把数字记下来，这是唯一能证明有效的证据

从四十秒缩到六秒以后，改完就能接着试。以前每次尝试都要专门腾出时间等编译，拆分前没想到这点会改变平时改代码的节奏。
