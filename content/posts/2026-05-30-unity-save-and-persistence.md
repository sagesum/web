---
title: Unity 怎么把运行时状态保存到下次启动？
date: 2026-05-30 20:00
tags: unity, csharp, arch
---

角色通关后，金币从 20 枚变成了 35 枚。退出 Play 再进入时，要是又回到 20，先看保存时写进去的是不是 35，再检查启动时读回了哪个值。

## 配置、运行时状态和存档

| 数据 | 示例 | 什么时候改变 |
| --- | --- | --- |
| 配置 | 关卡初始金币、奖励表 | 内容制作或加载配置时 |
| 运行时状态 | 当前金币、已经解锁的关卡 | 游戏规则执行时 |
| 存档 | 金币和关卡编号的快照 | 检查点、手动保存或离开关卡时 |

`ScriptableObject` 可以提供初始配置。开始游戏时，先读存档快照，再用它初始化运行时 Model。保存时从 Model 取需要保留的字段，拷进可序列化的数据类。UI 之后仍从 Model 读取。音量、语言等简单偏好可用 `PlayerPrefs`，它不加密，适合本机普通偏好。[配置与运行时状态](/blog/p60) · [Unity PlayerPrefs](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/PlayerPrefs.html)

## 把进度写成一个 JSON 文件

下面是 Unity 6 桌面示例。`JsonUtility` 处理可序列化字段，`persistentDataPath` 给出应用的持久化数据目录。只保存整数和稳定 ID，例如给关卡一个固定编号。运行时的引用在加载后根据 ID 重新查找。[JsonUtility](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/jsonutility) · [Application.persistentDataPath](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/application/persistentdatapath)

```csharp
using System;
using System.IO;
using UnityEngine;

[Serializable]
public sealed class ProgressData
{
    public int version;
    public int coins;
    public int unlockedLevel;
}

public static class ProgressSave
{
    private static string SavePath =>
        Path.Combine(Application.persistentDataPath, "progress.json");

    public static void Save(int coins, int unlockedLevel)
    {
        var progress = new ProgressData
        {
            version = 1,
            coins = coins,
            unlockedLevel = unlockedLevel
        };
        var path = SavePath;
        var temporary = path + ".tmp";

        Directory.CreateDirectory(Application.persistentDataPath);
        File.WriteAllText(temporary, JsonUtility.ToJson(progress));
        if (File.Exists(path))
            File.Replace(temporary, path, null);
        else
            File.Move(temporary, path);
    }

    public static ProgressData Load()
    {
        string json;
        try
        {
            json = File.ReadAllText(SavePath);
        }
        catch (FileNotFoundException)
        {
            return null;
        }
        catch (DirectoryNotFoundException)
        {
            return null;
        }

        var progress = JsonUtility.FromJson<ProgressData>(json);
        if (progress == null || progress.version != 1 || progress.coins < 0 ||
            progress.unlockedLevel < 1)
            throw new InvalidDataException("进度文件格式或数值无效");

        return progress;
    }
}
```

在保存按钮或过关时调用 `Save(35, 2)`。退出 Play 后重新运行，由启动入口调用 `Load()`，检查金币和已解锁关卡。再分别试一次没有文件、JSON 损坏、版本号改成 `2`。没有文件时用配置初始化；读写失败时由调用方处理异常并保住旧文件。版本升级时，可以先读取旧版本，迁移后才写回。临时文件和目标文件应在同一目录，发布到新平台前要验证文件替换行为。[File.Replace](https://learn.microsoft.com/en-us/dotnet/api/system.io.file.replace)

我会把保存时机集中到进度入口，在通关后写一次快照。这样查「金币为什么没保存」时，可以顺着 Model、快照、文件和启动恢复逐步找。[谁负责修改运行时状态？](/blog/p59)
