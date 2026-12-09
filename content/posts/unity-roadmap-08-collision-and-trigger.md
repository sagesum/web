---
title: 碰撞和触发有什么区别？什么时候会收到回调？
date: 2024-04-13 20:00
tags: unity
---

关着的门应该挡住玩家。检查点只要记下玩家进来过，玩家仍能走过去。两处都可以放 Collider，门需要碰撞响应，检查点检测重叠，所以脚本收到的回调也不同。

## 先确定你需要的结果

**实体碰撞**适合墙、地面等需要接触响应的场合。在常见 3D 配置里，两方都有 Collider，实体碰撞消息需要至少一方带非 Kinematic 的 Rigidbody。`OnCollisionEnter(Collision collision)` 给你接触相关的数据，可以通过 `collision.GetContact(0)` 读取第一个接触点，适合需要知道接触位置的反馈。[Collider.OnCollisionEnter](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Collider.OnCollisionEnter.html)

**触发**适合检查点或范围提示。在这类常见 3D 配置里，至少一方 Collider 勾选 `Is Trigger`，并且至少一个 Collider 关联 Rigidbody，Kinematic 也可以。回调 `OnTriggerEnter(Collider other)` 主要让你确认进入的是谁。Trigger 本身用于检测重叠，墙需要的挡住效果可以由独立的实体 Collider 实现。[Collider.OnTriggerEnter](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Collider.OnTriggerEnter.html)

## 用同一组物体做一次对比

在场景放一个带 Collider 的地板和一个带 Collider、非 Kinematic Rigidbody 的球，开启球的重力。把下面两个方法写进挂在球上的脚本。

```csharp
private void OnCollisionEnter(Collision hit) => Debug.Log($"OnCollisionEnter: {hit.collider.name}");
private void OnTriggerEnter(Collider other) => Debug.Log($"OnTriggerEnter: {other.name}");
```

两轮都让球从地板上方的同一位置落下。选中 `Floor`，在 `Box Collider` 里找到 `Is Trigger`。点开截图可以查看原图里的勾选状态和日志。

[![实验起点，球在地板上方，Floor 的 Is Trigger 未勾选](/blog-assets/unity-collision-trigger/ball-start-position.png)](/blog-assets/unity-collision-trigger/ball-start-position.png)

第一轮保持 `Is Trigger` 关闭。球落在地板上，Console 打出 `OnCollisionEnter: Floor`。

[![Is Trigger 关闭时，球停在地板上并触发 OnCollisionEnter](/blog-assets/unity-collision-trigger/solid-floor-collision.png)](/blog-assets/unity-collision-trigger/solid-floor-collision.png)

退出 Play，勾上 `Is Trigger`，再跑一轮。这次球穿过地板，Console 打出 `OnTriggerEnter: Floor`。演示脚本会在球穿过后把它停在地板下方，截图时能看清位置。

[![Is Trigger 开启时，球穿过地板并触发 OnTriggerEnter](/blog-assets/unity-collision-trigger/trigger-floor-overlap.png)](/blog-assets/unity-collision-trigger/trigger-floor-overlap.png)

没收到预期回调时，先确认方法签名和 2D/3D API 是否匹配，再看 Collider、Rigidbody 和 Layer Collision Matrix。改一个条件后重跑，才能分清是缺组件、物体没接触，还是层之间的交互被关掉了。
