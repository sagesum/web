---
title: 脚本怎样通过 Inspector 拿到对象引用？
date: 2024-03-05 20:00
tags: unity, csharp
---

门锁脚本要点亮旁边那盏灯，可以声明一个 `Light` 字段，再把对应的灯拖到 Inspector 的字段里。场景保存后，脚本运行时就能通过该字段访问这盏灯。

## 用字段说明需要什么

```csharp
using UnityEngine;

public sealed class DoorIndicator : MonoBehaviour
{
    [SerializeField] private Light indicator;

    public void ShowUnlocked()
    {
        indicator.enabled = true;
    }
}
```

`[SerializeField]` 让 Unity 序列化这个私有字段。`private` 仍然有效，其他脚本可以调用 `ShowUnlocked()`，不能随意替换 `indicator`。字段类型是 `Light`，因此调用者拿到的是脚本需要的组件，使用时不用再从对象上查找。拖入引用后记得保存场景；如果在 Prefab 实例上配置，回头还可以在 Overrides 中查看这份局部配置。[Unity 序列化规则](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/code-reload-serialization/script-serialization/rules)

选中 `Bound Door`，在 Inspector 找到 `Door Indicator` 组件。把 `Indicator Lamp` 拖到 `Indicator` 字段后，那里会显示 `Indicator Lamp (Light)`，表示已经绑定了这盏灯的 `Light` 组件。

![Bound Door 的 Inspector 中，Indicator 已绑定到 Indicator Lamp 的 Light 组件](/blog-assets/unity-inspector/indicator-light-reference.png)

## 什么时候适合用哪种引用方式

- 灯挂在另一个场景对象上，关卡设计时就知道选谁。用 Inspector 指定，打开场景就能检查。
- 灯固定挂在自己身上。可以在初始化时用 `GetComponent<Light>()` 查找并保存，让依赖跟着对象一起配置。
- 服务由启动代码创建，或者对象来自运行时加载。由创建者或装配入口把引用传给使用者，时机更清楚。

试着在场景里复制两份门灯，各自拖入自己的 `Light`，再依次调用两份组件的 `ShowUnlocked()`。如果灯亮错了，先选择运行中的那个门，核对它在 Inspector 里引用的是谁。两扇门用的是同一份脚本，各自保存自己那盏灯的引用。
