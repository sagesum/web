/* 时间格式化：后端返回的是 UTC ISO 串，这里按浏览器本地时区显示 */

const pad = (n: number) => String(n).padStart(2, '0')

export function formatDate(iso: string) {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDateTime(iso: string) {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
