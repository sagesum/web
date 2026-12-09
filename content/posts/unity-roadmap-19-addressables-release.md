---
title: 对象销毁后内存为什么还在？从 Addressables 句柄和依赖查起（上篇）
date: 2025-11-15 20:00
tags: unity, perf
---

**Addressables 内存排查上篇** · [下篇：检查没有释放句柄的路径](/blog/p4)

关掉预览面板后，模型已经消失，内存却没降。顺着面板关闭的代码查，分别找出模型在哪儿销毁、Addressables 的加载句柄在哪儿释放。

## 把获取和归还写成配对关系

用 `LoadAssetAsync<GameObject>` 取到 Prefab，再手动 `Instantiate`，实例由你销毁，加载操作的句柄也由你释放。通常要让加载句柄至少覆盖由它创建且仍在使用的实例生命周期。若用的是 Addressables 的 `InstantiateAsync`，跟踪实例的通常用法是 `ReleaseInstance`；选择不跟踪时，需要保留操作句柄，用对应重载释放。失败的加载操作同样要计划句柄清理。[Addressables 内存管理](https://docs.unity3d.com/Packages/com.unity.addressables@1.21/manual/MemoryManagement.html) · [Addressables.ReleaseInstance](https://docs.unity3d.com/Packages/com.unity.addressables@1.21/api/UnityEngine.AddressableAssets.Addressables.ReleaseInstance.html)

如果一个面板两次调用静态的 `Addressables.LoadAssetAsync`，需要分别登记两次获得的引用。单纯把字段设为 `null` 不会替你调用 `Release`。相反，提前释放活跃实例仍依赖的加载句柄，也可能让它使用的内容失去必要的引用。

## 用两条时间线定位

先记录面板打开、开始加载、生成实例、关闭和释放句柄的顺序。也试一次加载还没结束就关面板的情况。可以让发起加载的对象保留这一轮的句柄等到完成；若这轮面板已经失效，回调只负责释放该句柄，避免创建模型或修改重新打开的界面。每轮加载只安排一处负责释放。这样无论成功、失败还是提前关闭，都知道该去哪儿检查。

再用当前包版本提供的诊断工具检查引用与包依赖。以 Addressables 1.21 的 `Addressable Assets` Profiler 模块为例，开启 Debug Build Layout 后构建内容，使用匹配的构建数据捕获样本。另一面板也使用同一批纹理时，共享依赖仍可能被保留，部分资源也要结合包的边界判断何时卸载。对照多轮开关，关注引用有没有归还、内存基线是否反复上升。[Addressables 1.21 Profiler 模块](https://docs.unity3d.com/Packages/com.unity.addressables@1.21/manual/ProfilerModule.html)
