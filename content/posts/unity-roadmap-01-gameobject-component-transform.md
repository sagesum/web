---
title: GameObject、Component 和 Transform 有什么关系？
date: 2024-03-03 20:00
tags: unity, csharp
---

在 Hierarchy 中选中一个立方体，选中的是 `GameObject`。它有哪些组件，可以在 Inspector 里看，比如 `Transform`、`Mesh Renderer` 和 `Box Collider`。

## 对象和组件各管什么

组件让对象具备不同的功能。比如 `Mesh Renderer` 负责渲染，挂在对象上的 `MonoBehaviour` 脚本也是组件。脚本里写 `gameObject`，就能拿到这份脚本所在的对象。

每个 `GameObject` 都有一个 `Transform`，它管位置、旋转、缩放和父子关系。`transform.position` 读的是世界坐标，`transform.localPosition` 读的是相对于父对象的坐标。

## 移一下父对象，看看坐标怎么变

创建一个空对象 `Parent`，把立方体拖到它下面。父对象的旋转保持为零，缩放保持为一。把立方体的 Local Position 设为 `(1, 0, 0)`，再把父对象的世界 X 坐标改成 `5`。这时立方体的世界 X 是 `6`，局部 X 还是 `1`。

把下面的脚本挂到立方体上，进 Play 看 Console。输出里斜杠左边是局部坐标，右边是世界坐标。

```csharp
using UnityEngine;

public sealed class PositionProbe : MonoBehaviour
{
    private void Start()
    {
        Debug.Log($"{gameObject.name}: {transform.localPosition} / {transform.position}");
    }
}
```

父对象有旋转或缩放时，世界 X 就未必等于 `5 + 1`。位置对不上时，先看脚本读的是 `position` 还是 `localPosition`，再看父对象的旋转和缩放。[Unity GameObject 文档](https://docs.unity3d.com/6000.0/Documentation/Manual/GameObjects.html) · [Transform.position](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Transform-position.html)
