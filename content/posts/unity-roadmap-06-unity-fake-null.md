---
title: Unity 对象已经销毁，为什么引用还在？
date: 2024-03-16 20:00
tags: unity, csharp
---

脚本可以把场景物体存到字段里，供后面访问。如果那个物体先被销毁，字段再拿来判空，会得到两个看起来矛盾的结果。试着把一个 `GameObject` 存到字段里，调用 `Destroy`。到了下一帧，`target == null` 返回 `true`，而 `ReferenceEquals(target, null)` 仍可能返回 `false`。

## 一个 Unity 对象有托管实例和原生对象

`UnityEngine.Object` 的托管实例是 C# 代码拿着的那一部分，Unity 还为它维护对应的原生对象。原生对象可以先被销毁，而你的字段仍持有托管实例。Unity 重载的 `==` 会考虑原生对象的状态，所以即便字段还拿着托管实例，和 `null` 比较也会返回 `true`。`ReferenceEquals` 检查的是托管引用本身。[UnityEngine.Object](https://docs.unity.com/en-us/engine/6000.6/script-reference/unityengine/object)

## 用两次判空验证

把脚本挂在一个保持激活的对象上。脚本创建一个独立临时对象，销毁后等待到下一帧，再输出两次判空的结果。

```csharp
using System.Collections;
using UnityEngine;

public sealed class FakeNullProbe : MonoBehaviour
{
    private IEnumerator Start()
    {
        GameObject target = new GameObject("Temporary target");
        Destroy(target);
        yield return null;

        Debug.Log($"target == null: {target == null}");
        Debug.Log($"ReferenceEquals(target, null): {object.ReferenceEquals(target, null)}");
    }
}
```

等待一帧是为让普通 `Destroy` 的延迟销毁完成。刚调用完就测，可能测到的是仍然存活的原生对象。[Object.Destroy](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Object.Destroy.html)

这次在 Console 里，两条日志分别是 `target == null: True` 和 `ReferenceEquals(target, null): False`。被销毁的是原生对象，`target` 还持有它的托管实例。

![Unity Console 实测，target 等于 null 的结果为 True，ReferenceEquals 的结果为 False](/blog-assets/unity-fake-null/destroyed-object-console.png)

## 实际代码该检查什么

准备访问 Unity 组件时，通常关心的是「原生对象现在还能不能用」，就在保留 Unity 对象静态类型的地方用 `target == null` 检查。`?.`、`??` 和 `ReferenceEquals` 都不会走 Unity 的这个运算符；把引用存进 `object` 或接口后，也不要假设 `== null` 会自动选中同一个重载。

遇到「Inspector 曾经有值，稍后访问却失败」，先查对象有没有随场景卸载，或者被某段逻辑销毁。如果中间有异步等待，也要检查对象在等待结束时还在不在。明确谁拥有这个对象，才能决定应该重新获取引用，还是结束这次操作。[UnityEngine.Object 判空说明](https://docs.unity.com/en-us/engine/6000.6/script-reference/unityengine/object)
