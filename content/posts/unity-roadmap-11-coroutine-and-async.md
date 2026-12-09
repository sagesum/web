---
title: Unity 协程怎么用？
date: 2024-12-14 20:00
tags: unity, csharp
---

比如给按钮加一个操作提示：点一下显示提示框，两秒后自动关掉。显示和关闭之间，游戏还要照常更新。普通方法执行完就返回，协程则能在 `yield return` 处先把执行权交还给 Unity，等到指定时机再继续关闭提示框。

## 用协程关闭提示框

把脚本挂在保持激活的对象上，例如 Canvas。把提示框拖到 Inspector 的 `Hint` 字段，再把按钮的 `On Click` 绑到 `ShowHint`。提示框本身可以默认关闭。

```csharp
using System.Collections;
using UnityEngine;

public sealed class TemporaryHint : MonoBehaviour
{
    [SerializeField] private GameObject hint;
    private Coroutine hideRoutine;

    public void ShowHint()
    {
        if (hideRoutine != null)
            StopCoroutine(hideRoutine);

        hint.SetActive(true);
        hideRoutine = StartCoroutine(HideLater());
    }

    private IEnumerator HideLater()
    {
        yield return new WaitForSeconds(2f);
        hint.SetActive(false);
        hideRoutine = null;
    }

    private void OnDisable()
    {
        if (hideRoutine == null)
            return;

        StopCoroutine(hideRoutine);
        hideRoutine = null;
        if (hint != null)
            hint.SetActive(false);
    }
}
```

`StartCoroutine(HideLater())` 启动这段流程。执行到 `yield return` 时，Unity 先继续更新游戏，等两秒游戏时间过去后，再在后续帧中执行关闭提示框的那一行。Play 后点一次，看提示框是否自动关闭。等一秒再点一次，看看关闭时间是否从第二次点击重新计算。保存 `Coroutine` 句柄是为了在再次点击时停掉上一次计时。[Unity 协程手册](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/coroutines-section/coroutines)

## 下一帧和等待几秒怎么写

- `yield return null` 等到下一帧。
- `yield return new WaitForSeconds(2f)` 等两秒游戏时间，`Time.timeScale = 0` 时这段计时也会停。
- `yield return new WaitForSecondsRealtime(2f)` 等两秒不受时间缩放影响的时间，适合暂停界面上的提示。[WaitForSeconds](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/WaitForSeconds.html) · [WaitForSecondsRealtime](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/WaitForSecondsRealtime.html)

## 哪些操作会让协程停下来

宿主 GameObject 被设为不活跃，或者挂协程的组件被销毁，当前协程会停止。宿主重新激活后，要重新启动协程。单独取消勾选脚本组件的 Enabled 时，Unity 会调用 `OnDisable`，但它本身不会自动停掉协程，所以例子在 `OnDisable` 里主动停止计时并关闭提示框。[Unity 协程的停止条件](https://docs.unity.com/en-us/engine/6000.0/manual/scripting/coroutines-section/coroutines)

协程在主线程上运行，耗时计算照样可能卡住当前帧。把工作分成几段时，要在段与段之间让出执行权，Unity 才有机会更新下一帧。
