---
title: 六边形网格的三种坐标怎么选、怎么换算？
date: 2026-11-11 20:10
tags: algo
---

做六边形地图时，除了记下格子的位置，还要能从一个格子找到它的邻居。HexGrid 模块第一天用 `(col, row)` 存格子坐标。第二天写找邻居的逻辑时，才发现这个坐标选法会影响每一次邻居查询。

正方形格子的四个邻居始终在上下左右。六边形网格用 offset 坐标时，奇数行和偶数行的邻居偏移量不同。用这种坐标，每次找邻居都得按行号的奇偶选一套偏移。

```csharp
// odd-r 布局，同样一句"往右上走"，奇数行和偶数行结果不同
var upRight = (row % 2 == 0)
    ? new Vector2Int(col, row - 1)
    : new Vector2Int(col + 1, row - 1);
```

这段代码每多一个调用点就多一份维护成本。而它本来完全没必要存在。

## 一、三种坐标，各管一件事

六边形网格常见三套坐标，不是三选一的流派问题，而是各有分工：

| 坐标 | 长相 | 适合 | 不适合 |
| --- | --- | --- | --- |
| offset | `(col, row)` | 存进数组、编辑器里画图 | 算距离、取邻居、旋转 |
| axial | `(q, r)` | 存储 + 大部分算法 | 需要 `s` 时得现算 |
| cube | `(x, y, z)` 且 `x+y+z=0` | 距离、旋转、线性插值、寻路 | 多存一个冗余分量 |

实战里的标准做法是 **存轴向，算立方**：结构体只放 `q` 和 `r`，需要第三个分量时用 `s = -q - r` 现推。少存一个字段，也永远不会出现「三个数不自洽」的脏数据。

## 二、轴向坐标的定义

以尖顶（pointy-top）六边形为例，`q` 沿右下方向增长，`r` 沿正下方向增长：

```csharp
public readonly struct Hex : IEquatable<Hex> {
    public readonly int q;
    public readonly int r;
    public int S => -q - r;   // 第三个分量不存，算出来

    public Hex(int q, int r) { this.q = q; this.r = r; }

    public bool Equals(Hex o) => q == o.q && r == o.r;
    public override int GetHashCode() => (q * 397) ^ r;
}
```

六个方向的向量是固定的，一张常量表解决所有「取邻居」：

```csharp
public static readonly Hex[] Directions = {
    new Hex(+1,  0), new Hex(+1, -1), new Hex( 0, -1),
    new Hex(-1,  0), new Hex(-1, +1), new Hex( 0, +1),
};

public Hex Neighbor(int dir)
    => new Hex(q + Directions[dir].q, r + Directions[dir].r);
```

注意这里**没有任何奇偶判断**。offset 坐标的两套分支之所以存在，是因为它在笛卡尔网格里硬塞了六边形；换成轴向坐标，邻居就是纯粹的向量加法。

## 三、距离：一行公式

立方坐标里两点的曼哈顿距离是 `|dx| + |dy| + |dz|`，但六边形每走一步在立方空间里跨了两格，所以要除以二：

```csharp
public static int Distance(Hex a, Hex b) {
    int dq = a.q - b.q;
    int dr = a.r - b.r;
    // |dq| + |dr| + |s 差|  再除以 2
    return (Math.Abs(dq) + Math.Abs(dr) + Math.Abs(dq + dr)) / 2;
}
```

`dq + dr` 就是第三个分量的差（因为 `s = -q - r`，两者相减取反，再套绝对值符号正好抵掉负号）。

这个函数是整个模块里被调用最多次的一行。它同时也是 A* 的启发函数——这一点决定了六边形网格的寻路写起来比方形网格还干净。

## 四、和屏幕像素互相转换

轴向坐标不能直接拿去 `Instantiate`，得换成世界坐标。尖顶布局下：

```csharp
public static Vector2 ToPixel(Hex h, float size) {
    float x = size * (Mathf.Sqrt(3f) * h.q + Mathf.Sqrt(3f) / 2f * h.r);
    float y = size * 1.5f * h.r;
    return new Vector2(x, y);
}
```

`size` 是外接圆半径（中心到顶点），不是边长——这两个概念在正六边形里数值相同，但和「内切圆半径」差一个 `sqrt(3)/2`，画图时最容易在这里错位。

反查（鼠标点击落到哪个格子）要先算出小数坐标，再圆整回整数格：

```csharp
public static Hex FromPixel(Vector2 p, float size) {
    float q = (Mathf.Sqrt(3f) / 3f * p.x - 1f / 3f * p.y) / size;
    float r = (2f / 3f * p.y) / size;
    return CubeRound(q, r);
}
```

`CubeRound` 里只给 `q`、`r` 取整会出错，因为补出来的第三个分量也必须满足 `x+y+z=0`。先给三个分量取整，再重新算**误差最大**的那个。

```csharp
static Hex CubeRound(float q, float r) {
    float s = -q - r;
    int rq = Mathf.RoundToInt(q);
    int rr = Mathf.RoundToInt(r);
    int rs = Mathf.RoundToInt(s);

    float dq = Mathf.Abs(rq - q);
    float dr = Mathf.Abs(rr - r);
    float ds = Mathf.Abs(rs - s);

    if (dq > dr && dq > ds)      rq = -rr - rs;
    else if (dr > ds)            rr = -rq - rs;
    return new Hex(rq, rr);
}
```

漏掉这一步的后果是：鼠标在格子边界附近点击，会选中隔壁那一格，而且只在特定角度出现，极难复现。

## 五、和 offset 坐标互转

美术给的图是二维数组，编辑器导出的也是 `(col, row)`，所以两者之间还是要有转换。odd-r 布局下：

```csharp
// offset(row 为行, 奇数行右移半格) → axial
public static Hex FromOffset(int col, int row)
    => new Hex(col - (row - (row & 1)) / 2, row);

// axial → offset
public static Vector2Int ToOffset(Hex h)
    => new Vector2Int(h.q + (h.r - (h.r & 1)) / 2, h.r);
```

`row & 1` 而不是 `row % 2`：负数取模在 C# 里会得到负数（`-3 % 2 == -1`），而按位与永远只会是 0 或 1。地图坐标出现负值是迟早的事，这个细节早点写对。

## 六、实测

同一个 40×40 的六边形地图，用 offset 写法和轴向写法各实现一遍：

| 操作 | offset 写法 | 轴向写法 |
| --- | --- | --- |
| 取六邻居 | 12 行分支 | 6 行循环 |
| 距离计算 | 需先转立方 | 一行公式 |
| 环形范围（半径 N） | 需两层偏移修正 | 三重循环，直接枚举 `q/r/s` 范围 |
| 单位移动一步 | 四份查表 | 向量加法 |

代码行数从 210 降到 96。更重要的是，**没有分支之后，边界条件的 bug 数量直接归零**。

## 结语

选哪种坐标，直接影响后面的邻居、距离这些算法要写多少个条件分支。

> 学然后知不足，教然后知困。

地图编辑器和手填表格可以继续用 offset，存取时再转换。邻居和距离这些算法用轴向坐标，就省得一路分奇偶行。

---

参考资料：[Red Blob Games · Hexagonal Grids](https://www.redblobgames.com/grids/hexagons/)（立方/轴向坐标、距离与像素转换的经典推导）
