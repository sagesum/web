---
title: Layer 和 LayerMask 在射线检测中有什么区别？（上篇）
date: 2024-05-11 20:00
tags: unity, csharp
---

**LayerMask 上篇** · [下篇：从射线打不中查到层掩码](/blog/p11)

地面明明设在第 `8` 层，为什么把 `8` 传给 `Physics.Raycast` 的 `layerMask` 参数还是打不中？`Layer` 是层编号，`LayerMask` 用整数里的位选出要检测的层。第 `8` 层要传 `1 << 8`，直接传十进制 `8` 会选中第 `3` 层。

## 把筛选条件写在代码和 Inspector 能对照的地方

```csharp
using UnityEngine;

public sealed class GroundProbe : MonoBehaviour
{
    [SerializeField] private LayerMask groundLayers;

    private void Update()
    {
        if (Physics.Raycast(transform.position, Vector3.down, out var hit, 5f,
                groundLayers, QueryTriggerInteraction.Ignore))
            Debug.Log(hit.collider.name);
    }
}
```

给地面加一个 Collider，设为 `Ground` 层，在脚本字段里勾选 `Ground`。把探测对象放在地面上方，距离小于五个单位。代码常量可以写 `1 << layerIndex`，需要根据层名组成掩码时可以用 `LayerMask.GetMask("Ground")`。射线需要筛多个层时，可以在 Inspector 勾选多个值。[LayerMask.GetMask](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/LayerMask.GetMask.html) · [Physics.Raycast](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Physics.Raycast.html)

## 按排查顺序收窄问题

1. 先画射线或观察 Origin、方向和最大距离，确认会经过 Collider。射线起点在该 Collider 内部时也要留意命中限制。
2. 临时选中所有层，看看有没有命中；有命中后再缩回目标层。
3. 看命中的 Collider 挂在哪一个对象上。Collider 装在子对象时，核对的是那个子对象的 Layer。
4. 场景用了 Trigger 时，明确传入是否需要检测 Trigger。这里选择忽略，结果因此只代表普通 Collider。

选中所有层还打不到，就回头看射线走过的范围，以及 Collider 本身的状态。
