---
title: 订阅由谁创建，销毁时又该由谁清理？
date: 2026-11-20 20:00
tags: unity, arch
---

面板打开时订阅分数变化，关掉时漏了退订。再打开一次，就多挂了一份订阅。分数只改一次，面板却刷新多次。沿着打开和关闭两条路径，就能看出订阅在哪儿加上、又该在哪儿撤掉。

## 按订阅的用途确定所有权

只为可见面板更新文字的订阅，应跟随面板开启与关闭；挂在 `MonoBehaviour` 上时可以在 `OnEnable` 和 `OnDisable` 配对。会话期间一直工作的 Service，则可以在自己的生命周期内持有订阅。谁创建监听，谁应该保存解除凭据，或者明确把凭据交给谁管理。

```csharp
private void OnEnable()
{
    score.Changed += RenderScore;
    RenderScore(score.Value);
}

private void OnDisable()
{
    score.Changed -= RenderScore;
}
```

这里假设 `score` 在面板启用前已经准备好，并通过 C# 的 `event Action<int> Changed` 通知分数变化。关闭时从同一个事件源移除同一个方法。需要在面板打开期间切换事件源时，先解除旧订阅，再订阅新来源。会话服务的订阅可以在服务启动时建立，在 `Dispose()` 时解除。

## 用重复开关做验证

打开面板，关掉，再打开。记录两次打开时的初始显示，然后在面板开启时只修改一次状态，应只追加一次刷新。关闭面板后再修改一次，刷新次数应保持不变。退出会话时可以在面板的解订阅处和服务的 `Dispose()` 加断点，确认两处清理都执行了。
