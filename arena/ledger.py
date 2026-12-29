"""Serve new entry points from memory, with offline data from the verified release."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import hashlib, json, mimetypes, os, re, subprocess, zipfile

root = Path(__file__).resolve().parents[1]
web = root/'packages/standalone'
dep = Path(os.getenv('AI_DEPS', root))
apk = Path(os.environ['AI_APK_180'])
assert hashlib.sha256(apk.read_bytes()).hexdigest() == '652d41ccbd62b52ecb8f50bb2171f190e205a1518411781905d1cc0417d86a32'
z = zipfile.ZipFile(apk)
host = 'http://127.0.0.1:8765'
key = 'gi-tcg-ai-matches-v2'
old = 'gi-tcg-ai-learning-v1'
assets = {'/data/'+p.name:p.read_bytes() for p in (web/'public/data').glob('*.json')}
env = dict(os.environ,NODE_PATH=':'.join(str(dep/'packages'/p/'node_modules') for p in ['core','utils','typings','assets-manager','standalone']))
cmd = [str(dep/'node_modules/.pnpm/esbuild@0.25.12/node_modules/esbuild/bin/esbuild'),'--bundle','--format=esm','--platform=browser','--target=chrome120','--log-level=error',
       '--define:import.meta.env.DEV=false','--define:import.meta.env.PROD=true',
       '--alias:@gi-tcg/ai='+str(root/'packages/ai/src/index.ts'),
       '--alias:@gi-tcg/assets-manager='+str(Path(os.getenv('AI_BASE_180',root))/'packages/assets-manager/dist'),
       *['--alias:@gi-tcg/'+name+'='+str(root/'packages'/name/'dist') for name in ['core','data','utils','typings']]]
def build(*args,code=None):
    return subprocess.check_output(cmd+list(args),cwd=web,env=env,input=code)
for name in ['deck-library','lab','deck-train.worker','match-ledger','learning-storage']:
    assets['/src/'+name+'.ts']=build('src/'+name+'.ts')
hub = (web/'hub.html').read_text()
script = re.search(r'<script type="module">(.*?)</script>',hub,re.S)[1]
assets['/hub.html']=hub.replace(script,'import "/hub.js";').encode()
assets['/hub.js']=build('--loader=ts',code=script.encode())
for name in ['deck-library','lab']:
    assets['/'+name+'.html']=(web/(name+'.html')).read_bytes()
def serve(route):
    u=urlsplit(route.request.url)
    if u.netloc!='127.0.0.1:8765': return route.abort()
    path=u.path
    body=assets.get(path)
    if body is None:
        resource='assets/web'+path
        if resource not in z.NameToInfo: return route.abort()
        body=z.read(resource)
    mime='text/javascript' if path.endswith(('.js','.ts')) else mimetypes.guess_type(path)[0]
    route.fulfill(body=body,content_type=mime or 'application/octet-stream')

def exercise(pw,train=False):
    browser=pw.chromium.launch()
    ctx=browser.new_context(service_workers='block');ctx.route('**/*',serve)
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)[:150]))
    page.on('pageerror',lambda e:print('page error',e.stack[:450],flush=True))
    page.on('console',lambda m:print(m.text[:200],flush=True) if m.type=='error' and 'Failed to load' not in m.text else None)
    page.goto(host+'/hub.html')
    legacy=json.dumps(dict(kind='gi-tcg-ai-learning',version=1,games=70102,gameVersion='7.2.0',decks={},cards={},characters={}))
    page.evaluate('([k,v])=>localStorage.setItem(k,v)',[old,legacy])
    if not train:
        rows=page.evaluate('''async()=>{
          const m=await import('/src/match-ledger.ts');
          const [a,b]=(await (await fetch('/data/deck-library.json')).json()).decks.map(d=>({characters:d.chars,cards:d.cards}));
          const outcomes=[0,1,null,0].map((winner,i)=>({winner,index:0,seed:i+1}));
          const rows=m.appendMatches(['fast','deep'].flatMap(mode=>m.trainingBatch(a,[b],outcomes,mode)));
          const reversed={...rows[0],decks:rows[0].decks.map(d=>({...d,cards:[...d.cards].reverse()}))};
          if(m.union(rows,[reversed]).length!==8)throw Error('order');
          return rows;
        }''')
    for mode,n in ([('fast',4),('deep',8)] if train else []):
        page.goto(host+'/deck-library.html');page.locator('#grid .deck').first.click(timeout=10000)
        page.locator('[data-act=train]').first.evaluate('el=>el.click()');page.fill('#trainGames','4');page.select_option('#trainMethod',mode)
        page.click('[data-act=trainStart]');page.wait_for_function('()=>/训练完成|未保存|未写入/.test(document.querySelector("#trainProgress").textContent)',timeout=90000)
        print(mode,page.locator('#trainProgress').text_content(),flush=True)
        rows=page.evaluate('k=>JSON.parse(localStorage.getItem(k))',key)
        assert len(rows)==n and len({r['id'] for r in rows})==n and all(r['mode']==mode for r in rows[-4:])
        assert page.evaluate('k=>localStorage.getItem(k)',old)==legacy
    page.goto(host+'/lab.html');print('lab',page.locator('#expStat').text_content());assert '8 局' in page.locator('#expStat').text_content()
    page.locator('#resetResultFilter').evaluate('el=>el.click()')
    page.goto(host+'/hub.html');assert '8 局' in page.locator('#expGames').text_content()
    result=page.evaluate('''async()=>{
      const m=await import('/src/match-ledger.ts'), storage=await import('/src/learning-storage.ts');
      const check=(v,name)=>{if(!v)throw Error(name)};
      const rows=m.readMatches(), sample=rows[0];
      const matches=[0,1,null].map((winner,i)=>({...sample,winner,id:m.newId(),decks:[sample.decks[0],sample.decks[0]]}));
      const full=m.summarize(matches),d=Object.values(full.decks)[0];
      check(full.games===3&&d.games===6&&d.wins===2&&d.draws===2,'mirror');
      check(Object.values(full.cards).every(c=>c.games===6),'card copies');
      const other={...sample,id:m.newId(),rules:'7.2.0'},open={...sample,id:m.newId(),mode:'open-ai-ai'};
      const split=m.union(rows,[open,other],rows);check(split.length===10&&m.summarize(split).games===8&&m.summarize(split,'7.2.0').games===1,'split');
      const saved=storage.exportExperience();check(storage.importExperience(saved).games===8&&storage.exportExperience()===saved,'roundtrip');
      const old=localStorage.getItem(m.LEDGER);let rejected=0;
      for(const row of [{...sample,seed:sample.seed+1},{...sample,winner:9},{...sample,decks:[]}]){
        try{m.appendMatches([other,row])}catch{rejected++}
      }
      check(rejected===3&&localStorage.getItem(m.LEDGER)===old,'preflight');
      let failed=false;try{m.commitBackup(new Map([[m.LEDGER,'[]'],['overflow','a'.repeat(12*1024*1024)]]))}catch{failed=true}
      check(failed&&localStorage.getItem(m.LEDGER)===old,'rollback');
      const stats=m.summarize(rows),decks=Object.values(stats.decks),sum=k=>decks.reduce((n,r)=>n+r[k],0),draws=rows.filter(r=>r.winner===null).length;
      check(stats.games===8&&sum('games')===16&&sum('wins')===8-draws&&sum('draws')===2*draws,'totals');
      return {games:stats.games,appearances:sum('games'),wins:sum('wins'),draws,rejected,rollback:failed};
    }''');print(json.dumps(result))
    def upload(bundle,note):
        page.locator('#backupNote').evaluate('el=>el.textContent=""')
        page.set_input_files('#importAiFile',dict(name='test.json',mimeType='application/json',buffer=json.dumps(bundle).encode()))
        page.wait_for_function('t=>document.querySelector("#backupNote").textContent.includes(t)',arg=note,timeout=5000)
    bundle=dict(kind='gi-tcg-ai-experience-bundle',version=3,matches=rows)
    upload(dict(bundle,learning=dict(gameVersion='7.3.0'),matches=[dict(rows[0],id='c'*32)]),'版本不同')
    upload(dict(bundle,matches=[dict(rows[0],seed=0)]),'导入失败')
    upload(dict(kind=bundle['kind'],version=2,aiSettings={'sim':{'delayMs':444}}),'新增 0 局')
    assert page.evaluate('JSON.parse(localStorage.getItem("gi-tcg-ai-settings-v2:sim")).delayMs')==444
    assert page.evaluate('localStorage.getItem("gi-tcg-ai-settings-v3:sim")') is None
    page.goto(host+'/hub.html')
    upload(bundle,'新增 0 局')
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k))',key)==rows
    assert page.evaluate('k=>localStorage.getItem(k)',old)==legacy
    assert not errors,errors
    print('PASS:', 'multi-worker' if train else 'synthetic', 'ledger, lab, hub, rollback and old storage')
    browser.close()

if __name__ == '__main__':
    import sys
    with sync_playwright() as pw:
        exercise(pw,train=sys.argv[1:]==['--train'])
