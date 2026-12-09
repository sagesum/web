import { useEffect } from 'react'
import type { RefObject } from 'react'

const READER_ID_KEY = 'myblog.readerId'

function getReaderId() {
    try {
        const stored = localStorage.getItem(READER_ID_KEY)
        if (stored && /^[a-f0-9]{32}$/.test(stored)) return stored

        const bytes = crypto.getRandomValues(new Uint8Array(16))
        const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
        localStorage.setItem(READER_ID_KEY, id)
        return id
    } catch {
        return undefined
    }
}

export function usePostRead(
    postId: string,
    bodyRef: RefObject<HTMLElement | null>,
    onRead: (postId: string, viewCount: number) => void,
) {
    useEffect(() => {
        const body = bodyRef.current
        if (!body || !getReaderId()) return

        let inFlight = false
        let stopped = false
        let frame: number | undefined
        let retryTimer: number | undefined

        async function recordRead() {
            const readerId = getReaderId()
            if (!readerId) {
                stopTracking()
                return
            }
            inFlight = true
            try {
                const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/read`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ readerId }),
                    keepalive: true,
                })
                if (response.ok) {
                    const { data } = await response.json()
                    if (!stopped) onRead(postId, data.viewCount)
                    stopTracking()
                } else if (response.status === 400 || response.status === 404) {
                    stopTracking()
                }
            } catch {
                // 网络恢复后仍可补记，服务端会对重试去重。
            } finally {
                inFlight = false
                if (!stopped) {
                    retryTimer = window.setTimeout(() => {
                        retryTimer = undefined
                        checkEnd()
                    }, 3_000)
                }
            }
        }

        const checkEnd = () => {
            if (stopped || frame !== undefined) return
            frame = window.requestAnimationFrame(() => {
                frame = undefined
                if (inFlight || retryTimer !== undefined || document.visibilityState !== 'visible') return
                const { bottom, height } = body.getBoundingClientRect()
                if (height > 0 && bottom <= window.innerHeight) void recordRead()
            })
        }

        const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(checkEnd)
        observer?.observe(body)
        window.addEventListener('scroll', checkEnd, { passive: true })
        window.addEventListener('resize', checkEnd)
        document.addEventListener('visibilitychange', checkEnd)
        checkEnd()

        function stopTracking() {
            stopped = true
            if (frame !== undefined) window.cancelAnimationFrame(frame)
            if (retryTimer !== undefined) window.clearTimeout(retryTimer)
            observer?.disconnect()
            window.removeEventListener('scroll', checkEnd)
            window.removeEventListener('resize', checkEnd)
            document.removeEventListener('visibilitychange', checkEnd)
        }

        return stopTracking
    }, [postId, bodyRef, onRead])
}
