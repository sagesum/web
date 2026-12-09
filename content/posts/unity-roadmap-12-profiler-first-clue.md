---
title: 游戏卡顿时先看哪里？用 Profiler 找到第一条线索
date: 2025-02-15 20:00
tags: unity, perf
---

打开背包只顿一下，就在 Profiler 里找打开背包的那一帧。大量单位进场后一直掉帧，就截取一段持续掉帧的区间。平均帧率容易把单次卡顿掩盖掉。

## 留下一份可以复测的基线

固定设备、场景、品质设置和触发动作。尽量连目标设备上的 Development Build 采集，编辑器中的数值可以辅助定位。Windows 开发机稳定只代表这台机器上的结果。首次采集先用普通 Profiler，缩小到可疑方法之后，再决定是否需要更细的标记或深度采样。[Unity 应用 Profiling](https://docs.unity3d.com/2022.2/Documentation/Manual/profiler-profiling-applications.html)

## 先选慢帧，再问时间花在哪里

在 CPU Usage 的 Timeline 找到慢帧，比较它和相邻正常帧。Timeline 可以同时看线程和等待，Hierarchy 适合在选定线程内追调用层级。看到一个父级样本时间很长，继续拆它的子样本和自身开销。

- 脚本或主线程工作变长，追到具体方法和触发次数。
- CPU 主要在等待，结合渲染线程、GPU 采样和帧率限制判断在等谁。
- 峰值跟加载、切场景或生成大量物体同一时刻出现，先把那个操作独立出来复现。[CPU Usage Profiler](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/profiler/visualizing-data/cpu/cpu)

验证时只改一个因素。比如暂时禁止背包图标刷新，如果峰值缩短，再继续查刷新次数、布局和绘制。把两次采样的条件和帧耗时记下来，用同一条件下的基线判断究竟是哪一段变快了。
