---
title: Job System 不是万能加速器
date: 2026-06-27 22:15
tags: unity, perf
---

两千个敌人每帧都要算路径。我把原来的 `for` 循环换成 `IJobParallelFor`，想测测把计算分给多个核心能省多少时间。

改完之后帧率从 58 掉到 55。

把计算分给多个线程也要付出开销，只有工作量够大，分摊掉的计算时间才可能盖过这部分开销。

## 调度不是免费的

一个 Job 从提交到结果可用，中间有几笔固定开销：

- **数据拷贝**：主线程的数据要传到 worker 线程能访问的内存，`NativeArray` 的分配和填充都算在这里
- **依赖同步**：Job 之间的 `JobHandle` 依赖要由调度器解析，即使只有一条链
- **主线程等待**：`Complete()` 时主线程必须空转等 worker 完成，这段时间主线程什么也做不了

两千个元素的寻路计算，单个元素大概几十次算术运算，加起来可能就零点几毫秒。而上面这三项开销，在移动设备上一次完整的调度往返轻松吃掉一毫秒以上。

结果就是：计算省下来的时间，还不够付调度的手续费。

## 门槛在哪

按我的实测，纯数学运算量（加减乘除、三角、归一化这类）要达到**几万个元素**这个量级，Job 的并行收益才开始明显超过调度开销。桌面平台门槛低一些，移动端高一些，因为小核的性能和调度延迟都更差。

更重要的是"纯数学"这个限定。如果每个元素的计算里夹着一次对象访问、一次字典查找、一次字符串操作，那并行带来的收益会被这些操作吃掉——它们要么根本不能在 Job 里做，要么会强制你退出 Burst 优化。

我在两千个敌人的例子里犯的错是：**先改了架构，再去感谢性能**。正确顺序是先看 Profiler，确认瓶颈真的在 CPU 计算上，再决定要不要 Job。

## 三条硬限制

这三条不是"建议"，是编译器层面的硬约束。

**第一，Job 里碰不到 `UnityEngine.Object`。**

`Transform`、`GameObject`、`Material`、`ScriptableObject`，全部不行。Job 只能访问值类型和 `NativeArray`/`NativeList` 这类非托管容器。

这意味着"在 Job 里直接改敌人位置"这件事做不到。正确流程是：主线程把需要的数据（位置、速度、目标点）拷进 `NativeArray` → Job 计算 → 主线程把结果写回 `Transform`。

```csharp
[BurstCompile]
struct SteerJob : IJobParallelFor
{
    [ReadOnly] public NativeArray<float3> positions;
    [ReadOnly] public NativeArray<float3> targets;
    public NativeArray<float3> results;      // 输出不能是 ReadOnly

    public void Execute(int i)
    {
        float3 delta = targets[i] - positions[i];
        results[i] = math.normalize(delta) * 5f;    // 纯数学
    }
}
```

主线程那一侧：

```csharp
private NativeArray<float3> positions;
private NativeArray<float3> targets;
private NativeArray<float3> results;

private void Update()
{
    // 填充输入
    for (int i = 0; i < count; i++)
    {
        positions[i] = agents[i].position;      // 主线程读 Transform
        targets[i] = agents[i].target;
    }

    var job = new SteerJob { positions = positions, targets = targets, results = results };
    var handle = job.Schedule(count, 64);
    handle.Complete();

    // 写回
    for (int i = 0; i < count; i++)
    {
        agents[i].position = results[i];        // 主线程写 Transform
    }
}
```

注意那两个 `for` 循环：**它们本身就在主线程上，而且是串行的**。如果这部分拷贝的成本和计算成本相当，Job 省下来的时间会被完全抵消。

**第二，Burst 只认 unmanaged 结构体。**

`[BurstCompile]` 能把 Job 编译成高度优化的机器码，但它的要求很严：结构体里不能有引用类型字段，不能用 `class`，不能用 `List<T>`，不能有托管数组。

一次不小心的 `string` 字段，整个 Job 就静默退化成普通 C# 编译——不报错，只是没有加速。判断有没有真的走上 Burst，看 Burst Inspector 或者看 Profiler 里那个 Job 的耗时，退化后通常慢三到五倍。

**第三，`NativeArray` 必须手动释放。**

它分配在非托管内存里，GC 管不到。忘了 `Dispose()` 就是泄漏，而且 Unity 的泄漏提示非常不友好——它不会在泄漏发生的时刻告诉你，而是等到下次分配同样尺寸时抛一句"你之前分配的某个 NativeArray 没释放"，堆栈指向分配点，但那时已经过去几百帧了。

```csharp
private void OnDestroy()
{
    if (positions.IsCreated) positions.Dispose();
    if (targets.IsCreated) targets.Dispose();
    if (results.IsCreated) results.Dispose();
}
```

`IsCreated` 这个检查不能省。默认构造的 `NativeArray` 调用 `Dispose` 会抛异常，而 `OnDestroy` 可能在分配之前就被调用（对象创建后立刻销毁）。

## 什么时候明确不该用

**瓶颈在 Draw Call 上。** 这是最常见的误判。帧率低，但 Profiler 里 `Gfx.WaitForPresent` 占大头，说明 GPU 或提交阶段才是瓶颈，把 CPU 计算挪到多核一点用都没有，反而因为多了同步点让提交更碎。

**瓶颈在 GC 上。** `GC.Alloc` 每帧几 MB，卡顿来自 GC 回收而不是计算。这时候该做的是对象池、避免装箱、复用集合，Job 帮不上忙。

**数据量小。** 前面说的门槛。判断方法很直接：把那段计算单独写个 Stopwatch 计时，如果单帧耗时低于 0.5 毫秒，几乎不可能从 Job 里赚回来。

**逻辑有强顺序依赖。** 比如每个敌人的状态依赖上一个敌人的结果（链式传播、波次推进），这种天然串行的逻辑塞进 `IJobParallelFor` 只会得到错误结果。强行并行需要改成两阶段或多轮迭代，复杂度远超收益。

## Job 真正合适的地方

用对了的场景长这样：

- 大规模粒子/草地的位置更新（几万个顶点，纯浮点运算）
- 网格重建（程序化地形、体素）
- 大量射线的批量检测（`RaycastCommand` 一次提交几千条）
- 音频采样、图像处理这类天然可并行的数组运算
- 路径预计算（不在主线程帧内，可以接受延迟）

共同点是：**数据是扁平的数组，运算是纯数学，结果可以批量写回。**

## 检查清单

- 先用 Profiler 确认瓶颈在 CPU 计算，再考虑 Job
- 单帧计算耗时低于 0.5ms 的，不要上 Job
- 输入输出全部用 `NativeArray`，不要试图在 Job 里访问 `Transform`
- 确认 `[BurstCompile]` 真的生效（看 Burst Inspector，别假设）
- 每个 `NativeArray` 都有配对的 `Dispose`，且用 `IsCreated` 保护
- 评估主线程的拷贝成本，如果拷贝比计算还贵，Job 没有意义

后来我把那段寻路逻辑改回了普通 `for` 循环，但做了一件更有用的事：把每个敌人的寻路结果缓存起来，改成每三帧更新一次。帧率回到了 62。

当时花时间的是同一条路径反复计算。缓存结果之后，才有必要看看剩下的计算还有多少，值得不值得用 Job System。
