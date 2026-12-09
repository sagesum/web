---
title: Draw Call 和合批是什么？怎么用 Frame Debugger 看出来？
date: 2025-05-10 20:00
tags: unity, render, perf
---

怎么知道两个 UI 图标是一起提交绘制，还是分开提交的？可以做个对照。在同一个 Canvas 下放两个图标，给其中一个换材质，再开 Frame Debugger 看。Game 视图里的两个图标可能几乎没变，绘制时分成了几个批次却可能已经不同。

## 一帧是怎么提交的

Draw Call 是渲染系统提交的一次绘制命令。一个对象可以因为子网格、不同 Pass 或其他渲染步骤产生多个绘制事件。合批则是在满足条件时一起处理一组绘制工作。UGUI 的批次有 Canvas 边界，还要考虑材质、纹理和绘制顺序。[Unity UI 性能优化指南](https://unity.com/how-to/unity-ui-optimization-tips)

不同技术省下的工作不同。GPU Instancing 可以在满足条件时用一次绘制处理同一网格和材质的多个实例。URP 的 SRP Batcher 主要减少同一 Shader Variant 下准备和提交绘制的 CPU 成本，一组 SRP Batch 仍然可以包含多个 Draw Call。[URP SRP Batcher](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/reduce-draw-calls-urp/srpbatcher/srpbatcher)

## 做一次对照

1. 新建一个 Canvas，放两个 `Image`。先让它们用同一个 Sprite 和默认 UI 材质，保留原来的位置及层级。
2. 打开 `Window → Analysis → Frame Debugger` 并启用。沿相机或 UI 的事件列表展开到这两个图标。逐步点击，确认每个事件实际画出了哪些内容。
3. 只给其中一个 Image 换材质，重新在同一画面抓一帧，记录两个图标对应的绘制事件是否分开。如果看不到变化，先核对选到的是 UI 事件以及改过的 Image。
4. 再回 Profiler，用同一设备和场景看 CPU 渲染提交、GPU 耗时和帧时间。Frame Debugger 用来读事件，常态的帧时间从正常运行时取样。[Unity Frame Debugger](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/profile-rendering/frame-debugger/debug)

排查时我先找「哪些对象在什么时候被画」，再看多出来的批次是否对应材质变化、图层顺序或 Canvas 边界。碰到每帧修改 UI 的情况，还要另外查 Canvas 构建批次的 CPU 成本。[Canvas 重建](/blog/p10) · [UI 的 CPU 与 GPU 开销](/blog/p55)
