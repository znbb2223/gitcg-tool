"""Run with Python Playwright and a standalone dist directory, without a server."""
import json
import sys
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

root = Path(sys.argv[1]).resolve()
if root.is_file():
    import zipfile
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'release180'))
    from rebuild import aliases
    archive = zipfile.ZipFile(root)
    refs = aliases(archive.read('assets/images44.idx'))
origin = 'http://127.0.0.1:8765'
decks = 'gi-tcg-user-decks-v1'
learning = 'gi-tcg-ai-learning-v1'


def route(request):
    url = urlsplit(request.request.url)
    if root.is_file():
        import mimetypes
        name = unquote(url.path).lstrip('/')
        k = 'web/' + name
        k = 'assets/' + refs.get(k, k)
        if url.netloc != '127.0.0.1:8765' or k not in archive.NameToInfo:
            return request.abort()
        return request.fulfill(body=archive.read(k), content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')
    path = (root / unquote(url.path).lstrip('/')).resolve()
    if url.netloc != '127.0.0.1:8765' or not path.is_relative_to(root) or not path.is_file():
        return request.abort()
    request.fulfill(path=path)


def upload(field, data, note, text):
    page.locator(note).evaluate('el => el.textContent = ""')
    page.set_input_files(field, dict(name='test.json', mimeType='application/json',
                                     buffer=json.dumps(data).encode()))
    page.wait_for_function('([id,t]) => document.querySelector(id).textContent.includes(t)',
                           arg=[note, text])


def save(key, obj):
    page.evaluate('([k,v]) => localStorage.setItem(k, JSON.stringify(v))', [key, obj])


def load(key):
    return page.evaluate('k => JSON.parse(localStorage.getItem(k))', key)


def snapshot(version, games, wins, draws):
    stat = dict(games=games, wins=wins, draws=draws)
    return dict(kind='gi-tcg-ai-learning', version=1, gameVersion=version, games=games,
                cards={'1': stat}, characters={'2': stat}, versions={version: stat}, decks={})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
    context = browser.new_context(service_workers='block')
    context.route('**/*', route)
    page = context.new_page()
    page.goto(origin + '/hub.html')
    items = page.evaluate("async () => (await (await fetch('/data/deck-library.json')).json()).decks")
    unique = {}
    for d in items:
        fp = tuple(sorted(d['chars']) + sorted(d['cards']))
        unique.setdefault(fp, dict(chars=d['chars'], cards=d['cards']))
        if len(unique) == 401:
            break
    rows = list(unique.values())
    assert len(rows) == 401
    save(decks, rows[:399])
    upload('#importDecksFile', rows[398:], '#decksNote', '取消')
    assert load(decks) == rows[:399]
    upload('#importDecksFile', [rows[399]] * 2, '#decksNote', '新增 1 套')
    full = load(decks)
    assert len(full) == 400 and full[1:] == rows[:399]
    upload('#importDecksFile', [rows[400]], '#decksNote', '取消')
    assert load(decks) == full
    print('A: capacity and duplicates OK')
    current = snapshot('7.2.0', 10, 9, 0)
    save(learning, current)
    bundle = dict(kind='gi-tcg-ai-experience-bundle', version=2,
                  learning=snapshot('7.3.0', 6, 0, 6), aiSettings={'sim': {'test': True}})
    upload('#importAiFile', bundle, '#backupNote', '版本不同')
    assert load(learning) == current and load('gi-tcg-ai-settings-v2:sim') is None
    bundle['learning'] = snapshot('7.2.0', 6, 0, 6)
    upload('#importAiFile', bundle, '#backupNote', '导入完成')
    result = load(learning)
    for bucket in ['cards', 'characters', 'versions']:
        assert result[bucket] == current[bucket]
    print('B: whole records and version guard OK')
    page.close()
    page = context.new_page()
    page.goto(origin + '/index.html')
    messages = []
    page.on('dialog', lambda d: (messages.append(d.message), d.accept()))
    # Same deck with Ganyu replaced by Diona, retaining Ganyu's talent.
    code = 'AZFh4AIOAfGh4T4PBAHR8kMQBREh9KcQCzFh9bYQDEFR+bkQDIKBC8MRDaIhDMoRDbEB'
    page.fill('#deck0', code)
    page.fill('#deck1', code.replace('4AIO', '4AMO'))
    with page.expect_event('dialog'):
        page.click('.start-top')
    assert '211011' in messages[0] and '不匹配' in messages[0], messages
    assert page.is_visible('#deck1')
    print('C:', messages[0])
    if '--imports-only' in sys.argv:
        browser.close()
        sys.exit(0)
    for method in ['fast', 'deep']:
        context.close()
        context = browser.new_context(service_workers='block')
        context.route('**/*', route)
        page = context.new_page()
        page.on('pageerror', lambda error: print(error))
        page.goto(origin + '/deck-library.html')
        page.locator('#grid .deck').first.click()
        page.locator('[data-act=train]').first.evaluate('el => el.click()')
        page.fill('#trainGames', '2')
        page.select_option('#trainMethod', method)
        page.click('[data-act=trainStart]')
        page.wait_for_function('() => localStorage.getItem("gi-tcg-deck-train-v1") !== null', timeout=90000)
        target = next(iter(load('gi-tcg-deck-train-v1').values()))
        stats = list(load(learning)['decks'].values())
        assert target['games'] == 2 and sum(r['games'] for r in stats) == 4, stats
        assert sum(r['draws'] for r in stats) == 2 * target['draws'], stats
        assert sum(r['wins'] for r in stats) == 2 - target['draws'], stats
        print('D:', method, [(s['games'], s['wins'], s['draws']) for s in stats])
    browser.close()
