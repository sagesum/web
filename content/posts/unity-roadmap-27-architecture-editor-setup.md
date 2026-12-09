---
title: 从手写注册到 Unity 编辑器配置，哪些问题可以提前发现？
date: 2026-11-21 20:00
tags: unity, arch
published: false
---

在测试配置中给同一个 Service 接口登记两个实现，再清掉接口绑定。这样场景启动时该选哪个实现，配置就说不清了。用 CatAndFishFramework 的 `ArchitectureBootstrap` 和 `ArchitectureConfig`，可以在进入 Play 前把这项选择写清楚。

## 先把架构配置接到独立的启动对象

1. 在场景根节点创建独立对象，添加 `ArchitectureBootstrap`，在 Inspector 的「架构配置」选择已有配置或点击「+ 创建配置」。
2. 在「服务列表 · Services」登记需要启动的服务类型，在「数据列表 · Models」检查 Model。声明了 `[Inject]` 的依赖可能被编辑器补齐；无法解析或存在歧义时，查看检查结果。多个服务候选时，在「Service 接口绑定」核对选中的实现。
3. 看到「检查通过」后，展开「初始化顺序」，查看计划中的类型顺序。进入 Play 后再看启动日志，并在 `CatAndFish → 框架 → Model 数据查看器` 检查已登记 Model 的运行状态。[CatAndFishFramework 编辑器配置](/framework#editor)

## 把配置验证和运行时验证分开

配置通过表示当前清单可以生成装配计划。这里按配置登记类型，实际构造和 `OnInit()` 要在 Play 时执行。也要确认当前场景中选用的是哪份配置，切换场景后已有架构和重复启动器的行为是否符合预期。

我会在编辑模式先查接口绑定到了哪个实现，以及初始化按什么顺序执行。进入 Play 后做一次实际操作，核对 Model 里的数据有没有按规则变化。前一项出错就查装配计划，后一项出错再查服务运行时的逻辑。
