---
title: Unity 生命周期里最容易被忽略的执行顺序
date: 2025-05-03 21:10
tags: unity, csharp
---

**前置阅读** · [Unity 生命周期的 8 个常用回调](/blog/p44)

一颗子弹收回对象池，再发射时用的还是原来的对象。如果伤害和拖尾只在 `Start` 里初始化，第二次取出来时就可能带着上一发的状态。

常见的生命周期顺序图会画出 `Awake` → `OnEnable` → `Start` → `Update` → `LateUpdate` → `OnDisable` → `OnDestroy`。这张图适合看对象从创建到销毁的过程。用到对象池时，还得分清哪些回调只执行一次，哪些会在每次启用时执行。

## 那一帧里发生了什么

先说清一个前提：`Awake` 和 `Start` 之间，隔着一整帧。

引擎在场景加载时会做两件事，顺序是固定的。第一步，把所有激活对象身上的 `Awake` 全部跑完；第二步，再把所有 `OnEnable` 跑完。注意这里是"全部跑完"，不是"一个对象跑完 Awake 接着跑它的 Start"。等你把这两轮都走完，引擎才开始进入主循环，`Start` 是在第一帧的 `Update` 之前统一调用的。

这个设计带来的第一个好处是：你不用关心脚本之间的执行顺序。A 脚本在 `Awake` 里初始化数据，B 脚本在 `Start` 里读它，一定读得到——因为 B 的 `Start` 排在所有 `Awake` 后面。

所以老手会告诉你：**引用别人的东西放 `Start`，初始化自己的东西放 `Awake`**。这句话本身没错，错在它假设了"每个对象只被创建一次"。

## 对象池把这套假设打碎了

对象池的工作方式是复用。子弹回收进池子时只是 `SetActive(false)`，对象本体还活着，脚本实例还在，字段值也还在。下次要发射，再 `SetActive(true)` 拿出来用。

这时候引擎的判断逻辑是这样的：

| 调用 | `Awake` | `OnEnable` | `Start` |
| --- | --- | --- | --- |
| 首次实例化并激活 | 跑一次 | 跑一次 | 跑一次 |
| `SetActive(false)` | 不跑 | 跑一次 `OnDisable` | 不跑 |
| `SetActive(true)` 复用 | **不跑** | **每次都跑** | **不跑** |
| 销毁 | 不跑 | 触发 `OnDisable` | 不跑 |

关键就在第三行。`Awake` 只跟对象的创建绑定，对象没销毁就不会重跑；`Start` 更严格，它一辈子只跑一次，因为引擎内部记了一个"已启动"的标记。而 `OnEnable` 是纯粹的**激活事件**，任何一次 `SetActive(true)` 都会触发。

于是池化对象的初始化逻辑实际落在哪，取决于你当初写在哪个方法里：

- 写在 `Awake`：只有池子第一次造这个对象时执行过
- 写在 `Start`：同上，一辈子一次
- 写在 `OnEnable`：每次出池都执行

## 一个会自己涨上去的数字

我最初把初始化写在 `Start` 里，写法看着很合理：

```csharp
public class Bullet : MonoBehaviour
{
    private int damage;
    private TrailRenderer trail;

    private void Start()
    {
        damage = BulletConfig.BaseDamage;
        trail = GetComponent<TrailRenderer>();
        trail.Clear();
    }
}
```

单发测试正常，接上对象池后，子弹的伤害却越打越高。`damage` 第一次出池时设成基础值，回收时没清理，第二次出池也不会再执行 `Start`，所以继续用了上一次的值。暴击倍率、穿透衰减等逻辑只要改过这个字段，下一发就会从改过的数值继续算。

`trail.Clear()` 会清掉拖尾的历史顶点。把它写在 `Start`，第一次出池时清过，之后再借出同一颗子弹就不会清。上一发留下的尾巴连着下一发，看起来像一条一直没断的光带。

## 把初始化挪到 OnEnable

修法很直接：池化对象的所有初始化，一律写 `OnEnable`。

```csharp
public class Bullet : MonoBehaviour
{
    private int damage;
    private TrailRenderer trail;

    private void Awake()
    {
        // 只拿引用，不做状态初始化
        trail = GetComponent<TrailRenderer>();
    }

    private void OnEnable()
    {
        damage = BulletConfig.BaseDamage;
        trail.Clear();
    }
}
```

注意 `Awake` 里只保留"取组件引用"这类操作。它只需要成功一次，重复执行也无害，所以放在哪个回调里都行；但把它跟状态初始化分开写，读代码的人一眼能看出哪些是"一次性的"，哪些是"每次都要重来的"。

改完之后，伤害和拖尾都恢复正常。还要检查 `OnEnable` 里有没有重复执行会出问题的操作。

## 幂等，才是池化对象的合格线

`OnEnable` 会在几种情况下被触发：出池、被父对象连带激活、代码里手动 `SetActive(true)`、甚至编辑器里勾选框被点了一下。如果你在里面写了累加、订阅、注册这类**非幂等**操作，早晚会翻倍。

事件订阅就是一例：

```csharp
private void OnEnable()
{
    GameEvents.OnWaveStart += HandleWaveStart;
}
```

如果某次流程里这个对象被连续 `SetActive(false)` / `SetActive(true)` 了两轮，而 `OnDisable` 里忘了写对应的 `-=`，事件表里就会挂两个一模一样的委托，回调被调用两次。这类 bug 在单发测试里永远不出现，只有压力测试跑到第三波才会冒头。

我的做法是给所有池化对象加一个 `ResetState`，并且规定：出池和回池各调一次，成对出现。

```csharp
public class PooledObject : MonoBehaviour
{
    public void ResetState()
    {
        // 数值复位
        // 计时器清零
        // 取消所有订阅
        // 停止所有协程
    }
}
```

池子的实现里在取出和放回时各调一次。这样即使有人在 `OnEnable` 里漏了清理，回池那一次也会把状态兜住。记得试一下连续调用两次 `ResetState`。如果结果和只调一次不同，重置本身就会引入新问题。

## Update 和 LateUpdate 的分工

顺带说一个同源的问题：`Update` 和 `LateUpdate` 混用。

两者都在每帧调用一次，区别只有一个——`LateUpdate` 排在所有 `Update` 之后。所以判断标准很机械：**这段逻辑是否依赖"别人这一帧的位置已经算完"**。

- 相机跟随：依赖角色的最终位置，必须 `LateUpdate`
- 血条朝向摄像机：依赖相机位置，必须 `LateUpdate`
- 自己移动、读输入、改动画参数：`Update`

我见过最典型的抖动来自相机跟随写在 `Update` 里。因为脚本执行顺序在 Unity 里是未定义行为（除非你在 Project Settings 里手动排了序），有时相机先算、角色后动，画面就会一顿一顿地漂。把这段代码原封不动挪到 `LateUpdate`，抖动立刻消失，一行逻辑都没改。

## 一张检查清单

写新脚本时我现在会过一遍这几条：

- `Awake` 里只做取引用、建数据；不读别人的状态，不碰场景对象
- `Start` 里可以读别人的状态，但**不要假设它只跑一次适用于池化对象**
- 任何会被池化的对象，初始化写 `OnEnable`，且必须幂等
- 有订阅就必须有对应的退订，写在 `OnDisable` 里，跟订阅成对
- 依赖其他对象最终位置的逻辑，一律 `LateUpdate`
- 需要精确顺序的脚本，别指望默认顺序，去 Project Settings 里显式排

给池化对象写初始化时，可以用这张图核对两个时机。对象创建和销毁是一组（`Awake` / `Destroy`），反复启用和停用又是一组（`OnEnable` / `OnDisable`）。每次取出都需要重新设置的值，要跟着第二组走。
