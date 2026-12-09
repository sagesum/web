---
title: 在 FixedUpdate 里检测按键为什么读不到
date: 2024-03-30 20:35
tags: unity, csharp
---

给角色做空格跳跃时，要先读到玩家按键，再让刚体起跳。我把检测按键的代码挪到 `FixedUpdate`，结果按十次大概有两次没跳起来。问题要从两处查起：输入把这次按键记了多久，物理更新有没有赶在这段时间里读到它。

## 一次按键跨了两个节拍

`Input.GetKeyDown` 属于旧版 Input Manager，只在检测到按下的那一帧成立。`Update` 每个渲染帧调用一次。默认固定步长是 0.02 秒游戏时间，Unity 可以在一个渲染帧里推进零次、一次或多次物理步。用 120 FPS 举例，平均约 8.3 毫秒出一帧，有些帧来不及推进一次 20 毫秒的物理步。刚好落在那些帧上的按键，就不能指望每次都在 `FixedUpdate` 中读到。[Input.GetKeyDown](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/input/getkeydown) · [Unity 固定时间步](https://docs.unity3d.com/6000.0/Documentation/Manual/fixed-updates.html)

## 在 Update 记录，在 FixedUpdate 消费

把下面的脚本挂到带非 Kinematic 3D Rigidbody 的对象上。确认 `Project Settings → Player → Active Input Handling` 启用了旧版输入，进入 Play 后聚焦 Game 视图，再按空格。

```csharp
using UnityEngine;

[RequireComponent(typeof(Rigidbody))]
public sealed class JumpInput : MonoBehaviour
{
    private Rigidbody body;
    private bool jumpRequested;

    private void Awake() => body = GetComponent<Rigidbody>();

    private void Update()
    {
        if (Input.GetKeyDown(KeyCode.Space))
            jumpRequested = true;
    }

    private void FixedUpdate()
    {
        if (!jumpRequested)
            return;

        jumpRequested = false;
        body.AddForce(Vector3.up * 4f, ForceMode.Impulse);
    }
}
```

在置位和加力的地方各打一次日志。即使后面一帧推进多次物理步，第一次加力时已经清掉标记，同一个请求只消费一次。这个布尔量表示「至少按过一次」，多次置位会被合并。若要区分每次请求，可在输入层收到各自的事件时用计数器或队列记录。

这个脚本只演示输入交接。做完整跳跃时，要加落地检测。允许玩家在落地前提前按键时，再给请求加一个可调的有效期，到期丢弃，落地后才能消费。

## 换成新 Input System 时

新 Input System 的 `performed` 回调何时触发，由输入系统的更新模式和 Action 设置决定。把回调里的操作替换为「记一次跳跃请求」，上面的物理消费代码就能继续用。Action 与按键、手柄的配置见[新 Input System 入门](/blog/p69)。

我现在排查漏跳，先分别数输入收到了几次、物理实际消费了几次，再看手感参数。
