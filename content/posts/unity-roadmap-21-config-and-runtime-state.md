---
title: ScriptableObject 适合存配置，运行时状态该放在哪里？
date: 2026-04-12 20:00
tags: unity, arch
---

两名敌人引用同一个配置资产，打中其中一个，另一个也跟着掉血。先检查受击代码写到哪个字段。当前生命和配置里的生命值都可以是 `int`，一个属于敌人实例，另一个在两名敌人共用的资产上。

## 从共享关系判断放置位置

`ScriptableObject` 资产适合把一份数据交给多个使用者，比如默认生命、攻击间隔和掉落配置。两名敌人拿着同一个配置资产时，修改那个实例上的字段会让其他使用者读到变化。每名敌人自己的当前生命，应由该敌人持有的运行时状态保存。玩家存档则是另一条持久化路径，要有自己的保存和恢复入口。[Unity ScriptableObject 文档](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/get-started/fundamental-unity-types/scriptable-object/class-scriptable-object)

```csharp
public sealed class EnemyState
{
    public int Health { get; private set; }

    public EnemyState(int initialHealth) => Health = initialHealth;

    public void TakeDamage(int amount) => Health = System.Math.Max(0, Health - amount);
}
```

生成敌人时，把配置里的初始生命传给一个新建的 `EnemyState`。这里假定伤害参数是非负值，由调用入口校验。配置是当前实例的初始输入，当前生命随战斗改变。

## 用两个实例验证这条边界

给两个实例传同一份最大生命配置，只修改第一名敌人的 `Health`。确认第二名敌人的生命和原配置值都保持原样。如果业务真的要求整个队伍共享某个值，可以建立明确的队伍状态，并让队伍逻辑管理修改。要不要共用一个值，先看玩法有没有这条规则。

需要保留到下次启动的进度，可以从运行时状态取出必要字段，写成独立存档。[存档与持久化](/blog/p71)
