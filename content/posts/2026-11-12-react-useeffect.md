---
title: useEffect 的依赖数组，是签名不是清单
date: 2026-05-09 10:35
tags: react, frontend
---

React 页面发请求或建立订阅时，常用 effect 让这些操作跟上页面状态。我遇到过不少问题，依赖虽然列进了数组，却没弄清这些值会在什么时候变化，也就很难定位 effect 为什么又跑了一次。

依赖数组不是「这个 effect 用到了哪些变量」的清单，它是 **effect 的身份签名**：签名变了，旧 effect 先被清理，新的重新执行。理解成清单，就会写出「明明依赖都写对了，为什么每次渲染都在请求」这种代码。

## 一、一个每秒都在失真的计时器

```tsx
function Timer({ step }: { step: number }) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    const id = setInterval(() => {
      setCount(count + step)     // 这里的 count 永远是 0
    }, 1000)
    return () => clearInterval(id)
  }, [])                          // 空数组，effect 只跑一次

  return <div>{count}</div>
}
```

现象：数字永远停在 `step`，不涨。

原因：effect 只执行了一次，里面的箭头函数捕获了**那一次渲染的** `count`（值为 0）。后续渲染产生的是新的 `count` 变量，但定时器里的闭包还指着旧的。

把 `count` 加进依赖？变成每秒重建一次定时器，而且 `count` 变化时定时器被重置，实际会「走一秒停一下」。

正确的修法是**别让闭包依赖会变的值**——用函数式更新：

```tsx
useEffect(() => {
  const id = setInterval(() => {
    setCount(c => c + step)      // 只依赖 step，不依赖 count
  }, 1000)
  return () => clearInterval(id)
}, [step])                        // step 变了才重建
```

`setCount` 的函数式写法把「当前值」的读取推迟到更新真正应用的那一刻，闭包问题自动消失。这个技巧能解决大部分「定时器/回调读到旧值」。

## 二、依赖是对象时，会自己咬自己

```tsx
useEffect(() => {
  fetchPosts({ page, pageSize: 10 })
}, [page, { pageSize: 10 }])   // 每次渲染都是新对象字面量
```

上面这行甚至会直接死循环：每次渲染生成新对象 → 引用不同 → effect 重跑 → 请求回来 `setState` → 又渲染。

两种处理：

- **拆成原始值**：`[page, pageSize]`，把对象在 effect 里组装
- **把对象挪到 effect 内部或用 `useMemo`**：只有真正需要外部传入时才这么做

```tsx
useEffect(() => {
  const controller = new AbortController()
  fetchPosts({ page, pageSize: 10 }, { signal: controller.signal })
    .catch(err => { if (err.name !== 'AbortError') throw err })
  return () => controller.abort()      // 参数变了就取消上一轮
}, [page])
```

`AbortController` 比 `cancelled` 布尔标记更彻底：它真的会中断请求，而不是等响应回来再丢弃。

## 三、清理时机不是「卸载时」

这是第二个常见误解。清理函数在两种时机跑：

1. 依赖变化、effect 要重跑之前
2. 组件卸载时

也就是说，`[id]` 的 effect 如果 `id` 从 1 变到 2，清理会先跑（清掉 id=1 的订阅），再执行新的。写「只在卸载时清理」的假设，遇到 id 变化就会残留监听：

```tsx
useEffect(() => {
  const ws = new WebSocket(`/ws?room=${roomId}`)
  ws.onmessage = handle
  return () => ws.close()      // roomId 换房时也会先关掉旧的
}, [roomId])
```

如果清理漏了 `ws.close()`，切房间之后旧连接照样在推消息，表现为「消息重复」。

## 四、开发环境跑两遍，是在帮你抓 bug

`<StrictMode>` 下 effect 会「执行 → 清理 → 再执行」。这不是 React 抽风，是为了暴露「清理不干净」的问题：

- 订阅了但没退订 → 第二次执行时出现两个订阅
- 定时器没清 → 每秒触发两次
- 请求没取消 → 重复请求

第一次写的人常以为「加个 ref 判断一下只跑一次」就行：

```tsx
const didRun = useRef(false)
useEffect(() => {
  if (didRun.current) return      // 不要这么写
  didRun.current = true
  // ...
}, [])
```

这是在**掩盖问题**而不是修复：真正幂等的 effect 不怕跑两遍。加上这个判断，生产环境里依赖变化的场景反而会漏执行。

## 五、一个可操作的判断规则

写 effect 之前先问一句：**这段逻辑属于「同步外部世界」，还是「响应一次事件」**。

- 同步外部世界（订阅、连接、监听 DOM）：用 `useEffect`，清理要对称——建立什么就销毁什么
- 响应一次事件（点击后请求、提交后跳转）：**不要用 effect**，写在事件处理函数里

第二类是最容易写歪的。典型反例：

```tsx
// 提交成功后靠 effect 跳转
const [done, setDone] = useState(false)
useEffect(() => { if (done) navigate('/blog') }, [done, navigate])
```

直接在 `onSubmit` 里 `navigate` 就好。用 effect 中转多了一次渲染，还多了一个可能被 StrictMode 跑两次的状态。

## 六、依赖数组写不全怎么办

有时候确实想让 effect「读最新的值，但不要因为它的变化而重跑」。这时候用 ref 把最新值搬出去：

```tsx
function useLatest<T>(value: T) {
  const ref = useRef(value)
  ref.current = value        // 渲染阶段赋值（渲染阶段不触发副作用，允许）
  return ref
}

// 用法
const stepRef = useLatest(step)
useEffect(() => {
  const id = setInterval(() => setCount(c => c + stepRef.current), 1000)
  return () => clearInterval(id)
}, [])                        // 只在挂载时建立
```

这样「读最新值」和「重跑时机」被拆开了。代价是失去依赖数组的静态检查——所以只在确实需要时用，别把它当默认写法。

## 结语

清理为什么跑了两次，改一个变量为什么会重建整个 effect？先看依赖有没有变化、旧的同步什么时候结束，就有了排查方向。

> 学然后知不足，教然后知困。

我现在的习惯是先问「这个 effect 在跟谁同步」，再决定依赖里该放什么——而不是写完代码让 lint 帮我补。

---

参考资料：[React 官方文档 · 同步外部系统](https://react.dev/learn/synchronizing-with-effects) · [React 官方文档 · 移除不必要的 Effect](https://react.dev/learn/you-might-not-need-an-effect)
