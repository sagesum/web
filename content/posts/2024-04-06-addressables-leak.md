---
title: Addressables 内存不降，是因为句柄没有释放（下篇）
date: 2026-09-19 22:20
tags: unity, perf
---

**Addressables 内存排查下篇** · [上篇：检查句柄和资源依赖](/blog/p58)

场景资源改成 Addressables 远程加载后，切了五次场景，内存涨到 1.2G，之后一直没降。重启时内存降下来了，再切几次场景又开始涨。

Profiler 的 Memory 面板显示，这些资源还在内存里，而且仍然有人引用它们。排查时要找的是哪条路径还持有引用，尤其是本该在退出场景时结束的那条。

## 句柄不是资源

问题出在 `AsyncOperationHandle` 上。`LoadAssetAsync<T>` 返回的不是资源本身，是一个句柄：

```csharp
AsyncOperationHandle<GameObject> handle = Addressables.LoadAssetAsync<GameObject>("Boss");
await handle.Task;
GameObject prefab = handle.Result;
```

这个句柄内部维护着一条引用计数。每次 `LoadAssetAsync` 同一个 key，计数加一；每次 `Release`，计数减一。减到零，资源才真正卸载。

这套设计和引用计数式 GC 是同一个思路，好处是多个系统同时用同一份资源时不会互相踩，坏处也很明显：**它不会帮你判断这段代码还会不会用到资源**。计数没归零，资源就一直在，哪怕加载它的那个 UI 面板已经销毁了半小时。

我在代码里找到了三条有问题的路径。

```csharp
public async Task<GameObject> LoadPrefab(string key)
{
    var handle = Addressables.LoadAssetAsync<GameObject>(key);
    var prefab = await handle.Task;
    if (prefab == null)
    {
        return null;                 // 分支一：直接 return，没 Release
    }
    Addressables.Release(handle);
    return prefab;                   // 分支二：Release 了，但返回的 prefab 已经无效
}
```

加载失败时直接 `return null`，失败句柄没有释放，计数还留在 1。重试如果接着失败，每次都会再留下一个未释放的句柄。

第二，成功了却立刻 `Release`，等于把资源卸载掉，然后返回一个已经被销毁的引用。用起来报 `MissingReferenceException`，而且报在调用方，看日志的人会以为是调用方的问题。

异步过程抛异常时，`await` 之后的代码会被跳过，写在那里的 `Release` 也就不会执行。

## 收口：一个方法管住所有出口

我把资源加载集中到一处，让调用方拿到的对象有明确的释放入口。这样找释放逻辑时，不用把每个调用点都翻一遍。

```csharp
public sealed class AssetLease<T> : IDisposable where T : UnityEngine.Object
{
    private AsyncOperationHandle<T> handle;
    public T Asset { get; private set; }

    public AssetLease(AsyncOperationHandle<T> h, T asset)
    {
        handle = h;
        Asset = asset;
    }

    public void Dispose()
    {
        if (handle.IsValid())
        {
            Addressables.Release(handle);
        }
    }
}

public async Task<AssetLease<T>> LoadAsync<T>(string key) where T : UnityEngine.Object
{
    var handle = Addressables.LoadAssetAsync<T>(key);
    try
    {
        var asset = await handle.Task;
        if (asset == null)
        {
            throw new InvalidOperationException($"资源加载失败：{key}");
        }
        return new AssetLease<T>(handle, asset);
    }
    catch
    {
        // 失败和异常两条路都从这里走，只有这一处需要 Release
        if (handle.IsValid()) Addressables.Release(handle);
        throw;
    }
}
```

调用方拿到的 `AssetLease<T>` 实现了 `IDisposable`，写法变成：

```csharp
using (var lease = await loader.LoadAsync<Texture2D>("ui/icon"))
{
    image.texture = lease.Asset;
}
```

用 `using` 保证无论从哪条路径退出，`Dispose` 都会执行。如果生命周期比一个代码块长（比如整个面板存活期间都要用），就把 lease 存成字段，在 `OnDestroy` 里 `Dispose`。

这样改完之后，"忘记 Release"这件事在语法层面就变得别扭了——你得主动忽略一个 `IDisposable`，IDE 还会给你标黄。

## InstantiateAsync 是另一条路径

另一处漏释放出现在销毁实例时：

```csharp
var handle = Addressables.InstantiateAsync(key);
var instance = await handle.Task;
Destroy(instance);              // 只是销毁了 GameObject
```

`Destroy` 只销毁实例，不释放句柄。这个实例是从 Addressables 的实例池里来的，句柄还记着它，资源也还挂在引用上。正确做法是：

```csharp
Addressables.ReleaseInstance(instance);
```

或者如果你确实想用 `Destroy`，就要在 `OnDestroy` 里补一次对应的 `Release`。混用这两套清理方式是最容易出错的地方，我的做法是统一规定：**Addressables 实例化出来的对象，一律用 `ReleaseInstance`，代码里禁止对它调 `Destroy`。**

顺带说，`InstantiateAsync` 还有个坑：它默认会把实例挂到一个隐藏的父节点下，如果你自己的对象池也管着这个实例，回收时容易重复释放。这种情况下建议用 `InstantiateAsync(key, parent, false)` 显式指定父节点，或者干脆加载 prefab 之后自己 `Instantiate`，把实例管理权完全收回来。

## 怎么确认真的没泄漏

Profiler 能看到内存没降，接下来要定位哪次加载没有配对释放。我是这样查的：

**连续进出同一个场景二十次，盯住单个资源的引用计数。**

具体操作是在 Memory 面板里选 `Detailed` 模式，记下某个典型资源（比如那张 2048 的场景贴图）的 `Ref Count`。进场景，退场景，再进，再退。正常情况下这个数字应该稳定在某一个值上循环；只要它每轮涨一，就说明有一处没配对。

这个方法的好处是不需要猜，也不需要读懂整条调用链，二十次循环就能把问题区间缩到"某一次操作"。坏处是慢——但比盯着一堆火焰图猜快得多。

如果嫌手动太累，可以临时加一段计数：

```csharp
#if UNITY_EDITOR
[RuntimeInitializeOnLoadMethod]
static void Watch()
{
    var go = new GameObject("AssetWatcher");
    Object.DontDestroyOnLoad(go);
    go.AddComponent<AssetWatcher>();   // 内部定时统计 Addressables 句柄数
}
#endif
```

`Addressables` 内部有 `ResourceManager` 的计数器可以反射读出来，或者更简单的办法是统计自己封装的 `AssetLease` 实例数量，未 `Dispose` 的数量应该在稳定区间内波动。

## 一份检查清单

- 所有 `LoadAssetAsync` 都有配对的 `Release`，包括失败和异常分支
- 不要把"加载成功"和"释放句柄"写在同一段流程里，那等于加载完就卸载
- 需要长期持有的资源，用 `IDisposable` 封装，在 `OnDestroy` 里释放
- `InstantiateAsync` 出来的实例用 `ReleaseInstance`，不要混用 `Destroy`
- 对象池回收 Addressables 实例时，特别注意重复释放
- 切场景前后对比单个资源的 `Ref Count`，涨就是漏

现在查 Addressables 内存，我先找加载返回的句柄，再找使用结束时调用的释放方法。少了这一步，Addressables 仍会把资源算作在用。把加载和释放收在同一个封装里，也方便对照。
