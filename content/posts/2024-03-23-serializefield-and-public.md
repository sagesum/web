---
title: SerializeField 和 public 的真正区别不在可见性
date: 2024-03-23 19:15
tags: unity, csharp
---

给敌人 Prefab 配生命值时，同一个字段可能既有脚本里的初始值，也有 Inspector 里已经保存的值。比如脚本写的是 `100`，敌人进场却有 `150` 点血。排查时要分别弄清 Unity 读取了哪个值，以及运行时有哪些脚本可以修改它。

## Inspector 能改，其他脚本也能改吗？

`public`、`private` 决定 C# 的访问权限。`[SerializeField]` 可以让符合规则的私有字段被 Unity 保存，也能在默认 Inspector 里配置。

| 组件里的声明 | 其他脚本能直接赋值 | Unity 保存到场景或 Prefab | 默认 Inspector 可编辑 |
| --- | --- | --- | --- |
| `public int health;` | 能 | 会 | 能 |
| `private int health;` | 不能 | 不会 | 不能 |
| `[SerializeField] private int health;` | 不能 | 会 | 能 |
| `[HideInInspector] public int health;` | 能 | 会 | 不能 |
| `public int Health { get; private set; }` | 只读 | 不会 | 不能 |

表里说的是场景和 Prefab 的持久化，热重载另有规则。`Dictionary<TKey, TValue>` 即使是 `public`，默认也不会被 Unity 保存。Inspector 直接改底层字段，属性的 `set` 不会执行。[Unity 序列化规则](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/code-reload-serialization/script-serialization/rules) · [Inspector 如何读写字段](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/code-reload-serialization/script-serialization/how-unity-uses) · [HideInInspector](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/hideininspector)

## 把敌人的初始生命和当前生命分开

Inspector 配置初始生命。进入 Play 后，攻击脚本调用 `TakeDamage`，UI 读取 `CurrentHealth`。

```csharp
using UnityEngine;

public sealed class EnemyHealth : MonoBehaviour
{
    [SerializeField, Min(1)] private int startingHealth = 100;

    public int CurrentHealth { get; private set; }

    private void Awake()
    {
        CurrentHealth = Mathf.Max(1, startingHealth);
        Debug.Log($"初始生命：{CurrentHealth}", this);
    }

    public void TakeDamage(int damage)
    {
        if (damage <= 0)
            return;

        CurrentHealth = Mathf.Max(0, CurrentHealth - damage);
    }

    [ContextMenu("测试扣除 30 点生命")]
    private void TestDamage()
    {
        if (!Application.isPlaying)
            return;

        TakeDamage(30);
        Debug.Log($"当前生命：{CurrentHealth}", this);
    }
}
```

把 `EnemyHealth.cs` 挂到场景对象上，将 `Starting Health` 设成 `150` 并保存。进 Play，在组件菜单里点「测试扣除 30 点生命」。日志应从 `150` 变成 `120`，Inspector 里的初始配置仍是 `150`。

用 `TakeDamage` 集中修改生命，伤害参数和生命下限都在这一处检查。

## 改了脚本里的 100，为什么还是 150？

退出 Play，把 `startingHealth = 100` 改成 `200`，再给另一个对象加同一组件。旧组件读回场景里保存的 `150`，新组件从代码里的 `200` 开始。

碰到旧值时，先查它存在哪一层。

- **场景对象**在 Inspector 改值后要保存场景。`Reset` 会重置整个组件。
- **Prefab 实例**先查字段有没有 Override。对该字段执行 `Revert` 后，会重新继承资源值。
- **运行时状态**从 `Awake` 的日志看起，再查后续谁调用了 `TakeDamage`。

[Unity Reset](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/monobehaviour/reset) · [Prefab 与实例覆盖](/blog/p43)

我会把编辑时的参数留给 Inspector，把运行时的修改集中到组件方法里，界面通过只读属性取值。
