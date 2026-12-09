---
title: 状态变化和业务事件，该分别用 Bindable 还是 IEvent？
date: 2026-11-17 20:00
tags: unity, arch
published: false
---

界面一打开就要显示当前分数，即使这次分数是在打开之前改的。结算动画只在结算完成时播放一次，晚些打开界面也无须补播。

## 问一句，稍后订阅要看到什么

当前分数可以用 `Bindable<int>` 保存。需要立即画出当前值时，使用 `Subscribe(..., emitCurrent: true)`。之后 `Update` 计算新值并交给 `Value`，是否通知由设置的比较规则和订阅条件决定。对引用类型内部的修改需要显式走合适的通知入口，比如 `Mutate`，直接修改对象内部字段不会自动通过 `Value` 的比较。[CatAndFishFramework Bindable 章节](/framework#signals)

结算完成可以用实现 `IEvent` 的类型表达，在此次操作完成后 `Publish`。已经订阅的回调收到事件，晚加入的回调不会自动拿到过去的通知。如果结算界面稍后还需要展示结算结果，将必要数据写进状态，再用事件触发一次性表现。[CatAndFishFramework 事件章节](/framework#events)

## 对照一次晚加入的监听

在一个没有架构实例的独立测试环境中运行下面的 `Run()`。这里使用 CatAndFishFramework 当前 Core。

```csharp
using System;
using CatAndFish.Core;

public static class NotificationProbe
{
    private readonly struct SettlementFinished : IEvent { }

    public static void Run()
    {
        var architecture = Architecture.Create();
        try
        {
            using var score = new Bindable<int>(0);
            score.Value = 5;
            architecture.Publish(new SettlementFinished());

            using var stateSubscription = score.Subscribe(
                value => Console.WriteLine($"当前分数 {value}"), emitCurrent: true);
            using var eventSubscription = architecture.Subscribe<SettlementFinished>(
                () => Console.WriteLine("结算完成"));

            architecture.Publish(new SettlementFinished());
        }
        finally
        {
            architecture.Destroy();
        }
    }
}
```

预期先输出「当前分数 5」，第二次发布时才输出「结算完成」。Unity 里可以把输出改为 `Debug.Log`。
