---
title: 一次 NullReferenceException，怎样追到丢失的引用？
date: 2024-03-06 20:00
tags: unity, csharp
---

脚本要点亮门旁边的灯，运行时却在 Console 报了 `NullReferenceException`。双击堆栈里第一条指向自己脚本的记录，就能跳到访问空引用的那一行。一行里如果连着访问了几个对象，可以逐个拆开，找出到底是哪一步没拿到引用。

## 把一行代码拆成可以检查的几步

假设这一行报错：

```csharp
door.GetComponent<Light>().enabled = true;
```

至少有两个需要核对的值。`door` 可能没有绑定，或者它身上没有 `Light`，导致 `GetComponent<Light>()` 没有找到组件。先用断点查看 `door`，再把组件查询独立成一行。断点没法用时，可以临时加带对象上下文的日志：

```csharp
if (door == null)
{
    Debug.LogError("门对象还没有绑定。", this);
    return;
}

if (!door.TryGetComponent<Light>(out var lamp))
{
    Debug.LogError("指定的门上找不到 Light。", door);
    return;
}

lamp.enabled = true;
```

这段代码适合放在出错的 `MonoBehaviour` 方法里。点第一种日志会定位到持有字段的组件，点第二种会定位到实际被查询的对象。若 `Light` 在子物体上，检查组件位置，再决定直接绑定那个组件，还是改变查找范围。[GameObject.TryGetComponent](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/GameObject.TryGetComponent.html)

## 找到空值后，再查它从哪里来

字段从进入 Play 就空着，回头看场景实例、Prefab 配置或有没有漏掉赋值。字段在第一次调用时为空，随后才出现，查初始化顺序。它最初有值、切场景后才出错，查对象是否随上一场景销毁。必要依赖缺失时，明确报出谁没有配置；只有功能确实可选，提前返回才符合设计。

修完以后，分别跑一遍原先报错和原先正常的场景。除了看 Console 有没有报错，也看看两边该亮的灯有没有亮。[C# NullReferenceException](https://learn.microsoft.com/en-us/dotnet/api/system.nullreferenceexception)
