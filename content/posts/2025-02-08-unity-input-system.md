---
title: Unity 的新 Input System 怎么绑定键盘和手柄？
date: 2025-02-08 20:00
tags: unity, csharp
---

给角色加跳跃时，键盘玩家按空格，手柄玩家按南侧按钮，两边触发的是同一个动作。用 Unity 的 Input System 给 `Jump` 配两条 Binding，之后可以分别调整按键配置，两个输入仍走同一段跳跃逻辑。

## 配置一个 Jump Action

1. 在 Package Manager 安装 `Input System`。如果 Unity 提示切换输入后端，按提示重启。也可以在 `Project Settings → Player → Active Input Handling` 检查是否启用了新系统。
2. 在 Project 新建 `Input Actions` 资源，添加 `Gameplay` Action Map，把角色操作放进去。新建 `Jump`，类型设为 `Button`。
3. 给 `Jump` 加两条 Binding，路径为 `<Keyboard>/space` 和 `<Gamepad>/buttonSouth`。先用默认按下行为测试。保存 Action 资源。[Unity Input Actions 文档](https://docs.unity3d.com/Packages/com.unity.inputsystem@1.11/manual/Actions.html)

Action 表示「跳跃」这样的意图。Binding 把设备上的具体控件连到这个意图。Action Map 可以把战斗、菜单等不同场景的一组操作一起启停。连续移动通常用 `Value / Vector2`，把 WASD 做成 `2D Vector Composite`，手柄用左摇杆，再用 `ReadValue<Vector2>()` 读数值。

## 接到一个脚本上

这里用独立脚本接管一份 Action 副本，方便观察启用和停用。添加 `JumpActionDemo` 后，在 `Jump Reference` 选择刚配置的 Action。示例对象上只用这条订阅路径即可。

```csharp
using UnityEngine;
using UnityEngine.InputSystem;

public sealed class JumpActionDemo : MonoBehaviour
{
    [SerializeField] private InputActionReference jumpReference;
    private InputAction jump;

    private void Awake() => jump = jumpReference.action.Clone();

    private void OnEnable()
    {
        jump.performed += OnJump;
        jump.Enable();
    }

    private void OnDisable()
    {
        jump.performed -= OnJump;
        jump.Disable();
    }

    private void OnDestroy() => jump?.Dispose();

    private void OnJump(InputAction.CallbackContext context)
    {
        Debug.Log($"Jump / {context.control.device.displayName}", this);
    }
}
```

进入 Play 后聚焦 Game 视图，分别按空格和手柄按钮，检查 Console 能看到不同设备名。按住、松开和再次按下各试一次，再从 Inspector 关掉脚本，看日志是否停止。如果两种设备都没反应，先查 Action 资源是否保存、引用是否指向 `Gameplay/Jump`，以及 Action 是否已启用。

`started`、`performed`、`canceled` 表示 Action 按其类型和 Interaction 经过的阶段。例如加了 Hold 后，`performed` 要满足按住时长才会触发。把相同 Action 接到物理跳跃时，我会先记录一次请求，再在固定步消费。输入更新模式在 `Project Settings → Input System Package` 里看。[Input System 更新模式](https://docs.unity3d.com/Packages/com.unity.inputsystem@1.11/api/UnityEngine.InputSystem.InputSettings.UpdateMode.html) · [Update 与 FixedUpdate 的输入交接](/blog/p2)
