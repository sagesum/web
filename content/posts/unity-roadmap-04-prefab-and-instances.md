---
title: Prefab、场景对象和运行时实例，改的是哪一个？
date: 2024-03-09 20:00
tags: unity
---

场景里的 `Door A` 和 `Door B` 都来自 `DemoDoor`。改一扇门的速度，另一扇会不会变？先确认你改的是 Prefab 资源、场景中已有的门，还是进入 Play 后创建的实例。

## 三种修改会落在不同的地方

1. **改 Prefab 资源。** 在 Project 中打开 Prefab，在 Prefab Mode 改动公共配置。关联实例会跟随这项变化，实例对该项已有覆盖时继续使用自己的覆盖值。
2. **改某个场景实例。** 在 Hierarchy 选中 `Door B` 并修改组件参数，改动可能成为该实例的 Override。手动执行 Apply 才会把适用的覆盖写回 Prefab 资源。只想取消当前差异时，用 Revert。
3. **改运行时实例。** `Instantiate` 创建一个副本。脚本改它的字段或 Transform，可以影响当前运行中的对象。需要作为关卡配置保留下来的内容，应回到编辑状态修改和保存。[Unity Prefab 实例覆盖](https://docs.unity3d.com/6000.0/Documentation/Manual/PrefabInstanceOverrides.html) · [Object.Instantiate](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Object.Instantiate.html)

## 只用一个数做验证

先在 Prefab Mode 里看 `DemoDoor`。它的 `Door Speed` 组件上，`Speed` 默认是 `5`。

![Prefab Mode 中 DemoDoor 的 Speed 默认值为 5](/blog-assets/unity-prefab/prefab-default-speed-5.png)

回到场景，给 `Door B` 的 `Speed` 填 `8`。Inspector 里加粗的字段对应这项覆盖，也可以从 `Overrides` 里检查。`Door A` 继续使用 Prefab 的 `5`。

![Door B 的 Speed 字段加粗，覆盖值为 8](/blog-assets/unity-prefab/door-b-speed-override-8.png)

![修改 Prefab 之前，Door A 的 Speed 为 5](/blog-assets/unity-prefab/door-a-inherited-speed-5.png)

再进 Prefab Mode，把 `DemoDoor` 的默认值改成 `6` 并保存。回到场景，`Door A` 跟着变成了 `6`。

![保存 Prefab 默认值后，场景里的 Door A 继承了 Speed 6](/blog-assets/unity-prefab/door-a-inherited-speed-6.png)

接着选中 `Door B`，它自己的覆盖值应该还是 `8`。在这个实例上对 `Speed` 执行 `Revert` 后，它会重新使用 Prefab 现在的 `6`。

脚本里也可以用 `prefab` 和 `instance` 两个变量，把原始资源和刚创建的副本分开。

```csharp
GameObject instance = Instantiate(prefab, spawnPoint.position, spawnPoint.rotation);
instance.name = "RuntimeDoor";
```

如果改动没有落在预期的位置，先看当前是否在 Play、选中的对象是否是 Prefab 实例，以及被改字段有没有覆盖。这个检查通常比反复复制 Prefab 更快。
