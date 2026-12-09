---
title: 同样是 UI 卡顿，怎么区分 CPU 重建和 GPU 绘制开销？
date: 2025-06-21 20:00
tags: unity, perf
---

同一个 UI 面板可能在打开时卡一下，也可能打开以后一直掉帧。前一种先在打开那一帧查对象创建、布局和 Canvas 更新。后一种要检查有没有每帧重建，或者透明元素是不是叠了多层。排查时把两种情况分开采样，每次只改一个条件。

## CPU 侧看每次更新做了多少工作

在 CPU Timeline 对照打开面板的峰值帧和稳定帧，检查脚本更新、布局、Graphic 重建与 Canvas 批次相关样本。保持画面显示一致，临时冻结高频的计数刷新。如果 CPU 上的 UI 样本和慢帧一起回落，就接着查文本多久改一次、布局更新影响了谁，以及经常变的元素和谁共用 Canvas。[Unity CPU Usage Profiler](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/profiler/visualizing-data/cpu/cpu) · [Unity UI 优化指南](https://unity.com/how-to/unity-ui-optimization-tips)

## GPU 侧看屏幕上的像素被画了几次

对于已经静止的界面，保持刷新逻辑与分辨率不变，尝试移除一层整屏半透明遮罩。相同屏幕区域反复混合时可能产生 Overdraw，画得越多，像素处理成本可能越高。在目标设备和支持的图形环境上对照 GPU 帧耗时，并用帧调试器核对绘制顺序和重复区域。如果另外改变分辨率，记得场景里的其他绘制也会受影响。帧调试器适合看绘制内容，耗时结论仍来自采样和对照。[Unity Frame Debugger](https://docs.unity3d.com/6000.0/Documentation/Manual/FrameDebugger.html)

修改完成后分别记录 CPU 与 GPU 数据。拆 Canvas 可能降低重建范围，也可能改变批次。减少透明覆盖主要瞄准绘制开销。把两个数字一起看，能判断瓶颈是否真的缓解，以及有没有转移到另一侧。

想先看清画面里的绘制事件，可以用两个 UI 图标做一次对照。[Draw Call 与合批入门](/blog/p70)
