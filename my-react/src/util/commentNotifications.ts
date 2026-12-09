export const COMMENTS_READ_KEY = 'myblog_comments_read_through'
export const COMMENTS_READ_EVENT = 'myblog:comments-read'

export function readCommentCursor() {
    const cursor = Number(localStorage.getItem(COMMENTS_READ_KEY))
    return Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0
}

export function markCommentsRead(latestId: number) {
    if (latestId <= readCommentCursor()) return
    localStorage.setItem(COMMENTS_READ_KEY, String(latestId))
    window.dispatchEvent(new Event(COMMENTS_READ_EVENT))
}
