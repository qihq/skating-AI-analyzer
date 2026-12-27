"""在电脑 Chrome 中检查手机、平板和桌面三种宽度；只读访问，不产生写入。"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect

BASE = os.environ['STUDIO_BASE'].rstrip('/')
OUT = Path(os.environ.get('STUDIO_SCREENS', Path(__file__).resolve().parents[2] / 'deliverables/family-studio/screens'))

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ['STUDIO_CHROME']) if 'STUDIO_CHROME' in os.environ else pw.chromium.launch(channel='chrome')
        for device, w, h in [('phone',390,844),('tablet',900,1100),('desktop',1440,960)]:
            page = browser.new_page(viewport={'width':w,'height':h},locale='zh-CN')
            writes, errors = [], []
            page.on('request', lambda req: writes.append(req.url) if req.method not in ('GET','HEAD','OPTIONS') else None)
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.goto(BASE + '/review')
            expect(page.get_by_role('heading',name='今日训练')).to_be_visible()
            expect(page.get_by_role('link',name='回看动作')).to_be_visible(timeout=18000)
            page.locator('.film-cover video').wait_for()
            expect(page.locator('.film-cover video')).to_have_js_property('readyState', 4, timeout=18000)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), device
            OUT.mkdir(exist_ok=True,parents=True)
            page.screenshot(path=OUT / f'{device}.png', animations='disabled')
            page.get_by_role('link',name='回看动作').click()
            expect(page.locator('.ice-media-player video')).to_be_visible()
            page.locator('.film-notes summary').click()
            expect(page.get_by_role('textbox',name='人工备注')).to_be_visible()
            page.goto(BASE + '/library')
            page.get_by_role('searchbox').fill('xyz_no_match_786')
            expect(page.get_by_text('没有找到视频')).to_be_visible()
            page.goto(BASE + '/upload')
            expect(page.get_by_role('button',name='保存到家庭片库',exact=True)).to_be_disabled()
            assert not writes and not errors,(writes,errors)
            print(device,w,h,'通过')
            page.context.close()
        browser.close()
