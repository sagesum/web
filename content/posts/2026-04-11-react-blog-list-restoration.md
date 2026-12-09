---
title: 单页应用不会帮你管滚动位置
date: 2026-04-11T19:40:00
tags: frontend, react
---

在博客列表里选中「Unity」，往下翻几页，再点进一篇文章。读完按浏览器返回，应该回到原来的 Unity 列表，刚点过的文章也应该还在原来的位置。之前返回时，页面从第一页重新加载，读者得重新往下找。

只保存 `scrollY` 会遇到一个问题。返回时如果只有第一页，页面不够高，浏览器就滚不到原来的位置。先把离开前已经加载的几页补回来，记下的滚动位置才用得上。

## 标签放在 URL，列表进度跟着浏览历史走

标签放在 `/blog?tag=unity` 的查询参数里。链接可以分享，刷新也还能知道选了哪个标签。已经加载的文章、下一页页码、是否还有下一页，以及页面滚动位置，则放进内存缓存。

缓存以 React Router 的 `location.key` 为键。比如先打开一个 Unity 列表，再点其他标签，后来又点进一个新的 Unity 列表。两次 Unity 地址相同，但它们是不同的历史记录，各自的分页和滚动位置也可能不同。浏览器「返回」时拿回原来的历史项，就能查到对应的缓存。

## 先恢复卡片，再滚回去

`BlogResults` 挂载时直接从缓存初始化列表。命中缓存时把 `requestedPage` 初始化成 `null`，这样加载文章的 effect 不会先发一遍第一页请求。

```tsx
const [list, setList] = useState(() => getBlogListEntry(listKey)?.list ?? {
    items: [],
    nextPage: 1,
    hasMore: true,
})
const [requestedPage, setRequestedPage] = useState<number | null>(
    () => getBlogListEntry(listKey) ? null : 1,
)
```

列表滚动时更新缓存里的位置，点击文章时再记一次。返回列表后，缓存里的卡片参与首轮渲染，滚动组件在 `useLayoutEffect` 里读取同一条记录并调用 `window.scrollTo`。这样浏览器滚动时，页面已经有足够的内容。继续滚到底时，列表从缓存里的 `nextPage` 接着请求。

## 怎么验证返回用的是旧列表

打开 DevTools 的 Network，选一个标签，至少加载到第二页。点开一篇位置较靠下的文章，用浏览器返回，确认标签、卡片和位置都能恢复。看一下这一趟有没有为了恢复列表重新请求第一页，再继续往下滚，看下一次加载接的是第几页。

缓存只在当前页面会话的内存里，最多保留八条记录。整页刷新后会重新请求列表。刷新仍能选中 Unity，是因为标签在 URL 里。
