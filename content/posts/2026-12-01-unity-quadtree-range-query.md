---
title: 怎么用四叉树查鼠标附近的物体？
date: 2026-12-01
tags: unity, algo
---

在 Unity 里做鼠标选择功能时，可以先把鼠标附近的物体高亮，让玩家看到哪些对象在选择范围内。这个演示在 2D 场景里随机放 `50` 个物体，再以鼠标在场景里的位置为中心画一个方框。方框的宽和高都是 `6` 个 Unity 单位，物体的中心点落在框里时就会变红。

每次查询都可以把 `50` 个物体检查一遍。四叉树会先把场景划成小块。查询时，只要方框没碰到某一块，那一块里的物体就可以一起跳过。

## 插入时怎么分成四块

根节点是一个覆盖场景的矩形。节点先存 `4` 个点。第 5 个点进来时，如果还能往下分，就沿中心线切成四块，再把已经存下的点分到子节点。点压在竖线就归右边，压在横线就归上边，每个点只走一个分支。

树里存的是物体**插入时的世界坐标 XY**。贴图伸进框里时，中心点只要还在框外，物体就不会变红。要查碰撞体或包围盒，就得在索引和查询时都考虑物体占的范围。[Unity Rect.Contains](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Rect.Contains.html)

## 查询时怎么跳过整片区域

查询从根节点开始。节点矩形和查询框不相交，就跳过整个分支。碰到了就继续查子节点，直到叶子。比如查询框只碰到叶子的一角，叶子里仍可能有点落在框外，所以这几项要逐个检查。[Unity Rect.Overlaps](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Rect.Overlaps.html)

## 一个可以接进现有演示的实现

示例沿用项目里 `Quadtree` 的矩形分区，并限制了树的深度。几个点坐标重合时，它们会一路落在同一个分支。到了最深一层，叶子直接收下这些点。查询时传入一个结果列表，每次查之前清空它即可。

```csharp
using System.Collections.Generic;
using UnityEngine;

public sealed class PointQuadtree
{
    private const int Capacity = 4;
    private readonly Rect bounds;
    private readonly int depthLeft;
    private readonly List<(Vector2 point, GameObject item)> entries = new();
    private PointQuadtree[] children;

    public PointQuadtree(Rect bounds, int maxDepth = 8)
    {
        this.bounds = bounds;
        depthLeft = Mathf.Max(0, maxDepth);
    }

    public bool Insert(Vector2 point, GameObject item)
    {
        if (!bounds.Contains(point))
            return false;

        InsertInside(point, item);
        return true;
    }

    private void InsertInside(Vector2 point, GameObject item)
    {
        if (children == null && (entries.Count < Capacity || depthLeft == 0))
        {
            entries.Add((point, item));
            return;
        }

        if (children == null)
            Split();

        ChildFor(point).InsertInside(point, item);
    }

    private void Split()
    {
        Vector2 min = bounds.min, mid = bounds.center, max = bounds.max;
        children = new[]
        {
            new PointQuadtree(Rect.MinMaxRect(min.x, min.y, mid.x, mid.y), depthLeft - 1),
            new PointQuadtree(Rect.MinMaxRect(mid.x, min.y, max.x, mid.y), depthLeft - 1),
            new PointQuadtree(Rect.MinMaxRect(min.x, mid.y, mid.x, max.y), depthLeft - 1),
            new PointQuadtree(Rect.MinMaxRect(mid.x, mid.y, max.x, max.y), depthLeft - 1)
        };

        foreach (var entry in entries)
            ChildFor(entry.point).InsertInside(entry.point, entry.item);
        entries.Clear();
    }

    private PointQuadtree ChildFor(Vector2 point)
    {
        Vector2 mid = bounds.center;
        int column = point.x >= mid.x ? 1 : 0;
        int row = point.y >= mid.y ? 2 : 0;
        return children[row + column];
    }

    public void Query(Rect area, List<GameObject> results)
    {
        if (!bounds.Overlaps(area))
            return;

        foreach (var entry in entries)
        {
            if (area.Contains(entry.point))
                results.Add(entry.item);
        }

        if (children != null)
        {
            foreach (var child in children)
                child.Query(area, results);
        }
    }
}
```

接到 `QuadtreeTest` 时，先把物体的位置插进树里，再以鼠标的世界坐标为中心画一个 `6 × 6` 的查询框。每次查完，就遍历结果列表，把命中的 `SpriteRenderer` 改成红色。鼠标移动只会改变查询框，树可以继续用。物体移动后，才需要更新树里的位置。

## 怎么知道这棵树值得用

固定一组点和几个查询框，分别用四叉树和全量扫描查一遍，比较两边找出来的物体。记得放几个点在分区中心线和查询框边缘，再把多个点叠在同一处，看看树能不能在深度上限停下来。

原演示每帧都找一遍带 `Dynamic` 标签的物体、重建树并重置颜色。这些开销都算在整帧耗时里。比较查询速度时，我会用同一批物体测两遍，并把建树和查询分开计时。一遍让物体留在原地，连续查几次。另一遍每帧移动物体，查之前先更新索引。如果查得少，或者每次都得重建四叉树，直接遍历可能更省。
