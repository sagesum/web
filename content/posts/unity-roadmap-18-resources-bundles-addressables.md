---
title: 从 Resources 到 AssetBundle，再到 Addressables，各解决什么问题？
date: 2025-09-20 20:00
tags: unity, arch
---

点开背包时，游戏要先取得 `InventoryPanel` Prefab，再创建面板实例。假设背包和商店还共用一张图集。无论用 Resources、AssetBundle 还是 Addressables，玩家都能打开背包。要比较的是构建时资源放在哪、运行时怎么找、共用的图集怎么加载，以及用完后谁释放。

## Resources：随应用交付，按目录内路径取

把 Prefab 放进 `Assets/Resources/UI/InventoryPanel.prefab`。构建 Player 时，Unity 会收集 `Resources` 中的资源，包括相关依赖，即使代码目前没有用到目录里的某个资源。进入游戏后再按路径取面板，路径从 `Resources` 下一级开始，省掉扩展名。

```csharp
var prefab = Resources.Load<GameObject>("UI/InventoryPanel");
```

这一步拿到的是 Prefab，调用 `Instantiate(prefab)` 后才会在场景里出现面板。图集如果只是 Prefab 的依赖，可以跟着构建进去，直接用 `Resources.Load` 找它时，仍要看它本身是否位于 `Resources` 目录中。资源进了安装包也不代表启动时已经创建面板或加载了所有资源对象。[Resources 构建与加载](https://docs.unity.com/en-us/engine/6000.0/manual/assets-and-media/assets-managing-runtime/assets-resources-system/load) · [Resources.Load](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/resources/load)

关掉背包时，可以销毁面板实例。如果商店仍在用同一张图集，或者管理器还缓存着 Prefab，销毁面板并不能回收那些仍在使用的资源。换场景等合适时机，可以用 `Resources.UnloadUnusedAssets()` 回收 Unity 判定为未使用的资源。改动这条路径交付的资源，通常要重新构建并发布 Player。[Resources.UnloadUnusedAssets](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/resources/unloadunusedassets)

## AssetBundle：资源单独打包，项目管包和依赖

把面板打进 `inventory_ui`，把背包和商店共用的图集打进 `ui_shared`。AssetBundle 是按目标平台生成的资源文件，可以随包交付，也可以由项目按需下载。包里有 Unity 构建好的资源数据，Manifest 可以提供包之间的依赖关系。

```csharp
var sharedBundle = AssetBundle.LoadFromFile(sharedPath);
var inventoryBundle = AssetBundle.LoadFromFile(inventoryPath);
var prefab = inventoryBundle.LoadAsset<GameObject>("assets/ui/inventorypanel.prefab");
```

这里假定两个本地包文件都已就绪，实际代码要先检查打开结果，再调用 `LoadAsset`。第三行使用的是包内的资源名，可以从 `GetAllAssetNames()` 核对。前两行打开包，第三行才读取 Prefab。共享图集在另一个包时，原生 AssetBundle API 不会替项目自动打开那个包。项目可用 `AssetBundleManifest.GetAllDependencies` 查依赖，再确保相关包都已加载。[AssetBundle.LoadFromFile](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/assetbundle/loadfromfile) · [跨包依赖](https://docs.unity.com/en-us/engine/6000.0/manual/assets-and-media/assets-managing-runtime/assetbundles-section/asset-bundles-dependencies)

关掉背包后，先结束它对实例和资源的使用。商店还使用 `ui_shared` 时，项目要继续持有共享包。到最后一个使用者退出，再按依赖顺序回收。包放在哪、什么时候下载、如何核对版本和何时卸载，都是这一层要回答的问题。[AssetBundle 卸载](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AssetBundle.Unload.html)

## Addressables：通过地址取资源，系统负责查找所在的包

给面板设一个地址，比如 `ui/inventory`，再放进 Addressables Group。组设置决定怎么打包、从本地还是远端读取；构建出的 Catalog 记录地址对应的资源位置。常见的打包模式依然使用 AssetBundle，调用方可以按资源地址请求，由 Addressables 查找位置并加载所需的依赖。

有两种常用的配对方式，选一种之后从打开面板一直用到关闭。

| 入口 | 打开时怎么做 | 用完怎么处理 |
| --- | --- | --- |
| `LoadAssetAsync<GameObject>("ui/inventory")` | 等待句柄完成，成功后用结果 Prefab 自己 `Instantiate` | 自己销毁实例，确认不再使用后 `Addressables.Release(handle)` |
| `Addressables.InstantiateAsync("ui/inventory")` | 等待操作成功，直接拿到面板实例 | 在默认跟踪模式下用 `Addressables.ReleaseInstance(instance)` 释放实例 |

一次显式加载对应一次释放。句柄释放只说明当前使用者已经归还这份引用，商店若仍持有共享依赖，相关资源仍可能留在内存里。遇到加载失败也要处理这次操作的句柄。具体怎么确认面板关闭后有没有漏释放，可以接着看内存排查篇。[Addressables 内存管理](https://docs.unity3d.com/Packages/com.unity.addressables@1.21/manual/MemoryManagement.html) · [Addressables 句柄和依赖排查](/blog/p58)

要让玩家日后单独更新这套界面资源，仍需安排远端 Group、Catalog 和内容更新构建，并把相应文件发布到服务器。地址相同也要让已安装的 Player 能读到兼容的内容。这个过程更新的是资源，Player 里的脚本代码需要自己的发布方案。[Addressables 远端内容](https://docs.unity3d.com/Packages/com.unity.addressables@1.21/manual/remote-content-intro.html)

## 这个面板应该用哪一种？

| 项目遇到的情况 | 先考虑什么 |
| --- | --- |
| 面板跟着应用一起发，场景里已经知道要用哪个 Prefab | 先用 Inspector 直接绑引用。确实需要按路径动态取少量随包资源时，再用 Resources |
| 有现成的下载和版本管理，项目也能维护共享包的引用 | 考虑直接用 AssetBundle，由现有系统负责包和依赖 |
| 面板和活动资源越来越多，要统一地址、按需下载和管理共享依赖 | 考虑 Addressables，先给一组资源定好路径和释放责任，再扩大范围 |

我会先画一遍「打开背包 → 取得 Prefab → 创建实例 → 关闭背包」，标出每一步由谁负责。再假设商店还在用共享包，查一遍关闭背包到底归还了哪份引用。弄清调用顺序和引用关系，再决定用哪种资源方案。[构建产物到运行时实例](/blog/p56)
