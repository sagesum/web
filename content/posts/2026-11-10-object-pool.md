---
title: 对象池：为什么、怎么做、怎么重置
date: 2025-04-26 20:30
tags: unity, perf
---

做连射时，一颗子弹飞出后很快就会被销毁，下一发又要创建一颗。旧记录里，同一场景以每秒 40 发的频率生成子弹，主线程每帧耗时是 18.4 毫秒。换用对象池后，该组记录是 4.1 毫秒。

对象池可以让同一颗子弹反复使用。实现时还要处理一个问题：下一发借到它时，速度、目标和剩余寿命都得从这一次发射重新开始。

## 为什么要池化

先打开 Profiler，看看尖峰和 `Instantiate`、回调或 `GC.Alloc` 是否同时出现。频繁创建 Prefab 会重复创建实例、组件和相应的初始化工作，还可能伴随托管分配。池化把可以复用的实例留在场景里，后续借用会省掉一部分创建成本。字符串格式化、闭包等调用路径上的分配仍需单独查，不能用一个池解决所有 `GC Alloc`。[Instantiate 采样](/blog/p52)

## 怎么借出和归还

示例使用 Unity 6 的 `ObjectPool<T>` 存空闲对象，再用 `HashSet` 记录这一刻借出去的实例。Prefab 根节点保持不活跃，附上动态 Rigidbody，把它拖给 `Prefab`。`Rent` 由发射方调用，`Return` 由同一轮的命中或寿命逻辑调用。

```csharp
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Pool;

public sealed class BulletPool : MonoBehaviour
{
    [SerializeField] private Rigidbody prefab;
    private readonly HashSet<Rigidbody> borrowed = new();
    private ObjectPool<Rigidbody> pool;

    private void Awake()
    {
        pool = new ObjectPool<Rigidbody>(
            createFunc: () => Instantiate(prefab, transform),
            actionOnRelease: body => body.gameObject.SetActive(false),
            actionOnDestroy: body =>
            {
                if (body != null)
                    Destroy(body.gameObject);
            },
            defaultCapacity: 16,
            maxSize: 128);
    }

    public Rigidbody Rent(Vector3 position, Quaternion rotation, Vector3 velocity)
    {
        var body = pool.Get();
        borrowed.Add(body);
        body.transform.SetPositionAndRotation(position, rotation);
        body.gameObject.SetActive(true);
        body.linearVelocity = velocity;
        body.angularVelocity = Vector3.zero;
        return body;
    }

    public void Return(Rigidbody body)
    {
        if (!borrowed.Remove(body) || body == null)
            return;

        body.linearVelocity = Vector3.zero;
        body.angularVelocity = Vector3.zero;
        pool.Release(body);
    }

    private void OnDestroy()
    {
        pool?.Clear();
        foreach (var body in borrowed)
        {
            if (body != null)
                Destroy(body.gameObject);
        }
    }
}
```

重复归还会在 `borrowed.Remove` 处被拦住。`maxSize` 控制池保留的空闲实例数。若第一波发射仍在创建太多实例，可以在加载阶段批量借出目标数量，再统一归还。一次借一个又立刻还，只会反复使用同一个实例。[Unity ObjectPool<T>](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/pool/objectpool1)

## 怎么重置

| 时机 | 子弹要处理的状态 |
| --- | --- |
| 归还 | 清速度和角速度，解除这轮的订阅，停止寿命计时、清理命中目标和旧拖尾 |
| 再次借出 | 设新的位置、方向、发射速度、伤害和寿命，再让其他逻辑读取这些初始值 |
| 回调晚到 | 回收时取消旧回调，或给每次借用记录一个编号，回调执行前确认仍是同一轮 |

上面的短例子只实现了刚体复用。加伤害、粒子或发射者引用时，需要把会被 `OnEnable` 或其他回调读取的字段在激活前准备好。池里的对象可能已经执行过 `Start`，下一次借出用显式的初始化步骤恢复状态。[对象池中的 Unity 生命周期](/blog/p1)

练习时先发一颗子弹，归还后再发第二颗。确认拿到的是同一个实例，再看速度、目标和剩余寿命有没有沿用上一发。等第二次借出能正常用，我才会在同一台设备上对照创建版和复用版，记下主线程耗时、分配量、新建数量和池里保留的对象数。
