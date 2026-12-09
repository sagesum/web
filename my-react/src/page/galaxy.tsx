import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { DEFAULT_PARAMS, SMALL_PARAMS, kineticEnergy, seedPositions, step } from "../util/force.ts"
import type { SimLink, SimNode } from "../util/force.ts"
import './galaxy.css'

interface GraphNode {
    id: string
    title: string
    createTime: string
    viewCount: number
    wordCount: number
    keywords: string[]
}

interface GraphLink {
    source: string
    target: string
    weight: number
    shared: string[]
}

interface GraphData {
    nodes: GraphNode[]
    links: GraphLink[]
}

/* 主题色板：取站点现有的 token 色，保证跟深色主题是同一套语言。
   颜色不按"分类"硬编码，而是由文章的主关键词哈希决定 —— 主关键词相同
   的文章自然同色，配合弹簧力聚成一片。 */
const PALETTE = ['#22d3ee', '#a78bfa', '#4fd6c8', '#f7c56b', '#f472b6', '#7cc4ff']

function colorOf(node: GraphNode) {
    const key = node.keywords[0] ?? node.id
    let hash = 0
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0
    return PALETTE[hash % PALETTE.length]
}

/* 半径用开方映射：字数差 3 倍时半径只差 1.7 倍。
   直接线性映射会让长文变成巨球，把邻居全挡住。 */
function radiusOf(wordCount: number, min: number, max: number) {
    const t = Math.min(1, Math.max(0, (wordCount - 300) / 3600))
    return min + Math.sqrt(t) * (max - min)
}

// 画布窄于 620px 就换一套更紧凑的力参数
const paramsFor = (width: number) => (width < 620 ? SMALL_PARAMS : DEFAULT_PARAMS)

/* 静默跑一段时间让布局收敛，然后按包围盒把整张图居中。
 *
 * 为什么最后还要手动居中一次：力的平衡只保证"质心"待在画布中心，
 * 但质心是平均值，几个甩在外面的孤立节点就能把它拉偏，包围盒却还歪着。
 * 直接对齐包围盒中心，是确定性的一刀，不依赖收敛得好不好。 */
function settle(nodes: SimNode[], links: SimLink[], width: number, height: number) {
    const params = paramsFor(width)
    for (let i = 0; i < 1100; i++) step(nodes, links, params, width, height)

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const n of nodes) {
        if (n.x - n.radius < minX) minX = n.x - n.radius
        if (n.x + n.radius > maxX) maxX = n.x + n.radius
        if (n.y - n.radius < minY) minY = n.y - n.radius
        if (n.y + n.radius > maxY) maxY = n.y + n.radius
    }
    if (!Number.isFinite(minX)) return

    const dx = width / 2 - (minX + maxX) / 2
    const dy = height / 2 - (minY + maxY) / 2
    for (const n of nodes) {
        n.x += dx
        n.y += dy
        n.vx = 0
        n.vy = 0
    }
}

export function Galaxy() {
    const [graph, setGraph] = useState<GraphData | null>(null)
    const [error, setError] = useState("")
    const [hoverNode, setHoverNode] = useState<GraphNode | null>(null)
    const [activeCount, setActiveCount] = useState(0)

    const wrapRef = useRef<HTMLElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const tipRef = useRef<HTMLDivElement | null>(null)
    const navigate = useNavigate()

    useEffect(() => {
        let cancelled = false
        fetch('/api/graph', { headers: { Accept: 'application/json' } })
            .then(r => r.json().then(json => ({ ok: r.ok, json })))
            .then(({ ok, json }) => {
                if (cancelled) return
                if (!ok) { setError(json?.message ?? '星图加载失败'); return }
                setGraph(json.data as GraphData)
                setActiveCount((json.data as GraphData).links.length)
            })
            .catch(() => { if (!cancelled) setError('网络异常，请稍后重试') })
        return () => { cancelled = true }
    }, [])

    /* 整张图的可变状态全部塞进 ref。
       渲染循环每帧都要读写它们，走 useState 会触发 60 次/秒的 re-render，
       页面会直接卡死；只有"用户能看到的文字"才回到 state。 */
    const simRef = useRef<{
        nodes: SimNode[]
        links: SimLink[]
        meta: GraphNode[]
        hover: number
        width: number
        height: number
        startedAt: number
        calm: number
    }>({ nodes: [], links: [], meta: [], hover: -1, width: 0, height: 0, startedAt: 0, calm: 0 })

    const viewRef = useRef({ x: 0, y: 0, k: 1 })
    const dragRef = useRef<{ node: number; dx: number; dy: number; moved: boolean } | null>(null)
    const panRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)

    /* 悬停卡的位置不放 state：跟着鼠标动的话每秒要 re-render 几十次。
       坐标存 ref，直接改 DOM 的 transform。 */
    const posRef = useRef({ x: 0, y: 0 })

    const placeTip = useCallback(() => {
        const tip = tipRef.current
        if (!tip) return
        const { x, y } = posRef.current
        /* 靠右/靠下时翻到鼠标另一侧。用固定宽度估算而不是读 offsetWidth，
           读布局属性会强制同步 reflow，在 pointermove 里每秒做 60 次很亏。 */
        const flipX = x > window.innerWidth - 300
        const flipY = y > window.innerHeight - 130
        tip.style.transform = `translate3d(${flipX ? x - 292 : x + 16}px, ${flipY ? y - 106 : y + 16}px, 0)`
    }, [])

    /* 卡片是 hoverNode 出现时才挂载的，而 mousemove 里 setHoverNode 之后
       元素还不存在，直接写 style 会丢掉第一次定位 —— 卡片会闪在左上角。
       所以挂载完成后再补一次定位。 */
    useLayoutEffect(() => {
        if (hoverNode) placeTip()
    }, [hoverNode, placeTip])

    // 视口尺寸变化时重建画布尺寸，并把新节点撒到新的范围里
    useEffect(() => {
        const wrap = wrapRef.current
        const canvas = canvasRef.current
        if (!wrap || !canvas || !graph) return

        let raf = 0
        let disposed = false

        const fit = () => {
            /* 量的是 canvas 自己的盒子，不是外层 main：
               main 比 canvas 高 116px（顶部留给标题），拿 main 的尺寸做布局，
               图会被居中到一块看不见的区域里，视觉上永远偏上。 */
            const rect = canvas.getBoundingClientRect()
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            const width = Math.max(320, rect.width)
            const height = Math.max(320, rect.height)

            canvas.width = Math.floor(width * dpr)
            canvas.height = Math.floor(height * dpr)

            const sim = simRef.current
            sim.width = width
            sim.height = height

            if (sim.meta.length !== graph.nodes.length) {
                const seeds = seedPositions(graph.nodes.length, width, height)
                sim.meta = graph.nodes
                sim.nodes = graph.nodes.map((n, i) => ({
                    id: n.id,
                    x: seeds[i].x,
                    y: seeds[i].y,
                    vx: 0,
                    vy: 0,
                    radius: radiusOf(n.wordCount, 10, 25) * Math.max(0.62, Math.min(1, width / 900)),
                    pinned: false,
                }))
                const index = new Map(graph.nodes.map((n, i) => [n.id, i]))
                sim.links = graph.links
                    .map(l => ({ source: index.get(l.source) ?? -1, target: index.get(l.target) ?? -1, weight: l.weight }))
                    .filter(l => l.source >= 0 && l.target >= 0)

                /* 预热：力导向布局要几百帧才能收敛，如果把这个过程留给观众，
                   他看到的是节点慢慢爬了两三秒。这里先静默算 1100 帧
                   （37 个节点约 15ms），打开就是已经成形的关系图，
                   入场淡入负责"长出来"的观感，交互负责后续。 */
                settle(sim.nodes, sim.links, width, height)
                sim.calm = 90
                sim.startedAt = performance.now()
            }
            draw()
        }

        const ctx = canvas.getContext('2d')

        function draw() {
            if (!ctx) return
            const sim = simRef.current
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            const { width, height } = sim
            const view = viewRef.current

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            ctx.clearRect(0, 0, width, height)

            // 背景点阵：跟着视图一起缩放，放大时点距变宽，像在看星图而不是一张贴图
            const gap = 26 * view.k
            if (gap > 10) {
                ctx.fillStyle = 'rgba(56, 189, 248, 0.10)'
                const ox = ((view.x % gap) + gap) % gap
                const oy = ((view.y % gap) + gap) % gap
                for (let x = ox; x < width; x += gap) {
                    for (let y = oy; y < height; y += gap) {
                        ctx.fillRect(x, y, 1, 1)
                    }
                }
            }

            ctx.save()
            ctx.translate(view.x, view.y)
            ctx.scale(view.k, view.k)

            const hover = sim.hover
            const neighbors = new Set<number>()
            if (hover >= 0) {
                for (const l of sim.links) {
                    if (l.source === hover) neighbors.add(l.target)
                    if (l.target === hover) neighbors.add(l.source)
                }
            }

            // 入场：前 900ms 整体淡入，让节点"长出来"而不是突然出现
            const age = (performance.now() - sim.startedAt) / 900
            ctx.globalAlpha = Math.min(1, Math.max(0.15, age))

            // --- 连线 ---
            for (const l of sim.links) {
                const a = sim.nodes[l.source]
                const b = sim.nodes[l.target]
                if (!a || !b) continue

                const lit = hover >= 0 && (l.source === hover || l.target === hover)
                const dim = hover >= 0 && !lit

                /* 长边淡化：力平衡后偶尔会剩几条横穿整张画布的长线，
                   它们是权重最低的关联，画得太实会把视线引到错误的地方。
                   距离超过 220px 之后线性衰减，最低保留 0.2。 */
                const dist = Math.hypot(b.x - a.x, b.y - a.y)
                const fade = Math.max(0.25, Math.min(1, 1 - (dist - 220) / 900))

                ctx.strokeStyle = lit ? 'rgba(103, 232, 249, 0.9)' : 'rgba(56, 189, 248, 0.34)'
                ctx.globalAlpha = (dim ? 0.1 : (0.3 + l.weight * 1.1) * fade) * Math.min(1, age)
                ctx.lineWidth = lit ? 1.8 : 0.9 + l.weight * 1.5
                ctx.beginPath()
                ctx.moveTo(a.x, a.y)
                ctx.lineTo(b.x, b.y)
                ctx.stroke()
            }

            ctx.globalAlpha = 1

            // --- 标签排布：先算位置再统一画，避免文字互相压住 ---
            /* 逐个尝试放置，跟已放下的矩形相交就放弃这一条。
               顺序按"重要程度"：悬停的 > 邻居 > 半径大的，
               保证读者最想看的那个标题一定在，次要的自动让位。 */
            interface LabelBox { i: number; x: number; y: number; text: string; w: number }
            const boxes: LabelBox[] = []
            if (view.k > 0.72) {
                ctx.font = '12px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
                const weight = (i: number) =>
                    (i === hover ? 1e6 : neighbors.has(i) ? 1e5 : 0) + sim.nodes[i].radius

                const order = sim.nodes.map((_, i) => i).sort((a, b) => weight(b) - weight(a))
                for (const i of order) {
                    const n = sim.nodes[i]
                    const text = sim.meta[i].title.length > 10
                        ? `${sim.meta[i].title.slice(0, 10)}…`
                        : sim.meta[i].title
                    const w = ctx.measureText(text).width
                    /* 默认放右边；右边放不下就翻到左边，
                       否则贴近右边界的节点标签会被画布裁掉。 */
                    const right = n.x + n.radius + 7
                    const x = right + w > sim.width - 8 ? n.x - n.radius - 7 - w : right
                    const y = n.y - 7
                    const clash = boxes.some(b =>
                        x < b.x + b.w + 3 && x + w + 3 > b.x &&
                        y < b.y + 14 && y + 14 > b.y,
                    )
                    if (clash) continue
                    boxes.push({ i, x, y, text, w })
                }
            }

            // --- 节点 ---
            for (let i = 0; i < sim.nodes.length; i++) {
                const n = sim.nodes[i]
                const meta = sim.meta[i]
                const color = colorOf(meta)

                const isHover = i === hover
                const isNeighbor = neighbors.has(i)
                const dim = hover >= 0 && !isHover && !isNeighbor
                const r = n.radius * (isHover ? 1.16 : 1)

                ctx.globalAlpha = (dim ? 0.22 : 1) * Math.min(1, age)

                // 外发光：hover 和邻居更亮，用来把注意力引到相关的那一片
                ctx.shadowColor = color
                ctx.shadowBlur = isHover ? 26 : isNeighbor ? 16 : 8

                ctx.beginPath()
                ctx.arc(n.x, n.y, r, 0, Math.PI * 2)
                ctx.fillStyle = isHover ? color : `${color}44`
                ctx.fill()
                ctx.shadowBlur = 0
                ctx.lineWidth = isHover ? 2 : 1.2
                ctx.strokeStyle = color
                ctx.stroke()

                // 中心亮点，让球看起来是"发光的"而不是"涂了色的"
                ctx.beginPath()
                ctx.arc(n.x - r * 0.25, n.y - r * 0.25, r * 0.26, 0, Math.PI * 2)
                ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
                ctx.fill()
            }

            // --- 标签（画在节点之上，避免被邻居的球盖住）---
            for (const box of boxes) {
                const isHover = box.i === hover
                const dim = hover >= 0 && !isHover && !neighbors.has(box.i)
                ctx.globalAlpha = (dim ? 0.14 : isHover ? 1 : 0.6) * Math.min(1, age)
                ctx.font = `${isHover ? 13 : 12}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
                ctx.fillStyle = isHover ? '#e8f4ff' : 'rgba(206, 224, 244, 0.92)'
                ctx.textBaseline = 'middle'
                ctx.fillText(box.text, box.x, box.y + 7)
            }

            ctx.shadowBlur = 0
            ctx.globalAlpha = 1
            ctx.restore()
        }

        const loop = () => {
            if (disposed) return
            const sim = simRef.current
            if (document.hidden) { raf = requestAnimationFrame(loop); return }

            /* 收敛判断必须用"连续 N 帧静止"，不能用"当前动能小于阈值"：
               刚初始化时速度就是 0，动能自然为 0，用瞬时值会让动画在第一帧
               就被判定为已收敛，节点永远停在初始椭圆上，一步都不动。
               calm 是连续静止帧数，任何交互把它清零就等于唤醒。 */
            if (sim.calm < 90) {
                step(sim.nodes, sim.links, paramsFor(sim.width), sim.width, sim.height)
                sim.calm = kineticEnergy(sim.nodes) < 0.5 ? sim.calm + 1 : 0
            }
            draw()
            raf = requestAnimationFrame(loop)
        }

        const ro = new ResizeObserver(() => fit())
        ro.observe(canvas)
        fit()
        raf = requestAnimationFrame(loop)

        return () => {
            disposed = true
            cancelAnimationFrame(raf)
            ro.disconnect()
        }
    }, [graph])

    // 屏幕坐标 → 世界坐标（世界坐标是施加 translate/scale 之前的坐标系）
    const toWorld = useCallback((clientX: number, clientY: number) => {
        const canvas = canvasRef.current
        if (!canvas) return { x: 0, y: 0 }
        const rect = canvas.getBoundingClientRect()
        const view = viewRef.current
        return {
            x: (clientX - rect.left - view.x) / view.k,
            y: (clientY - rect.top - view.y) / view.k,
        }
    }, [])

    const hitTest = useCallback((wx: number, wy: number) => {
        const { nodes } = simRef.current
        // 从后往前找：后画的压在上面，命中优先给上层
        for (let i = nodes.length - 1; i >= 0; i--) {
            const n = nodes[i]
            const pad = 6
            if ((wx - n.x) ** 2 + (wy - n.y) ** 2 <= (n.radius + pad) ** 2) return i
        }
        return -1
    }, [])

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const sim = simRef.current

        if (dragRef.current) {
            const { x, y } = toWorld(e.clientX, e.clientY)
            const n = sim.nodes[dragRef.current.node]
            n.x = x - dragRef.current.dx
            n.y = y - dragRef.current.dy
            n.vx = 0
            n.vy = 0
            dragRef.current.moved = true
            sim.calm = 0        // 拖一个节点，整张图重新活过来
            return
        }

        if (panRef.current) {
            const view = viewRef.current
            view.x += e.clientX - panRef.current.x
            view.y += e.clientY - panRef.current.y
            panRef.current.x = e.clientX
            panRef.current.y = e.clientY
            panRef.current.moved = true
            return
        }

        const { x, y } = toWorld(e.clientX, e.clientY)
        const idx = hitTest(x, y)
        if (idx !== sim.hover) {
            sim.hover = idx
            setHoverNode(idx >= 0 ? sim.meta[idx] : null)
        }

        // tooltip 跟随鼠标：直接改 DOM 样式，不进 state，避免每一帧都 re-render
        posRef.current = { x: e.clientX, y: e.clientY }
        placeTip()
        const canvas = canvasRef.current
        if (canvas) canvas.style.cursor = idx >= 0 ? 'pointer' : 'grab'
    }

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        simRef.current.calm = 0
        const { x, y } = toWorld(e.clientX, e.clientY)
        const idx = hitTest(x, y)

        if (idx >= 0) {
            const n = simRef.current.nodes[idx]
            dragRef.current = { node: idx, dx: x - n.x, dy: y - n.y, moved: false }
            n.pinned = true
        } else {
            panRef.current = { x: e.clientX, y: e.clientY, moved: false }
        }
    }

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.releasePointerCapture?.(e.pointerId)

        if (dragRef.current) {
            const idx = dragRef.current.node
            const moved = dragRef.current.moved
            const n = simRef.current.nodes[idx]
            n.pinned = false
            // 松手给一点初速度，像把球甩出去
            n.vx *= 0.5
            n.vy *= 0.5
            dragRef.current = null

            // 没拖动就算点击，进文章
            if (!moved && simRef.current.meta[idx]) {
                navigate(`/blog/${simRef.current.meta[idx].id}`)
            }
            return
        }

        if (panRef.current) {
            const moved = panRef.current.moved
            panRef.current = null
            if (!moved) {
                simRef.current.hover = -1
                setHoverNode(null)
            }
        }
    }

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
        e.preventDefault()
        const view = viewRef.current
        const canvas = canvasRef.current
        if (!canvas) return
        const rect = canvas.getBoundingClientRect()
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top

        const next = Math.min(2.4, Math.max(0.45, view.k * (e.deltaY > 0 ? 0.92 : 1.08)))
        // 以鼠标位置为锚点缩放：先算鼠标在世界坐标里的位置，缩放后再把它挪回原处
        const wx = (px - view.x) / view.k
        const wy = (py - view.y) / view.k
        view.k = next
        view.x = px - wx * next
        view.y = py - wy * next
    }

    const resetView = () => {
        viewRef.current = { x: 0, y: 0, k: 1 }
        simRef.current.hover = -1
        setHoverNode(null)
        // 重新撒一次位置，等于把图重新排一遍
        const { nodes, links, width, height } = simRef.current
        const seeds = seedPositions(nodes.length, width, height)
        nodes.forEach((n, i) => {
            n.x = seeds[i].x
            n.y = seeds[i].y
            n.vx = 0
            n.vy = 0
        })
        settle(nodes, links, width, height)
        simRef.current.startedAt = performance.now()
        simRef.current.calm = 90
    }

    const totalWords = useMemo(
        () => (graph?.nodes ?? []).reduce((s, n) => s + n.wordCount, 0),
        [graph],
    )

    return (
        <main className="galaxy-page" ref={wrapRef}>
            <canvas
                ref={canvasRef}
                className="galaxy-canvas"
                onPointerMove={handlePointerMove}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerLeave={() => { simRef.current.hover = -1; setHoverNode(null) }}
                onWheel={handleWheel}
            />

            <header className="galaxy-head">
                <h2>知识星图</h2>
                <p>
                    {graph ? `${graph.nodes.length} 篇文章 · ${activeCount} 条关联` : '正在加载…'}
                    {totalWords > 0 && ` · ${Math.round(totalWords / 1000)}k 字`}
                </p>
                <div className="galaxy-actions">
                    <button type="button" onClick={resetView}>重新排列</button>
                </div>
            </header>

            <p className="galaxy-hint">拖拽节点 · 滚轮缩放 · 点击进入文章</p>

            {hoverNode && (
                <div className="galaxy-tip" ref={tipRef}>
                    <strong>{hoverNode.title}</strong>
                    <span>{hoverNode.wordCount} 字 · {hoverNode.viewCount} 次阅读</span>
                    <em>{hoverNode.keywords.slice(0, 4).join(' · ')}</em>
                </div>
            )}

            {error && <p className="galaxy-error">{error}</p>}
        </main>
    )
}
