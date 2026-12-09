---
title: Unity 生命周期的 8 个常用回调，调用顺序怎么看？
date: 2024-03-12 20:00
tags: unity, csharp
---

**延伸阅读** · [对象池里的 Unity 生命周期](/blog/p1)

提示面板第一次打开能刷新，关掉再打开却仍显示旧数据。先看刷新写在哪个回调里。`Start` 只执行一次，面板重新启用时则会收到 `OnEnable`。要进一步判断哪个回调先执行，还得区分是跟踪同一个脚本实例，还是比较两个实例。

## 这 8 个回调分别什么时候用

| 回调 | 什么时候执行 | 常见用法 |
| --- | --- | --- |
| `Awake` | 脚本实例初始化时执行一次。场景里的对象如果一开始不活跃，要等它在层级中首次激活 | 缓存自己的组件，准备本实例的初始状态 |
| `OnEnable` | 组件进入「已启用，且对象在层级中活跃」的状态时执行。再次启用会再跑 | 刷新面板，注册只在启用期间需要的监听 |
| `Start` | 脚本第一次启用后，在它首次进入更新前执行一次 | 读取场景初始对象已在 `Awake` 准备好的数据，启动一次性的流程 |
| `FixedUpdate` | 按固定的游戏时间步执行。一个渲染帧里可以执行零次、一次或多次 | 给 `Rigidbody` 加力，在物理步应用移动指令 |
| `Update` | 启用的组件每帧执行一次 | 读取按键，更新普通游戏逻辑 |
| `LateUpdate` | 当帧的 `Update` 阶段结束后执行 | 在角色移动之后再更新跟随相机 |
| `OnDisable` | 启用中的组件被停用，或所属对象在层级中失去激活状态时执行 | 撤销在 `OnEnable` 加的订阅，停止只在启用时运行的工作 |
| `OnDestroy` | 组件或对象实际被销毁时执行。对象之前必须激活过 | 清理由这个实例持有、需要到销毁时才释放的资源 |

进 Play 前，让 GameObject 在层级中保持激活，同时取消脚本组件的勾选。进入 Play 后，这个脚本仍会跑 `Awake`。`OnEnable` 和 `Start` 会等组件启用。要判断子物体实际上有没有激活，观察它的 `activeInHierarchy`，因为父物体也会影响结果。[MonoBehaviour.Awake](https://docs.unity3d.com/6000.5/Documentation/ScriptReference/MonoBehaviour.Awake.html) · [MonoBehaviour.Start](https://docs.unity3d.com/6000.5/Documentation/ScriptReference/MonoBehaviour.Start.html) · [MonoBehaviour.OnDestroy](https://docs.unity3d.com/6000.5/Documentation/ScriptReference/MonoBehaviour.OnDestroy.html)

## 同一物体只挂一个脚本时

以一个首次激活、组件一直启用的对象为例，可以这样读它的日志。

```text
首次进入更新     Awake → OnEnable → Start → 进入更新阶段
停用后再启用     OnDisable → OnEnable → 恢复更新
启用状态下销毁   OnDisable → OnDestroy
```

只停用对象时，实例还保留在场景里。它下次启用时会再收到 `OnEnable`，之前跑过的 `Awake` 和 `Start` 会跳过。默认循环中，进入稳定更新后，可以看到下面两种帧。

```text
这一帧没有物理步   Update → LateUpdate
这一帧有两个物理步 FixedUpdate → FixedUpdate → Update → LateUpdate
```

所以做跳跃时，可以在 `Update` 记录这次按键，再让物理步里的 `FixedUpdate` 给刚体加力。镜头跟随如果需要拿到角色当帧的新位置，可以放到 `LateUpdate`。[Unity 事件函数执行顺序](https://docs.unity3d.com/2022.3/Documentation/Manual/ExecutionOrder.html) · [MonoBehaviour.LateUpdate](https://docs.unity3d.com/6000.5/Documentation/ScriptReference/MonoBehaviour.LateUpdate.html)

## 同一物体挂了两个脚本时

假设角色同时挂了 `Health` 和 `HealthDisplay`。两个脚本各自有自己的回调。对 `Health` 而言，它自己的 `Awake` 在自己的 `OnEnable` 之前。对 `HealthDisplay` 也是一样。写默认顺序的业务代码时，应避免依赖 Inspector 里谁排在上面。

![Unity Console 实测，同一物体上 A 和 B 两个组件的启动与更新日志](/blog-assets/unity-lifecycle/same-object-console.png)

*同一个物体挂了 A 和 B 两份脚本。* 这次先执行 `A.Awake`、`A.OnEnable`，随后才轮到 `B.Awake`、`B.OnEnable`。两个 `Start` 都排在这组启动回调之后。

如果 `HealthDisplay.Awake` 通过 `GetComponent<Health>()` 拿到了引用，只说明组件已经存在。它是否已经把生命值准备好，还要看 `Health.Awake` 有没有跑过。可以让 `Health` 在 `Awake` 准备状态，让 `HealthDisplay` 在 `Start` 第一次读取。顺序属于业务规则时，也可以由一个入口显式地先准备数据，再初始化显示。

## 分到不同物体上，哪些顺序还能用

一起随场景加载、初始活跃且启用的脚本，先完成这一批对象的 `Awake` 和 `OnEnable`，再进入 `Start`。同阶段里谁先执行，默认情况下不要依赖 Hierarchy 上下位置，也不要依赖谁是父物体。比如 `A.OnEnable` 可能早于 `B.Awake`，所以跨对象读初始数据也不能把 `OnEnable` 当成所有对象准备完成的信号。

```text
场景一开始就启用 A 和 B
A/B 的 Awake、OnEnable → A/B 的 Start → 更新阶段

更新阶段的一帧
A/B 的 Update → A/B 的 LateUpdate
```

![Unity Console 实测，Object A 和 Object B 各自脚本的启动与更新日志](/blog-assets/unity-lifecycle/different-objects-console.png)

*两个物体各挂一份脚本。* 图里两个 `Update` 都在第一个 `LateUpdate` 前面。可以依赖这个阶段顺序，图里 `Object A` 排在 `Object B` 前面只记录了这次运行。

运行时才 `Instantiate` 出来的物体，或者一开始就未激活的物体，会在各自的时机初始化。场景里已经运行的对象不会等它们。比如玩家已经执行过 `Start`，稍后才生成敌人，敌人这时仍然会执行自己的 `Awake`。

确实要指定两类脚本在同一阶段的先后时，可以到 **Project Settings → Script Execution Order** 设置类型顺序。这个设置按类型区分，无法指定同一个脚本类型挂了两份时哪一个实例先执行。[Unity Script Execution Order](https://docs.unity3d.com/6000.5/Documentation/Manual/script-execution-order.html) · [Unity 事件函数执行顺序](https://docs.unity3d.com/2022.3/Documentation/Manual/ExecutionOrder.html)

## 在 Console 里怎么验证

在 `Unity‑Exercise‑Hub` 的 `Assets/Scenes/生命周期.unity` 里，`Parent` 下的 `MonoBehaviourView` 已经实现了这 8 个回调。同一个物体上还有一个初始未勾选的 `Testenbale` 组件。前者的 `Awake` 会主动调用后者的普通方法 `Test()`。因此，这段代码会打印 `test触发:False`。组件的启用状态控制 Unity 主动派发给它的更新回调，普通 C# 方法被显式调用时仍会执行。

要看清各个实例的日志，可以挂两份下面的脚本，把 Inspector 里的 `Label` 分别填成 `A` 和 `B`。先挂在同一个物体上试一次，再分到两个物体上试一次。进入 Play 后关掉再打开其中一个组件，最后停止 Play。先按对象名和标签看每个实例的回调，再对照两份实例谁先执行。每种更新回调只记第一次，Console 里更容易找到启用和销毁的日志。

<details>
<summary>展开 Console 日志脚本</summary>

```csharp
using System.Collections.Generic;
using UnityEngine;

public sealed class LifecycleTrace : MonoBehaviour
{
    [SerializeField] private string label = "A";
    private readonly HashSet<string> firstUpdates = new();

    private void Awake() => Trace(nameof(Awake));
    private void OnEnable() => Trace(nameof(OnEnable));
    private void Start() => Trace(nameof(Start));

    private void FixedUpdate() => TraceFirst(nameof(FixedUpdate));
    private void Update() => TraceFirst(nameof(Update));
    private void LateUpdate() => TraceFirst(nameof(LateUpdate));

    private void OnDisable() => Trace(nameof(OnDisable));
    private void OnDestroy() => Trace(nameof(OnDestroy));

    private void TraceFirst(string callback)
    {
        if (firstUpdates.Add(callback)) Trace(callback);
    }

    private void Trace(string callback) =>
        Debug.Log($"{gameObject.name} / {label} / {callback}", this);
}
```

</details>
