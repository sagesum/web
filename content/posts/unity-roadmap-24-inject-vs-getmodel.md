---
title: 从方法里 GetModel() 到装配时 [Inject]，真正改善了什么？
date: 2026-11-18 20:00
tags: unity, arch, csharp
published: false
---

以计分功能为例，服务里的几个方法都要读或改 `ScoreModel`。原来的写法是在各个方法里按类型向架构取实例。想确认这个服务依赖哪些 Model，就得往每个方法里找。

## 把必要依赖放到装配入口能看到的地方

原写法可以是这样，示例中的 `ScoreModel` 保存了 `Bindable<int>` 类型的 `Score`：

```csharp
public void AddPoint()
{
    var model = GetModel<ScoreModel>();
    model.Score.Update(value => value + 1);
}
```

走 CatAndFishFramework 的 Builder 装配时，可以在服务里显式声明依赖，再由方法使用已经填好的实例：

```csharp
[Inject] private ScoreModel model;

public void AddPoint()
{
    model.Score.Update(value => value + 1);
}
```

字段上的标记声明了要注入的依赖。清单验证检查注入点与可用依赖，`ArchitectureBuilder` 创建并登记实例后，再通过 `DependencyInjector` 填写成员。构造函数发生在注入前；依赖完成注入后，可以在 `OnInit()` 使用。当前实例字段应可写，属性应提供可用的 setter。[CatAndFishFramework Inject 章节](/framework#inject)

## 看失败会在哪一步出现

分别用两种写法做测试。每次新建 `ArchitectureManifest`，用 `AddService<ScoreService>()` 登记当前服务，暂时省略 Model 注册。方法内查找版本执行 `Validate()` 和 `ArchitectureBuilder.Build(manifest)` 后，第一次调用 `AddPoint()` 才会查找缺失的 Model。这次试验结束后调用 `Destroy()`。字段注入版本在执行 `Validate()` 时就会指出缺失依赖。这次只比两个版本分别在哪一步报错。要比较容器查找的开销，还得另做一次采样。
