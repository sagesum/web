import './footer.css'

/* 页脚
 *
 * 两行：第一行身份（版权 + 签名），第二行技术栈。
 * 备案号等 catandfish.asia 备案通过后，加到第二行右侧。
 */
export function Footer() {
    const year = new Date().getFullYear()

    return (
        <footer>
            <div className="footer-row">
                <span>© {year} CatAndFish</span>
                <span className="footer-motto">仍在学习，仍在写</span>
            </div>

            <div className="footer-row footer-meta">
                <span>React 19 · Egg.js · MySQL</span>
            </div>
        </footer>
    )
}
