---
title: 从按钮点击到分数显示，Unity UI 的一次更新经过了什么？
date: 2024-12-07 20:00
tags: unity, csharp
---

点一次按钮，屏幕上的分数从 `0` 变成 `1`。按钮发出点击事件后，脚本先把分数加一，再用新分数更新 TextMeshPro 文本。

## 把点击接到明确的方法

在 Canvas 里放一个 `Button` 和一个 TextMeshPro 文本，并准备一个 EventSystem。将脚本挂到一个对象上，把文本拖进 `scoreLabel` 字段，再在按钮的 `On Click()` 中添加这个对象并选择 `AddPoint()`。

```csharp
using TMPro;
using UnityEngine;

public sealed class ScoreDisplay : MonoBehaviour
{
    [SerializeField] private TextMeshProUGUI scoreLabel;
    private int score;

    private void Start() => RefreshScore();

    public void AddPoint()
    {
        score += 1;
        RefreshScore();
    }

    private void RefreshScore() => scoreLabel.text = score.ToString();
}
```

进 Play 时先显示当前值；点击时只在发生变化的路径上刷新一次。`score` 记录分数，`scoreLabel.text` 是给读者看的显示字符串。将来加前缀、翻译或千分位时，只改显示格式就够了。[Unity UI Button](https://docs.unity3d.com/Packages/com.unity.ugui@2.0/manual/script-Button.html) · [TextMeshProUGUI](https://docs.unity3d.com/ja/Packages/com.unity.textmeshpro@3.0/api/TMPro.TextMeshProUGUI.html)

## 点击没变化时拆成三步看

先在 `AddPoint()` 的第一行打断点，确认按钮走到这个脚本实例；接着看 `score` 是否增加；最后看 `scoreLabel` 指向的是否是屏幕上的那一个文本。如果断点进了但画面没变，就沿着这两处往下查。

以后如果别的系统也能改分数，可以把分数状态从界面里拆出来，让界面接到变化通知时再更新。验证这段例子时，先连点三次，确认画面显示 `3`，再退出并重新进入 Play，确认分数回到 `0`。
