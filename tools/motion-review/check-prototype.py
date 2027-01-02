"""在真实 Chrome 中检查隔离原型：默认暂停、视角、慢放、拖动、阶段跳转、骨骼、降级与窄屏。

用法：python tools/motion-review/check-prototype.py [--site <目录>] [--shots <截图目录>]
"""
import argparse
import functools
import http.server
import json
import pathlib
import socketserver
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory):
    httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(directory)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def clock(page):
    return page.locator(".motion-ref__clock b").inner_text()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=str(ROOT / "deliverables/family-studio/motion-prototype/site"))
    ap.add_argument("--shots", default=str(ROOT.parent / "skating-analyzer-v2-runtime/selfuse-review/r3-27995-accuracy-v31/images/motion-prototype"))
    args = ap.parse_args()
    site = pathlib.Path(args.site).resolve()
    shots = pathlib.Path(args.shots).resolve()
    shots.mkdir(parents=True, exist_ok=True)
    httpd, port = serve(site)
    base = f"http://127.0.0.1:{port}"
    report = {"checks": {}, "errors": []}

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, channel="chrome", args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        page = browser.new_page(viewport={"width": 1440, "height": 960}, locale="zh-CN")
        requests, errors = [], []
        page.on("request", lambda r: requests.append(r.url))
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{base}/prototype.html", wait_until="load")
        page.wait_for_selector(".motion-ref__loading", state="detached", timeout=25000)
        page.wait_for_timeout(400)
        report["checks"]["canvas_count"] = page.locator("canvas").count()
        report["checks"]["credit"] = page.locator(".motion-ref__credit").inner_text()
        t0 = clock(page)
        page.wait_for_timeout(700)
        report["checks"]["default_paused"] = {"t0": t0, "t1": clock(page), "still": t0 == clock(page)}
        page.screenshot(path=str(shots / "desktop-default.png"))

        page.get_by_role("button", name="骨骼", exact=True).click()
        page.wait_for_timeout(350)
        page.screenshot(path=str(shots / "desktop-skeleton.png"))
        page.get_by_role("button", name="穿衣简模", exact=True).click()

        page.locator(".motion-ref__phases button", has_text="落冰").click()
        page.wait_for_timeout(350)
        report["checks"]["phase_landing"] = {
            "clock": clock(page),
            "pill": page.locator(".motion-ref__phase").inner_text(),
            "pressed": page.locator(".motion-ref__phases button[aria-pressed=true]").inner_text().split("\n")[0],
        }
        page.screenshot(path=str(shots / "desktop-landing-side.png"))
        page.get_by_role("button", name="前", exact=True).click()
        page.wait_for_timeout(250)
        page.screenshot(path=str(shots / "desktop-landing-front.png"))
        page.get_by_role("button", name="后", exact=True).click()
        page.wait_for_timeout(250)
        page.screenshot(path=str(shots / "desktop-landing-back.png"))
        page.get_by_role("button", name="侧", exact=True).click()

        page.get_by_role("button", name="0.5 倍慢放").click()
        page.get_by_role("button", name="播放参考动画").click()
        page.wait_for_timeout(900)
        mid = clock(page)
        page.get_by_role("button", name="暂停参考动画").click()
        page.wait_for_timeout(250)
        paused = clock(page)
        page.wait_for_timeout(450)
        report["checks"]["play_slow_pause"] = {"mid": mid, "paused": paused, "held": paused == clock(page), "advanced": float(mid) > 1.59}

        page.locator("input[type=range]").evaluate("(el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }", 2.4)
        page.wait_for_timeout(250)
        report["checks"]["scrub"] = {"clock": clock(page), "pill": page.locator(".motion-ref__phase").inner_text()}

        page.get_by_role("button", name="主线请求：起跳").click()
        page.wait_for_timeout(250)
        report["checks"]["phase_request"] = {"clock": clock(page), "pill": page.locator(".motion-ref__phase").inner_text()}

        page.locator("canvas").evaluate("c => { const gl = c.getContext('webgl2'); const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); return !!ext; }")
        page.wait_for_selector(".motion-ref__fallback", timeout=5000)
        page.wait_for_timeout(400)
        fallback = page.locator(".motion-ref__fallback img")
        report["checks"]["context_lost"] = {
            "fallback_visible": page.locator(".motion-ref__fallback").is_visible(),
            "note": page.locator(".motion-ref__fallback-note").inner_text(),
            "img_src": fallback.get_attribute("src"),
            "img_width": fallback.evaluate("el => el.naturalWidth"),
        }
        page.screenshot(path=str(shots / "desktop-fallback.png"))
        page.get_by_role("button", name="前", exact=True).click()
        page.wait_for_timeout(500)
        report["checks"]["fallback_view_switch"] = {
            "img_src": page.locator(".motion-ref__fallback img").get_attribute("src"),
            "img_width": page.locator(".motion-ref__fallback img").evaluate("el => el.naturalWidth"),
        }
        page.locator(".motion-ref__phases button", has_text="落冰").click()
        page.wait_for_timeout(450)
        report["checks"]["fallback_phase_switch"] = {
            "img_src": page.locator(".motion-ref__fallback img").get_attribute("src"),
            "img_width": page.locator(".motion-ref__fallback img").evaluate("el => el.naturalWidth"),
            "pill": page.locator(".motion-ref__phase").inner_text(),
        }
        report["desktop"] = {
            "requests": sorted(set(requests)),
            "external": sorted({u for u in requests if not u.startswith(base) and not u.startswith("data:")}),
            "page_errors": errors,
        }
        page.context.close()

        # 窄屏与平板：无横向溢出、单个 WebGL canvas、离屏暂停
        for name, w, h in [("phone-320", 320, 700), ("phone-390", 390, 844), ("phone-430", 430, 900), ("tablet-900", 900, 1100)]:
            p = browser.new_page(viewport={"width": w, "height": h}, locale="zh-CN")
            errs = []
            p.on("pageerror", lambda e: errs.append(str(e)))
            p.goto(f"{base}/prototype.html", wait_until="load")
            p.wait_for_selector(".motion-ref__loading", state="detached", timeout=25000)
            p.wait_for_timeout(350)
            overflow = p.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            canvases = p.locator("canvas").count()
            if name == "phone-390":
                p.get_by_role("button", name="播放参考动画").click()
                p.wait_for_timeout(350)
                before = clock(p)
                p.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                p.wait_for_timeout(450)
                off_a = clock(p)
                p.wait_for_timeout(550)
                off_b = clock(p)
                p.evaluate("window.scrollTo(0, 0)")
                p.wait_for_timeout(550)
                resumed = clock(p)
                p.get_by_role("button", name="暂停参考动画").click()
                report["checks"]["offscreen_pause"] = {
                    "before": before, "offscreen_a": off_a, "offscreen_b": off_b, "stopped": off_a == off_b,
                    "resumed": resumed, "continued": float(resumed) > float(off_b),
                }
                p.locator(".motion-ref__phases button", has_text="落冰").click()
                p.wait_for_timeout(300)
            p.screenshot(path=str(shots / f"{name}.png"), full_page=False)
            report["checks"][name] = {"overflow_px": overflow, "canvas": canvases, "page_errors": errs}
            p.context.close()
        browser.close()

        # 无 WebGL：启动参数禁用 WebGL，直接用阶段图
        browser2 = pw.chromium.launch(headless=True, channel="chrome", args=["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"])
        p2 = browser2.new_page(viewport={"width": 390, "height": 844}, locale="zh-CN")
        errs2 = []
        p2.on("pageerror", lambda e: errs2.append(str(e)))
        p2.goto(f"{base}/prototype.html", wait_until="load")
        p2.wait_for_timeout(3500)
        visible = p2.locator(".motion-ref__fallback").is_visible() if p2.locator(".motion-ref__fallback").count() else False
        img = p2.locator(".motion-ref__fallback img")
        report["checks"]["no_webgl"] = {
            "fallback_visible": visible,
            "note": p2.locator(".motion-ref__fallback-note").inner_text() if visible else "",
            "img_src": img.get_attribute("src") if visible else "",
            "img_width": img.evaluate("el => el.naturalWidth") if visible else 0,
            "canvas": p2.locator("canvas").count(),
            "page_errors": errs2,
        }
        p2.screenshot(path=str(shots / "no-webgl-390.png"))
        browser2.close()

    httpd.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
