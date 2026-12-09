---
title: Unity 2D 平台游戏设了二段跳，为什么偶尔能跳三次？
date: 2026-02-07 20:00
tags: unity, csharp
---

给 Unity 2D 平台角色加二段跳时，希望角色从起跳到下一次落地之间最多跳两次。最大跳跃次数设成 `2`，实际却偶尔能跳三次。第一次起跳已经扣掉一次，但角色还没完全离开地面，脚底检测仍判定它在地上，把次数又补满了。

## 基础跳跃只看脚底有没有碰到地面

最初的写法很简单：在角色脚底放一个检测点，用 `Physics2D.OverlapCircle` 和 `Ground` 层判断有没有碰到平台。按下跳跃键时，如果检测到地面，就把刚体的纵向速度设为起跳速度，同时保留横向速度。场景视图里把检测圆画出来，能直接看出半径是不是太大。[Physics2D.OverlapCircle](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Physics2D.OverlapCircle.html)

做多段跳时，再加一个「剩余次数」。起跳扣一次，落地补满。问题出在最初把补满写成了「只要脚底有重叠，就重置次数」。

## 第三次跳跃是怎么出现的

| 检测时机 | 脚底检测 | 剩余次数 |
| --- | --- | --- |
| 第一次起跳 | 有重叠 | 从 `2` 扣到 `1` |
| 起跳后脚底圆仍压着平台边缘 | 仍有重叠 | 错误补回 `2` |
| 第二、第三次起跳 | 已经离地 | 把这两次额度消耗完 |

脚底检测连续两次为真，只说明检测圆还碰着平台。需要捕捉的是**从未接地到接地的那一次变化**。再加上纵向速度检查，避免上升时擦到平台边缘被判成落地。

## 只在重新落地时补次数

下面沿用原笔记里的旧版 Input Manager 的 `Jump` 输入，确认项目的 `Active Input Handling` 启用了旧版输入。例子用 Unity 6 的 `Rigidbody2D.linearVelocity`。角色需要动态 `Rigidbody2D`、`Collider2D` 和脚底检测点。平台使用普通非 Trigger 的 `Collider2D`，只有平台所在层加入 `Ground Layer`。Gizmos 用来检查脚底圆的位置。

```csharp
using UnityEngine;

[RequireComponent(typeof(Rigidbody2D))]
public sealed class PlayerJumpController : MonoBehaviour
{
    [SerializeField] private Transform groundCheckPoint;
    [SerializeField] private LayerMask groundLayer;
    [SerializeField] private float groundCheckRadius = 0.2f;
    [SerializeField] private float jumpVelocity = 10f;
    [SerializeField, Min(1)] private int maxJumps = 2;

    private Rigidbody2D body;
    private bool wasGrounded;
    private bool jumpRequested;
    private int jumpsLeft;

    private void Awake() => body = GetComponent<Rigidbody2D>();

    private void Update()
    {
        if (Input.GetButtonDown("Jump"))
            jumpRequested = true;
    }

    private void FixedUpdate()
    {
        Vector2 velocity = body.linearVelocity;
        bool isGrounded = velocity.y <= 0f &&
            Physics2D.OverlapCircle(groundCheckPoint.position,
                groundCheckRadius, groundLayer) != null;

        if (!wasGrounded && isGrounded)
            jumpsLeft = maxJumps;

        wasGrounded = isGrounded;

        if (!jumpRequested)
            return;

        jumpRequested = false;
        if (jumpsLeft <= 0)
            return;

        jumpsLeft--;
        body.linearVelocity = new Vector2(velocity.x, jumpVelocity);
    }

    private void OnDrawGizmosSelected()
    {
        if (groundCheckPoint != null)
            Gizmos.DrawWireSphere(groundCheckPoint.position, groundCheckRadius);
    }
}
```

`Update` 记录一次按键，`FixedUpdate` 消费请求并修改刚体。`wasGrounded` 保存上一次物理检测的结果，起跳时不强行把它写成 `false`，否则还在平台边缘时，下一次检测可能被当成重新落地。示例从空中出生时没有跳跃额度，第一次检测到落地后就会补满。如果项目用了新 Input System，把 `Jump.performed` 接到请求标记，物理里的扣次数逻辑可以继续用。[输入与物理更新](/blog/p2) · [新 Input System 配置](/blog/p69) · [Unity 6 Rigidbody2D.linearVelocity](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityengine/rigidbody2d/linearvelocity)

## 测试时只盯两件事

1. 在平台上起跳后快速再按两次。第二次可以跳，第三次在落地前应被拦住。给「补满次数」加一条日志，看第一次起跳后有没有提前触发。
2. 真正落回平台，确认只补满一次。接着在边缘再测，如果脚底圆碰到墙边也会判成落地，先缩小检测范围，并核对地面层。

后来再加跳跃功能，我会先验证角色在哪一刻补回跳跃次数。要支持落地前提前按键，可以加跳跃缓冲。补次数仍放在接地状态发生变化时处理。
