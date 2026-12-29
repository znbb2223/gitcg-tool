from ledger import assets, build, serve, sync_playwright, host, json, root
from collections import Counter
from pathlib import Path
import os

inputs=Path(os.environ['AI_CATALOG_INPUTS'])
rows=json.loads(assets['/data/deck-library.json'])['decks']
summary=json.loads((inputs/'summary.json').read_text())
assert len(rows)==summary['total'] and all(not any(k in r for k in ('winRate','games','rawWinRate','style','tier','styleGap','counters','counteredBy')) for r in rows)
print(Counter(r['source'] for r in rows))
assets['/keys.js']=build('--loader=ts',code=b'''export {codeKey,deckKey} from './src/deck-identity.ts';export {staticEncode,staticDecode} from '../assets-manager/src/sharing.ts';''')
with sync_playwright() as pw:
    b=pw.chromium.launch();ctx=b.new_context(service_workers='block');ctx.route('**/*',serve)
    p=ctx.new_page();errors=[];p.on('pageerror',lambda e: errors.append(str(e)[:140]));p.set_default_timeout(10000)
    p.goto(host+'/hub.html')
    codes=[json.loads(line)['code'] for line in (inputs/'mys.jsonl').read_text().splitlines()]
    codes.extend(x['code'] for x in json.loads((inputs/'verified.json').read_text()))
    variant=p.evaluate('''async codes=>{
      const {staticEncode,staticDecode,codeKey,deckKey}=await import('/keys.js');
      const rows=(await (await fetch('/data/deck-library.json')).json()).decks;
      const keys=new Set(rows.map(r=>deckKey(r.chars,r.cards)));
      if(keys.size!==rows.length||!codes.every(c=>keys.has(codeKey(c))))throw Error('missing');
      for (const r of rows){
        const k=codeKey(r.code), d=staticDecode(r.code,{requireComplete:true});
        const v=staticEncode({...d,cards:[...d.cards].reverse()});
        const offset=btoa([...atob(v)].map(c=>String.fromCharCode((c.charCodeAt(0)+7)%256)).join(''));
        if(!k||k!==deckKey(r.chars,r.cards)||k!==codeKey(v)||k!==codeKey(offset)||k===deckKey([...r.chars].reverse(),r.cards)||k===deckKey(r.chars,[999999,...r.cards.slice(1)]))throw Error('key mismatch');
      }
      return staticEncode({characters:rows.at(-1).chars,cards:[...rows.at(-1).cards].reverse()});
    }''',codes)
    p.goto(host+'/deck-library.html');print('errors',errors,flush=True);p.locator('#grid .deck').first.wait_for();p.fill('#q',variant);p.wait_for_function('()=>document.querySelectorAll("#grid .deck").length===1');p.locator('#grid .deck').first.click();assert p.locator('#deckCode').text_content()==rows[-1]['code'];assert '暂无对战记录' in p.locator('.dfoot .wmeta').text_content()
    assert p.locator('.bili-source').count()>0
    p.goto(host+'/deck-library.html');p.locator('#grid .deck').first.wait_for()
    p.click('#openFilter');p.click('[data-tab-key="source"]')
    chip=p.locator('.fchip[data-value="bilijun"]')
    assert int(chip.locator('i').text_content())==summary['biliDecks']
    chip.click();p.click('#filterApply');assert f"筛选出 {summary['biliDecks']} 套" in p.locator('#resultLine').text_content()
    assert all('比利君' in x for x in p.locator('#grid .deck .brow').all_text_contents())
    print('source filter',p.locator('#resultLine').text_content())
    p.goto(host+'/deck-library.html');p.locator('#grid .deck').first.wait_for();p.fill('#q','比利君');p.wait_for_function('()=>document.querySelector("#grid .deck .brow")?.textContent.includes("比利君")')
    p.goto(host+'/lab.html');assert '0 局' in p.locator('#expStat').text_content();assert not errors,errors
    assert p.evaluate('localStorage.getItem("gi-tcg-ai-matches-v2")') is None
    print('PASS:',len(codes),'codes',len(rows),'keys, reverse order, offset, negative controls, creator and zero-game UI');b.close()
