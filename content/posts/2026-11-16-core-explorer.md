---
title: CatAndFish 核心框架交互手册（附录）
date: 2026-11-16
tags: csharp, arch, frontend
published: false
---

这个框架是我自己写的。隔一阵子回来看，我也得重新梳理各个类型是怎么接在一起的。

`Architecture`、`ArchitectureBuilder`、`ArchitectureManifest`、`ArchitecturePlan`、`DependencyInjector`、`EventChannel`、`Bindable`……32 个类型摊开在 6 个命名空间里，每个单看都清楚，问到「`InitializeAfterAttribute` 到底在哪一步生效」「`Bindable` 的监听为什么也会被 `BaseSystem` 一起清掉」，就得来回翻四五个文件。

我把这些类型画成了关系图，可以点进类型、放大细节，也可以一步步看启动过程。

<p><a class="post-page-link" href="/interactive/core-explorer.html" target="_blank" rel="noopener noreferrer">打开交互手册 ↗</a></p>

## 三个视图

页面顶部切换，三块内容分别回答三个不同的问题。

**交互导览**——按「先约定分工 → 出问题 → 加一个机制 → 再看下一个问题」的顺序走 9 段：基本分工、结果通知、固定依赖、准备顺序、统一启动、结束与清理、打开内部、Unity 接入、状态响应。每段给出当时的朴素写法、它撞上的墙、以及框架为此新增的那一层。这比按目录罗列类型更接近真实的推导过程。

**核心类型**——36 个条目（32 个具体类型 + 4 个概念角色），按 architecture / events / composition / logging / unity / binding 分组。点任意一个，右侧出现它的职责、字段、方法、使用片段和调用链；点调用链上的类型会跳到那个类型，可以一路顺着读下去。

**启动推演**——`ArchitectureBootstrap` 从读配置到 `Architecture` 可用，中间有十几个动作。这里把它拆成可以单步执行的状态机：点「下一步」走一步，或者「自动演示」看完整流程，中途还能「销毁架构」观察反向清理。字段从 `未创建` 变成实例的那一刻是可以看见的，这比自己脑补构造顺序靠谱。

图上还有一处细节：每个节点带 `★` 表示生命周期参与（实现了 `IInitializable` / `IDisposable`），带 `🔒` 表示会被序列化（`ArchitectureConfig` 那条链路）。这两类是最容易在重构时被漏掉的地方。

## 为什么它不在正文里

那 9 万字符的 HTML 是完整的单页应用：自己的 `<style>`、自己的 `<script>`、自己的 `body` 背景、自己的 `dialog` 全屏层、自己的一套 hash 路由（`#guide/build`、`#type/Architecture`）。它需要 `position: fixed` 盖住整个视口来放大关系图，也需要 `100vh` 来撑满一屏。

这些贴进正文会立刻出事：

- 博客的 Markdown 管线是 `marked → highlight.js → DOMPurify`，`FORBID_TAGS` 里明确禁掉 `style`、`script`、`iframe`。贴进去只剩一堆没有样式、没有事件的空 `<div>`。
- 就算放开，它的 `body { background: var(--paper) }` 会把博客的暗色主题刷成浅蓝，`.topbar { position: sticky }` 会和博客导航抢同一行，`dialog { inset: 0 }` 会盖在页面上方关不掉。

也试过把它塞进 iframe 嵌在文里。能用，但效果始终是「一块贴上去的板子」：浅色面板压在深色正文中间，宽度、圆角、阴影怎么调，边界都生硬。最后改成现在这样——它待在自己的页面里，正文只负责把它介绍清楚。

## 所以这类内容现在怎么加

一份 HTML 丢进 `my-react/public/`，用 `/xxx.html` 直接访问，文章里给一个链接。不用动渲染管线，不用做样式隔离，也不用担心它的全局 CSS 弄坏博客。

读者要多开一页，但关系图也有了足够的空间放大和操作。

后面 HexGrid 的可视化、A\* 的搜索过程演示，都可以照这个方式挂上来。
