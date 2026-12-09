---
title: Unity 中什么时候用协程，什么时候用 async？
date: 2025-12-13 19:50
tags: unity, csharp
---

暂停游戏时，技能冷却应该停下来。存档请求发出后，玩家即使打开暂停菜单，也可能收到请求结果。选协程还是 async，可以先看等待要不要随游戏暂停，以及切换场景后谁负责处理结果。

## 游戏时间和真实时间

技能冷却、拖尾和提示等场景逻辑，可以用协程的 `WaitForSeconds` 等待游戏时间。在 `Time.timeScale = 0` 时，这段等待也会停。暂停界面上还要继续计时的提示，可以用 `WaitForSecondsRealtime`。[Unity 协程入门](/blog/p50) · [Unity 等待指令](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/coroutines-section/coroutines)

`await Task.Delay(1000)` 用的是系统时间。Unity 的 `timeScale` 不会改变它的计时，暂停期间仍可能等完。等待网络请求时，`await` 还可以接收结果，或让调用方处理异常和取消。执行到 `await` 并不会自动把前后的计算移到后台线程。[Task.Delay](https://learn.microsoft.com/en-us/dotnet/api/system.threading.tasks.task.delay) · [Unity 的任务续体与线程](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/programming-distribute-work-threads/async-await-support/async-awaitable-continuations)

## 对象销毁时取消任务

销毁 `MonoBehaviour` 不会自动取消它启动的 `Task`。等待还没结束就切换了场景时，恢复执行的代码可能访问到已经销毁的组件。下面用 Unity 6 的 `destroyCancellationToken` 绑定销毁时机。启动计时前先取到令牌，再传给 `Task.Delay`。[MonoBehaviour.destroyCancellationToken](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/monobehaviour/destroycancellationtoken)

```csharp
using System;
using System.Threading.Tasks;
using UnityEngine;

public sealed class PreviewDelay : MonoBehaviour
{
    private async void Start()
    {
        var lifetime = destroyCancellationToken;

        try
        {
            await Task.Delay(1000, lifetime);
            lifetime.ThrowIfCancellationRequested();
            Debug.Log("预览等待结束", this);
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested)
        {
            // 对象已经销毁，结束此次等待。
        }
        catch (Exception error)
        {
            Debug.LogException(error);
        }
    }
}
```

把脚本挂到场景对象上，Play 后等一秒，会看到「预览等待结束」。想验证取消，可以让另一个脚本在同一轮开始后销毁这个组件，确认 Console 没有输出这条完成日志。对象池回收通常只停用对象，此时销毁令牌不会触发。如果业务要求回收时也取消，就在 `OnDisable` 取消这一轮操作，下一次启用时再用新的令牌。

示例在 Unity 的 `Start` 入口处理异常。项目里可复用的异步方法优先返回 `Task` 或 `Task<T>`，这样调用方可以等待完成并处理异常。把后台任务的结果写回 Unity 对象前，还要确认续体在主线程，并且接收结果的对象仍有效。[C# 异步返回类型](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/async-return-types) · [Unity 的任务续体与线程](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/programming-distribute-work-threads/async-await-support/async-awaitable-continuations)
