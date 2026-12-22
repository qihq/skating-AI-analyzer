"""Verify the first screen in Chrome with isolated A/B coach history reads."""
import re
import sys

from playwright.sync_api import expect, sync_playwright


base, course = sys.argv[1:3]
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page()
    page.on('pageerror', lambda error: print(f'Chrome: {error}', flush=True))
    endpoint = f'/api/analysis/{course}/clip-review'
    state = page.request.get(base + endpoint).json()
    a = state['clips'][state['active']]
    b = {**a, 'key': 'other-action'}
    actions = [a, b]

    def history(a, b):
        rows = []
        for clip, label in zip(actions, (a, b)):
            if label is None:
                continue
            time = clip['frames'][clip['review_range'][0]]['seek_time']
            rows.append(dict(fingerprint=label, clip=clip['key'], revision=clip['active_revision'], range=clip['review_range'],
                             current=clip is actions[0], times=clip['window'], mode='still_images', status='saved', model='fixture',
                             practice=dict(receipt=label, index=0, clip=clip['key'],
                             revision=clip['active_revision'], range=clip['review_range'], text=label, frames=[dict(time=time, label='F1')],
                             model='fixture', observed=label, limitation='', kind='ai')))
        return rows

    rows = history('练法 A', '练法 B')
    page.route(re.compile(re.escape(endpoint) + r'/coach-history(?:\?.*)?$'), lambda route: route.fulfill(json=rows))
    page.route(re.compile(re.escape(endpoint) + r'(?:\?.*)?$'), lambda route: route.fulfill(json={**state, 'clips': {c['key']: c for c in actions}}))
    page.route(re.compile(re.escape(endpoint) + r'/[^/]+/coach(?:\?.*)?$'), lambda route: route.fulfill(status=422, json={'detail': '此检查不发送素材'}))
    page.goto(f'{base}/analysis/{course}')
    practice = page.get_by_role('region', name='AI 练法', exact=True)
    expect(practice).to_contain_text('练法 A', timeout=5000)
    page.get_by_role('button', name='片段与 AI', exact=True).click()
    dropdown = page.locator('label').filter(has_text=re.compile('^片段')).locator('select')
    expect(dropdown.locator('option')).to_have_count(2, timeout=6000)
    dropdown.select_option(b['key'])
    expect(practice).to_contain_text('练法 B')
    expect(practice.get_by_role('link').first).to_have_attribute('href', re.compile('coach=.*B'))
    rows[:] = history('练法 A', None)
    page.reload()
    page.get_by_role('button', name='片段与 AI', exact=True).click()
    dropdown.select_option(b['key'])
    expect(practice).to_have_count(0)
    expect(page.get_by_text('当前动作待分析', exact=False)).to_be_visible()
    dropdown.select_option(a['key'])
    expect(practice).to_contain_text('练法 A')
    first, last = a['review_range']
    shorter = dict(a, review_range=[first + 1, last])
    page.route('**' + endpoint + '/*/review-range', lambda route: route.fulfill(
        json={**state, 'active': a['key'], 'clips': {a['key']: shorter, b['key']: b}}))
    page.get_by_role('button', name=f'采样帧 {first + 2}', exact=True).click()
    page.get_by_role('button', name='设为动作起点', exact=True).click()
    page.get_by_role('button', name='保存动作范围', exact=True).click()
    expect(practice).to_have_count(0)
    expect(page.get_by_text('当前动作待分析', exact=False)).to_be_visible()
    expect(page.get_by_label('本课已存 AI 回答').locator('option').filter(has_text='回执 练法 A')).to_have_count(1)
    print('Chrome: A / B / no B answer / back to A / changed range keeps old answer in history')
