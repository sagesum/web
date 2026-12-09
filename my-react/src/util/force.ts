/* 力导向布局。
 *
 * 一句话：每个节点受三种力的合力，按帧积分出位置。
 *   1. 斥力  —— 任何两个节点都互相推开（库仑力，与距离平方成反比）
 *   2. 弹簧  —— 有连线的两个节点互相拉近（胡克定律，与偏离目标长度的量成正比）
 *   3. 向心  —— 所有节点被轻轻拉向画布中心，防止整张图漂出屏幕
 *
 * 节点少（几十个）的时候不需要 Barnes-Hut 四叉树，O(n²) 两两算完事，
 * 这正是"先能跑起来，再谈优化"的顺序。
 */

export interface SimNode {
    id: string
    x: number
    y: number
    vx: number
    vy: number
    radius: number
    pinned: boolean
}

export interface SimLink {
    source: number
    target: number
    weight: number
}

export interface SimParams {
    repulsion: number
    spring: number
    linkDistance: number
    centering: number
    damping: number
    maxSpeed: number
}

export const DEFAULT_PARAMS: SimParams = {
    repulsion: 4200,
    spring: 0.015,
    linkDistance: 190,
    /* 椭圆约束的刚度：偏离目标轮廓 20% 时给出 0.048 的每帧加速度，
       跟节点间斥力是同一量级，两边才掰得动。 */
    centering: 0.24,
    damping: 0.86,
    maxSpeed: 14,
}

/* 手机上画布只有 390×520，还用桌面的距离参数会挤成一团：
   linkDistance 和斥力都要按画布面积缩，不然节点间距大于画布半径。 */
export const SMALL_PARAMS: SimParams = {
    ...DEFAULT_PARAMS,
    repulsion: 1500,
    linkDistance: 104,
    centering: 0.34,
}

/* 初始位置沿一个椭圆撒开，而不是全堆在圆心。
   全在圆心的话第一帧距离接近 0，斥力会算出一个巨大的数，整张图直接被弹飞。 */
export function seedPositions(count: number, width: number, height: number): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = []
    const rx = width * 0.34
    const ry = height * 0.36
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2
        const jitter = 0.82 + ((i * 37) % 100) / 100 * 0.36
        out.push({
            x: width / 2 + Math.cos(angle) * rx * jitter,
            y: height / 2 + Math.sin(angle) * ry * jitter,
        })
    }
    return out
}

export function step(
    nodes: SimNode[],
    links: SimLink[],
    params: SimParams,
    width: number,
    height: number,
) {
    const cx = width / 2
    const cy = height / 2

    // --- 1. 斥力：两两互推 ---
    for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j]
            let dx = b.x - a.x
            let dy = b.y - a.y
            let d2 = dx * dx + dy * dy

            // 两个节点几乎重合时给一个确定的微小偏移，避免除零和 NaN
            if (d2 < 0.01) {
                dx = (i % 2 ? 1 : -1) * 0.5
                dy = (j % 2 ? 1 : -1) * 0.5
                d2 = 0.5
            }

            /* 距离下限取两半径之和：再近就不用继续变大了，
               否则节点一重叠斥力会瞬间到几千，肉眼看到的是"抽搐"。 */
            const minD = (a.radius + b.radius) * 1.15
            const d = Math.max(Math.sqrt(d2), minD)
            const force = (params.repulsion * a.radius * b.radius) / (d * d * 400)
            const fx = (dx / d) * force
            const fy = (dy / d) * force

            a.vx -= fx
            a.vy -= fy
            b.vx += fx
            b.vy += fy
        }
    }

    // --- 2. 弹簧：有连线的拉近 ---
    for (const link of links) {
        const a = nodes[link.source]
        const b = nodes[link.target]
        if (!a || !b) continue

        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 0.01

        /* 关联越强的两篇，期望距离越短。
           weight 在 0.1~0.5 之间，映射到 0.62~1 倍基准长度。 */
        const desired = params.linkDistance * (1 - Math.min(link.weight, 0.6) * 0.63)
        const force = (d - desired) * params.spring
        const fx = (dx / d) * force
        const fy = (dy / d) * force

        a.vx += fx
        a.vy += fy
        b.vx -= fx
        b.vy -= fy
    }

    // --- 3. 椭圆向心 + 4. 积分 ---
    /* 不用「所有点拉向圆心」：那种向心力与距离成正比，而斥力与距离平方成反比，
       远端的斥力几乎为零，结果整张图会缩成中心一小团。

       也不能用正圆环：画布是 1126×810 的横向矩形，正圆直径只能取短边，
       左右必然各空出近 200px。所以约束做成椭圆 —— 横轴按宽度、纵轴按高度
       各取一个比例，图的形状跟画布一致，四个方向同时贴边。 */
    const rx = width * 0.44
    const ry = height * 0.40

    /* 质心居中：弹簧只把"有连线的那几篇"拉到一起，如果这些文章恰好集中在
       某一侧，整张图的重心就会偏移，看起来左边挤满、右边空着。
       这里算出所有节点的质心，给每个节点加一个同向的小漂移，
       形状完全不变，只是整体挪回画布中心。 */
    let mx = 0
    let my = 0
    for (const node of nodes) {
        mx += node.x
        my += node.y
    }
    if (nodes.length > 0) {
        mx /= nodes.length
        my /= nodes.length
    }
    const driftX = (cx - mx) * 0.005
    const driftY = (cy - my) * 0.005

    for (const node of nodes) {
        if (node.pinned) {
            node.vx = 0
            node.vy = 0
            continue
        }

        /* 归一化到单位圆：nd = 1 恰好落在椭圆上，>1 在外面，<1 在里面。
           这样"离边界多远"对长短轴是一致的，不需要分别调两套参数。 */
        const nx = (node.x - cx) / rx
        const ny = (node.y - cy) / ry
        const nd = Math.hypot(nx, ny) || 0.001
        const push = (nd - 1) * params.centering

        node.vx -= (nx / nd) * push
        node.vy -= (ny / nd) * push
        // 质心偏左时 driftX 为正，把整张图往右挪
        node.vx += driftX
        node.vy += driftY

        node.vx *= params.damping
        node.vy *= params.damping

        // 限速：防止某一帧算出的合力过大把节点甩出画布
        const speed = Math.hypot(node.vx, node.vy)
        if (speed > params.maxSpeed) {
            node.vx = (node.vx / speed) * params.maxSpeed
            node.vy = (node.vy / speed) * params.maxSpeed
        }

        node.x += node.vx
        node.y += node.vy

        // 软边界：碰到边缘就停在边上，并把速度吃掉一半
        // pad 留得比半径大一圈，给右侧的文字标签腾地方，不然标签会被画布切掉
        const pad = node.radius + 16
        if (node.x < pad) { node.x = pad; node.vx *= -0.4 }
        if (node.x > width - pad) { node.x = width - pad; node.vx *= -0.4 }
        if (node.y < pad) { node.y = pad; node.vy *= -0.4 }
        if (node.y > height - pad) { node.y = height - pad; node.vy *= -0.4 }
    }
}

/* 系统动能。用来判断"这张图是不是已经安静下来了"，
   收敛后就可以停掉 rAF，省电。 */
export function kineticEnergy(nodes: SimNode[]) {
    let sum = 0
    for (const n of nodes) sum += n.vx * n.vx + n.vy * n.vy
    return sum
}
