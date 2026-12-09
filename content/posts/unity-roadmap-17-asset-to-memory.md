---
title: Unity 资源是怎么进内存的？从构建产物到运行时实例
date: 2025-08-16 20:00
tags: unity, perf
---

假设你把关卡里用的 Prefab 打进 AssetBundle。运行时包已经打开，为什么 Hierarchy 里还看不到物体？打开磁盘上的包、取出 Prefab、创建场景实例是三个步骤。实例销毁后内存还在，也可以从这三步往回查，看看包和资源还有谁在用。

## 用 Prefab 追踪四个阶段

1. **构建。** Prefab、材质、纹理和依赖进入构建产物，布局取决于资源的收集和打包方式。Player 读取的是构建数据，平时编辑用的 Project 路径只有在相应加载方式支持时才有运行时意义。
2. **定位并打开。** 运行时找到构建数据或包。例如 `AssetBundle.LoadFromFile` 得到包对象，压缩方式会影响读取和解压成本。打开包以后，还要单独读取里面的资源。
3. **取得资源。** `LoadAsset<GameObject>` 取出指定的 Prefab。若它引用了其他包里的数据，依赖需要先可用。资源对象已经取得时，场景里仍可能没有对应物体。
4. **创建实例。** `Instantiate(prefab)` 在场景中创建一个可用对象。多个实例可能共享同一资源数据。销毁某个实例，只说明它这一层生命周期结束。[AssetBundle.LoadFromFile](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/assetbundle/loadfromfile) · [跨包依赖](https://docs.unity.com/en-us/engine/6000.0/manual/assets-and-media/assets-managing-runtime/assetbundles-section/asset-bundles-dependencies)

## 用阶段代替笼统的内存结论

调试时分别记录打开包、取资源、实例化、销毁实例和卸载包的时间点。比如执行 `Destroy` 后 Hierarchy 已经移除了实例，就接着查谁还持有加载得到的 Prefab，依赖包有没有被其他对象使用。原生 AssetBundle 流程由项目选择何时调用 `AssetBundle.Unload`，参数决定是否还销毁从该包加载的资源对象；选参数前先查清这些对象的使用者。[AssetBundle.Unload](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AssetBundle.Unload.html)
