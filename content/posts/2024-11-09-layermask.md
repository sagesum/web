---
title: LayerMask 传错了，射线检测为什么打不中？（下篇）
date: 2024-11-09 21:05
tags: unity, csharp
---

**LayerMask 下篇** · [上篇：层编号和掩码的区别](/blog/p48)

假设你在做鼠标点击地面的功能，需要从相机发一条射线，找到鼠标点中的地面位置。为了让射线只检测地面，下面的代码把地面层传给了物理查询。

```csharp
if (Physics.Raycast(ray, out hit, 100f, LayerMask.NameToLayer("Ground")))
```

实际点下去，射线却越过地板打到了背后的墙。射线方向、相机设置和碰撞体尺寸都核对过，问题出在传进去的层参数。

问题在最后一个参数。`LayerMask.NameToLayer("Ground")` 返回的是**层的索引**，而 `Raycast` 要的是**位掩码**。这两个东西在数值上完全不同。

## 索引和掩码的区别

Unity 有 32 个层，编号 0 到 31。假设 `Ground` 是第 8 层：

- `LayerMask.NameToLayer("Ground")` 返回 `8` —— 这是"第几号层"
- 第 8 层对应的掩码是 `1 << 8`，等于 `256` —— 这是"哪些层参与检测"

掩码是二进制位图。32 个层对应 32 个 bit，某一位是 1 就表示"这一层要检测"：

```
第 0 层：0000...0001  = 1
第 1 层：0000...0010  = 2
第 8 层：0001...0000  = 256   ← 1 在第 8 位上
```

传 `8` 进去，等于告诉物理系统"只检测第 3 层"（因为 8 的二进制是 `1000`，只有第 3 位是 1）。而 Ground 在第 8 层，永远不会被检测到——所以射线穿过它。

传错掩码不会报错。物理系统会照着这个非零值检测，结果是查了错误的层。传 `0` 时，所有层都不会被检测，反而更容易发现问题。

## 两种正确写法

**第一种，移一位：**

```csharp
int groundMask = 1 << LayerMask.NameToLayer("Ground");
Physics.Raycast(ray, out hit, 100f, groundMask);
```

`1 << 8` 把 1 左移 8 位，得到 256。这是最直白的写法，你能清楚看到"移位"这个动作。

**第二种，直接用 `GetMask`：**

```csharp
int mask = LayerMask.GetMask("Ground", "Wall");
Physics.Raycast(ray, out hit, 100f, mask);
```

`GetMask` 接受多个层名，内部做移位和按位或，返回合成后的掩码。多层的场景下这个写法明显更可读，而且不用手写 `|`。

## 位运算的常见组合

掩码既然是位图，就能用位运算组合：

```csharp
// 检测地面和墙壁（并集）
int mask = LayerMask.GetMask("Ground", "Wall");

// 所有层除了 UI（取反）
int allButUI = ~(1 << LayerMask.NameToLayer("UI"));

// 只要玩家和敌人（交集通常没意义，这里演示 &）
int both = (1 << LayerMask.NameToLayer("Player")) | (1 << LayerMask.NameToLayer("Enemy"));
```

注意 `~` 取反之后高位全是 1，包含了 Unity 内部保留的层。大多数情况下没问题，但如果发现射线打到了不该打的东西，先检查是不是 `~` 用多了。

## Inspector 里暴露要用 LayerMask 类型

```csharp
// 错误：Inspector 里是一个让你填 0~31 的数字框
public int groundLayer;

// 正确：Inspector 里是一个下拉多选，勾哪些层就是哪些层
public LayerMask groundLayer;
```

`LayerMask` 类型在 Inspector 里渲染成层级多选框，勾选的结果直接就是掩码值。用 `int` 的话，策划或者美术看到"Ground 是 8"很自然会填 8，然后踩同一个坑。

`LayerMask` 有个隐式转换，可以直接当 `int` 传给 `Raycast`：

```csharp
public LayerMask groundLayer;                    // 序列化字段
Physics.Raycast(ray, out hit, 100f, groundLayer); // 直接用，不用 .value
```

需要取数值时用 `groundLayer.value`。

## 另一个容易混的语义

`Physics.Raycast` 的 `layerMask` 语义是"**只检测这些层**"，不是"忽略这些层"。

而 `GetComponentInChildren(bool includeInactive)` 那个 bool 是"是否包含未激活的对象"，是完全不同的东西。两个 API 都在最后一两个参数位置放了一个"过滤相关的值"，看代码的时候容易扫过去以为是一回事。

我记得有一次把 `~mask` 当成了"排除"，结果射线行为完全反过来——本来想只打地面，写成了"除了地面全都打"，表现得像是射线穿过了地面。

## 统一收口

现在项目里所有层掩码都放在一个静态类里，业务代码不出现 `1 <<` 和 `NameToLayer`：

```csharp
public static class Layers
{
    public const int Ground    = 1 << 8;
    public const int Wall      = 1 << 9;
    public const int Player    = 1 << 10;
    public const int Enemy     = 1 << 11;
    public const int Interactable = 1 << 12;

    public const int Walkable = Ground | Wall;
    public const int Targets  = Player | Enemy;
}
```

调用处变成：

```csharp
Physics.Raycast(ray, out hit, 100f, Layers.Walkable);
```

这样有三个好处：一是错了只改一处；二是名字带语义，"Walkable"比 `1 << 8 | 1 << 9` 好读；三是常量会被编译器内联，没有运行时开销。

代价是层的编号写死在代码里，跟 Project Settings 的层设置必须对齐。我的做法是在初始化时加一段自检：

```csharp
[RuntimeInitializeOnLoadMethod]
static void Verify()
{
    Debug.Assert(LayerMask.NameToLayer("Ground") == 8, "Ground 层的编号变了，同步更新 Layers");
}
```

启动时就报出层设置不匹配，比进了某个场景才发现射线穿过去更容易定位。

## 检查清单

- `Raycast` / `OverlapSphere` / `SphereCast` 的最后一个参数是位掩码，不是层索引
- 单个层用 `1 << NameToLayer(x)` 或 `GetMask(x)`，不要直接传 `NameToLayer` 的结果
- Inspector 暴露的层字段声明成 `LayerMask`，不要用 `int`
- `~mask` 是取反，会包含内部保留层，用之前想清楚
- 层掩码统一放在静态类里，不要在业务代码里现算
- 加一条启动自检，把层编号与常量对齐的错误提前暴露

以后传这种参数前，我会先看 API 要的是编号还是掩码。帧数和秒数、角度和弧度、世界坐标和屏幕坐标也一样，能传进去还得看值代表的到底是什么。
