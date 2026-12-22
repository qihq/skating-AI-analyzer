"""Read-only replay of two saved uploads on an isolated family server.

Usage: python scripts/check_coach_lesson_scope.py <base-url> <lesson-a> <lesson-b>

The lesson ids are passed in, so no household record ids live in the repository.
"""
import sys

import requests

base, a, b = sys.argv[1:4]
base = base.rstrip('/') + '/api/analysis/'
for lesson in (b, a, b):
    root = base + lesson + '/clip-review'
    state = requests.get(root).json()
    clip = state['clips'][state['active']]
    preview = requests.get(root + '/' + clip['key'] + '/coach', params=dict(
        mode='still_images', revision=clip['active_revision'], include_sequence='false'))
    preview.raise_for_status()
    saved = preview.json().get('saved')
    print(lesson[:8], preview.json()['status'])
    if saved:
        receipt = saved['fingerprint']
        codes = [requests.get(base + key + '/clip-review/coach-history', params={'receipt': receipt}).status_code
                 for key in (a, b)]
        print(receipt[:14], codes)
        assert codes == ([200, 404] if lesson == a else [404, 200])
    elif lesson == a:
        raise AssertionError('lost original lesson')
