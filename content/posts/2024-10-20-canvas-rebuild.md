---
title: UI 里改一个数字，为什么整块 Canvas 都在重建
date: 2025-05-24 19:25
tags: unity, perf
---

战斗界面的背景、血条、技能图标和伤害飘字都放在同一个 Canvas 里。伤害数字每帧都要刷新，旧记录里的 `Canvas.BuildBatch` 却花了 4 毫秒。想知道静态图标为什么也被牵连，得先分开看这次文字改动触发了哪些布局、图形和批次更新。

## 文本几何、布局和 Canvas 批次

文本变化可能让自己的图形几何变脏。如果宽度还由布局组件参与计算，改动也可能沿父级布局传播。Canvas 批次工作则是把所属 UI 元素按渲染条件组织起来。某个 Graphic 变化后，静态元素可以参与重新组织批次，单个静态 Graphic 是否重新生成几何要看它有没有变脏。对照 Profiler 样本，分别确认慢在布局、图形更新，还是构建批次。[Unity UI 性能优化指南](https://unity.com/how-to/unity-ui-optimization-tips)

## 按更新频率拆 Canvas

可以先把高频更新的血量、倒计时或飘字放到子 Canvas，背景和装饰留在父 Canvas，再检查两组之间是否仍有布局依赖。需要独立排序的弹窗也可以单独考虑。旧记录里，拆分后 `Canvas.BuildBatch` 从 4 毫秒降到 1.2 毫秒，这两个值对应当时的战斗界面。

复测时固定设备、分辨率、材质、元素数量和数字更新频率。第一轮用一个 Canvas，第二轮只改 Canvas 分组。看布局、批次和整帧各花多少时间，再用 Frame Debugger 查绘制事件有没有变化。Canvas 边界会分隔批次，拆开后有可能多一些绘制事件。能否节省帧时间，以这组对照为准。[Draw Call 与合批入门](/blog/p70)

## 先检查文本究竟更新了几次

倒计时显示整数秒时，文本没必要每帧重新赋值。血量可以在值改变时通知视图，初次绑定时同步一次当前值。在 TMP 中可使用 `SetText` 的格式化重载，再用 Profiler 检查该路径的实际分配。

```csharp
using TMPro;
using UnityEngine;

public sealed class HpDisplay : MonoBehaviour
{
    [SerializeField] private TMP_Text hpText;

    public void Render(int hp)
    {
        hpText.SetText("HP {0}", hp);
    }
}
```

如果数字所在的 `HorizontalLayoutGroup` 或 `ContentSizeFitter` 随文本宽度变化，先试试固定显示区宽度，再测一次布局样本。用 `CanvasGroup.alpha` 隐藏时，元素仍在布局中，交互状态也要另外处理。列表项真的需要腾出空间时，用布局能识别的方式停用或移除该项，并把相应的布局成本算进去。

我现在会先让文本只在数值变化时更新，再用同一场景测一次 Canvas 拆分。看见 Draw Call 数字变了，下一步是查它来自哪些渲染事件，以及帧时间有没有一起变好。[UI 的 CPU 与 GPU 开销](/blog/p55)
