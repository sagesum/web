---
title: 按键应该在哪里读？从 Update 到 FixedUpdate
date: 2024-03-27 20:00
tags: unity, csharp
published: false
---

用 `FixedUpdate` 读跳跃输入时，有时按下空格却没跳起来。可以先在渲染帧记下按键，再让接下来的物理步读取这次请求并给刚体加力。

## 一次按下跨越了两套节拍

旧版输入系统的 `Input.GetKeyDown` 表示当前渲染帧检测到一次按下，文档建议在 `Update` 读取。物理用固定时间步推进，在一个渲染帧里可能推进多次，也可能没有新的固定步。如果用固定步直接读取单帧按下信号，读取机会和信号时长可能对不上。[Input.GetKeyDown](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/input/getkeydown) · [Unity 固定时间步](https://docs.unity3d.com/6000.0/Documentation/Manual/fixed-updates.html)

## 用一个待处理标记接过去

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
        if (Input.GetKeyDown(KeyCode.Space)) jumpRequested = true;
    }

    private void FixedUpdate()
    {
        if (!jumpRequested) return;
        jumpRequested = false;
        body.AddForce(Vector3.up * 4f, ForceMode.Impulse);
    }
}
```

这个实验用旧版 Input Manager 和非 Kinematic 的 3D `Rigidbody`。在 `Project Settings → Player → Other Settings` 确认 `Active Input Handling` 允许旧版输入，进入 Play 后先聚焦 Game 视图再按空格。每次固定步最多消耗一次标记，因此一个渲染帧里跑几次固定步，也只会对这次请求加一次力。两次按下在消费前会合并；需要保留每次按下时，可以换成计数或队列。示例只验证输入到物理的交接，真正的跳跃还需要落地判断。[Unity 输入设置](https://docs.unity3d.com/cn/6000.0/Manual/UIE-Runtime-Event-System.html)

在读到按键和给刚体加力的位置各加一条日志，对照次数，看中间有没有丢请求。用新 Input System 时，先核对输入事件的更新设置，再决定在哪里记录按键，之后也可以用这两条日志核对。
