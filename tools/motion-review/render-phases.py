"""从隔离原型构建产物生成 Axel 阶段图（前/侧/后 × 六个阶段）。

用法：python tools/motion-review/render-phases.py --site deliverables/family-studio/motion-prototype/site \
        [--out frontend/family-studio/motion/public/motion/reference/v1/phases] [--chrome <路径>]
依赖：playwright（本机已装）、Pillow；只用本机回环临时端口读取静态产物，不发外部请求。
"""
import argparse
import functools
import http.server
import io
import json
import pathlib
import socketserver
import threading
import time

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
PHASES = [
    ("approach", 0.0, 0.34),
    ("crouch", 0.34, 0.76),
    ("takeoff", 0.76, 0.98),
    ("rotation", 0.98, 1.59),
    ("landing", 1.59, 2.03),
    ("exit", 2.03, 2.9),
]
VIEWS = ["front", "side", "back"]
W, H = 420, 560


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory):
    handler = functools.partial(Quiet, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=str(ROOT / "deliverables/family-studio/motion-prototype/site"))
    ap.add_argument("--out", default=str(ROOT / "frontend/family-studio/motion/public/motion/reference/v1/phases"))
    ap.add_argument("--chrome", default=None)
    ap.add_argument("--quality", type=int, default=72)
    args = ap.parse_args()
    site = pathlib.Path(args.site).resolve()
    out = pathlib.Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    httpd, port = serve(site)
    report = []
    errors = []
    with sync_playwright() as pw:
        launch = {"channel": "chrome"} if not args.chrome else {"executable_path": args.chrome}
        browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"], **launch)
        page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1, locale="zh-CN")
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        for vid in VIEWS:
            for pid, start, end in PHASES:
                t = round((start + end) / 2, 3)
                url = f"http://127.0.0.1:{port}/prototype.html?still=1&view={vid}&mode=clothed&time={t}"
                page.goto(url, wait_until="load")
                try:
                    page.wait_for_function("document.documentElement.dataset.motionReady === '1'", timeout=25000)
                except Exception as exc:
                    state = page.evaluate("document.documentElement.dataset.motionReady || 'pending'")
                    raise SystemExit(f"阶段图渲染未就绪：{pid}-{vid} state={state} errors={errors} {exc}")
                png = page.screenshot(type="png")
                img = Image.open(io.BytesIO(png)).convert("RGB")
                target = out / f"{pid}-{vid}.webp"
                quality = args.quality
                while True:
                    buf = io.BytesIO()
                    img.save(buf, format="WEBP", quality=quality, method=6)
                    data = buf.getvalue()
                    if len(data) <= 120 * 1024 or quality <= 20:
                        break
                    quality -= 6
                target.write_bytes(data)
                report.append({"file": target.name, "phase": pid, "view": vid, "time": t, "bytes": len(data), "width": W, "height": H, "quality": quality})
        browser.close()
    httpd.shutdown()
    report.sort(key=lambda r: r["file"])
    print(json.dumps({"images": report, "count": len(report), "first": report[0], "maxBytes": max(r["bytes"] for r in report), "totalBytes": sum(r["bytes"] for r in report), "pageErrors": errors}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
