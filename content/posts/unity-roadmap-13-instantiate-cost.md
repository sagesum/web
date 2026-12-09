---
title: 连续创建子弹为什么会卡？用 Profiler 验证 Instantiate 的开销
date: 2025-03-15 20:00
tags: unity, perf
---

屏幕上的子弹一多就掉帧。可能是创建子弹花了时间，也可能是场上的碰撞、每帧更新或绘制拖慢了游戏。先记下每帧创建数和场上同时存在的数量，看看卡顿是跟着新建的那一刻出现，还是在子弹多的时候一直持续。

## 给创建路径划出可见的边界

在一份独立诊断场景里，固定目标帧率设置、发射频率和子弹存活时长。给实际生成路径加一个标记，别把瞄准、输入和 UI 刷新一起包进去。

```csharp
private static readonly Unity.Profiling.ProfilerMarker SpawnMarker = new("Bullet.Spawn");

private void SpawnBullet()
{
    using (SpawnMarker.Auto())
    {
        Instantiate(bulletPrefab, muzzle.position, muzzle.rotation);
    }
}
```

从低频生成开始，再增加同一帧的生成数量。比较慢帧上 `Bullet.Spawn` 的调用次数和总耗时。创建路径里还可能包含新实例的脚本准备和其他组件工作，所以可以再跑一轮最小 Prefab，对照同样数量下的采样。这样能看出有多少耗时来自这个 Prefab 的内容。[Object.Instantiate](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Object.Instantiate.html) · [ProfilerMarker](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Unity.Profiling.ProfilerMarker.html)

## 用同负载验证方案

若创建样本确实是峰值来源，改用预热后的对象池，再用同样的发射频率、存活时长和可见数量复测，单独记录预热时间。如果生成样本已经很短，慢帧主要落在物理或渲染，优化方向就该移到那一段。记录实测结果时，把设备、Prefab 和触发方式也写上，回头才好用新的场景作比较。
