---
title: React 的一次 setState，中间到底发生了什么
date: 2026-04-04 09:20
tags: react, frontend
---

写了三年 React，我早就知道组件函数会重新执行。后来线上列表删掉中间一项，下面几行的展开状态跟着串了，我才去追 React 怎么把渲染结果更新到页面上。

排查到最后是 `key={index}`。但要真正说清它为什么错，得先把一次更新的路径走一遍。

## 一、三个阶段，性质完全不同

`setState` 之后不是立刻改 DOM，中间隔着两个阶段：

| 阶段 | 做什么 | 能不能打断 | 会不会重复执行 |
| --- | --- | --- | --- |
| 调度（schedule） | 把更新排进队列，决定优先级 | — | — |
| 渲染（render） | 执行组件函数，算出新的元素树 | **能** | **会** |
| 提交（commit） | 改 DOM、跑 layout effect / effect | 不能 | 不会 |

「渲染阶段能被反复执行」这一条，决定了两件事：

- 组件函数体里**不能有副作用**（发请求、改外部变量、写 ref），因为它可能跑两次甚至更多
- 渲染阶段被打断时，React 会丢弃那次半成品，从干净的状态重来

所以 `useEffect` 的存在不是为了「方便」，而是因为渲染阶段不允许你干那些事。

## 二、render 阶段在算什么

React 每次渲染都会产出一棵新的元素树，然后跟上一棵对比——但对比不是「逐节点 diff 字符串」，而是按**位置**和**类型**建立对应关系。

```tsx
// 这次
<ul>
  <li>A</li>
  <li>B</li>
</ul>

// 下次
<ul>
  <li>B</li>
</ul>
```

React 看到第一个 `<li>` 里内容从 `A` 变成 `B`：类型一样（`li`），位置一样（第 0 个），于是**复用它**，只改文本。它不会知道「这是两个不同的数据项」。

这就是 `key` 存在的唯一理由：**告诉 React「这两个节点是不是同一个东西」**。不给 `key`，身份就由位置决定。

## 三、index 当 key 为什么会串位

```tsx
{items.map((item, i) => (
  <Row key={i} item={item} />
))}
```

删除中间一项后：

| | 删除前 | 删除后 | React 的判断 |
| --- | --- | --- | --- |
| key=0 | A | A | 同一个，改 props |
| key=1 | B | C | 同一个，改 props |
| key=2 | C | — | 卸载 |

B 那一行没被卸载，它的组件 state（展开、输入框内容、动画进度）全被 C 继承了。用户看到的就是「删掉第二行，第三行突然展开了」。

换成稳定 id 就没事：

```tsx
{items.map(item => (
  <Row key={item.id} item={item} />
))}
```

React 会把 key=1 卸载、key=2 保留，各自的状态跟着各自的数据走。

## 四、memo 为什么「没生效」

```tsx
const Row = memo(function Row({ item, onSelect }: Props) { /* ... */ })

// 父组件
<Row item={item} onSelect={id => select(id)} />
```

这里的 `memo` 一行都不省：每次父组件渲染，箭头函数都是新的引用，`item` 如果来自 `map` 中的对象字面量也是新引用。`memo` 做的是**浅比较 props**，引用一变就直接重渲染。

三种常见修法，按侵入性从低到高：

- 用 `useCallback` 固定函数引用（依赖数组要诚实，否则拿到旧闭包）
- 把回调改成「传 id 不传闭包」，或者用事件委托把 handler 提到列表容器上
- 数据层做缓存，让 `item` 引用稳定（比如 `useMemo` 计算列表、或让状态存 id 而非对象）

但先问一句：**真的需要 memo 吗**。一个 30 行的纯展示行组件重渲染成本大概是微秒级；为了省它引入 `memo` + `useCallback` + 依赖数组，维护成本远高于收益。真正该优化的是「一次 setState 导致几百个节点重算」，而不是「父组件重渲染了一次」。

判断依据只有一个：用 Profiler 录一次，看 commit 阶段的耗时分布。凭感觉加 `memo` 的结果通常是代码变复杂、帧率没变。

## 五、一个反直觉的细节

```tsx
function Counter() {
  const [n, setN] = useState(0)
  console.log('render', n)
  return <button onClick={() => setN(n + 1)}>+</button>
}
```

点一次，控制台打印一次 `render 1`。

但如果是：

```tsx
setN(n + 1)
setN(n + 1)
```

在同一个事件里连写两次，`n` 还是旧值，两次都算成 `1`——最终只加一。要用函数式更新才能累加：

```tsx
setN(v => v + 1)
setN(v => v + 1)   // 结果 +2
```

原因还是那个调度队列：`setN(n + 1)` 传进去的是一个**具体值**，两次都是 `0 + 1`；`setN(v => v + 1)` 传的是**计算函数**，React 在应用更新时才依次执行它们。

## 六、严格模式下的双执行

开发环境开着 `<StrictMode>` 时，组件函数会跑两次。这不是 bug，是故意用来暴露副作用：

```tsx
function Bad() {
  const [data, setData] = useState(null)
  fetch('/api/posts').then(r => setData(r))  // 渲染阶段发请求 —— 开发环境发两次
  return <div>{data}</div>
}
```

这段在开发环境会请求两次，在生产环境依赖优先级也可能多次。正确位置是 `useEffect`：

```tsx
useEffect(() => {
  let cancelled = false
  fetch('/api/posts')
    .then(r => r.json())
    .then(d => { if (!cancelled) setData(d) })
  return () => { cancelled = true }   // 卸载或重跑时作废旧请求
}, [])
```

`cancelled` 这个标记看着啰嗦，但它是「请求返回时组件可能已经没了」的唯一防线。没有它，快速切换页面就会拿到一串「在已卸载组件上 setState」的警告。

## 结语

回头看列表那个 bug，可以按「算树 → 比树 → 改 DOM」来找状态在哪一步串了位。排查 `key`、`memo` 和 `useEffect` 时，也可以先看问题属于哪个阶段。

> 学然后知不足，教然后知困。

我现在的习惯是：写列表先想清楚「这一行的身份是什么」，再决定 key；写组件先问「这段逻辑该在渲染阶段还是提交阶段」，再决定放哪。

---

参考资料：[React 官方文档 · Render 与 Commit](https://react.dev/learn/render-and-commit) · [React 官方文档 · 保持组件纯粹](https://react.dev/learn/keeping-components-pure)
