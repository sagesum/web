---
title: 程序集怎么拆？从依赖方向和编译时间判断边界
date: 2026-11-23 20:00
tags: unity, arch, perf
---

在 Unity 项目里，改一处界面文案，有时连很少修改的基础规则也要跟着重编。只改视图脚本里的 1 行显示文案，看看哪些程序集跟着重编。如果界面和基础规则在同一个程序集，这次改动就会重编整个程序集。用 `.asmdef` 拆分之前，先记下当前的依赖方向和这次触发的编译范围。[Unity 程序集引用文档](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/script-compilation/assembly-definition-files/assembly-definitions-referencing)

## 先画出允许的方向

例如 `Gameplay` 可以依赖通用的 `Core`，`Presentation` 可以调用 `Gameplay` 提供的操作，编辑器工具引用需要检查的运行时代码。箭头表示引用方向：

```text
Presentation → Gameplay → Core
Tools.Editor → Gameplay
```

如果 `Core` 又引用具体的 `Presentation`，图里的箭头就绕回来了。先决定依赖该通过哪个接口或组合入口连上。程序集划得太碎，会增加声明、测试和维护成本，稳定地隔离高频改动处往往更有价值。

## 用固定改动测编辑反馈时间

选择一条真实编辑路径，例如修改视图脚本的一行常量。记下拆分前后触发了哪些程序集编译。分开记录编译和编译后的重载耗时，因为缩小编译范围后，等待也可能主要落在重载。用同一机器和项目设置多次对照，再检查编辑器代码是否仍只在编辑器使用、构建和必要测试是否正常。

我会先隔离改得最频繁、依赖方向又清楚的那一块。拆完如果等待仍主要花在重载，就先查重载这段，没必要为了缩短时间继续拆小程序集。
