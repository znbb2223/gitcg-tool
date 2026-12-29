"""Unsigned 183 assembly. Only allowlisted data is read from the newer release."""
from pathlib import Path
import hashlib, json, subprocess, sys, zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'release180'))
import rebuild as r
from rebuild import check, sha

PUBLIC = ROOT/'packages/standalone/public'
DATA = {
    'data/deck-library.json': '27c9ff0afb945ed1324902b958e56fea5622d9ef034caeca666a4d8013f123f5',
    'data/random-decks.json': '69daea4c44f89e92839b8aeaa6425c18b79dda04c0ac49b2687172bd6c28e9ff',
    'data/deck-index.json': 'c55f9807cf5cd5dfacbcb9264314f398544ae47b529fa72dfb4bea79e7647614',
    'assets-local/api/v5/image/raw/UI_Gcg_Buff_Common_More.webp': '940d281bfe3ba63215ced285faf2c1256cbe5b37f0660c30fb372ca7e2c84d10',
}
TIERS = {'web':120, 'tier105':105, 'tier83':83}
CODE = {'.css','.js','.mjs','.html'}


def original(base):
    with base.open('rb') as f:
        check(hashlib.file_digest(f,'sha256').hexdigest()==r.EXPECTED, 'wrong 180 APK')
    return zipfile.ZipFile(base)


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        check(path.read_bytes()==data, f'conflicting input: {path}')
    else:
        with path.open('xb') as f:
            f.write(data)


def restore(base, release):
    with original(base) as z:
        r.restore(z)
    for f in (PUBLIC.parent/'src/board-art/matched').rglob('*.webp'):
        put(PUBLIC/'assets/board-art'/f.relative_to(PUBLIC.parent/'src/board-art'), f.read_bytes())
    with zipfile.ZipFile(release) as z:
        refs = r.aliases(z.read('assets/images44.idx'))
        for name, digest in DATA.items():
            key = 'web/'+name
            data = z.read('assets/'+refs.get(key,key))
            check(sha(data)==digest, name)
            put(PUBLIC/name, data)
    rows = json.loads((PUBLIC/'data/deck-library.json').read_bytes())['decks']
    decks = [dict(id=d['id'],characters=d['chars'],cards=d['cards'],code=d['code'],source=d['source'],
                  subject='',tags=[],strategy='',popularity=0) for d in rows]
    src = ROOT/'packages/ai/src/data/deck-library.ts'
    text = src.read_text().split('export const DECK_LIBRARY:')[0]
    text += 'export const DECK_LIBRARY: LibraryDeck[] = '+json.dumps(decks,ensure_ascii=False,separators=(',',':'))+';\n'
    check(sha(text.encode())=='6025d39ea96724608829bf64bc1bb43101630313df1de0634402db0c5cc077df','library generation')
    if src.read_text()!=text:
        check(src.read_text()==text.split(' = [')[0]+' = [];\n','local deck source changed')
        src.write_text(text)


def audit(apk, files):
    with zipfile.ZipFile(apk) as z:
        keys = [k for k in z.namelist() if not k.startswith('META-INF/')]
        check(len(keys)==len(files) and set(keys)==files.keys(),'unexpected payload')
        for key, data in files.items():
            check(z.read(key)==data, key)


def assemble(base, folders, work):
    subprocess.run([sys.executable,'-B',ROOT/'scripts/sync-dev-docs.py','--check'],check=True)
    work.mkdir(parents=True)
    files = r.compile_android(work)
    with original(base) as z:
        for key,digest in r.read('payload.json').items():
            data = z.read(key)
            check(sha(data)==digest,key)
            if key.startswith('assets/web/') and key.endswith(('.json','.webp','.png','.svg')):
                files[key] = data
        for src,dst in r.aliases(z.read('assets/images44.idx')).items():
            files['assets/'+src] = files['assets/'+dst]
    for f in (ROOT/'android/dev-docs').iterdir():
        check(f.is_file() and not f.is_symlink(),f.name)
        files['assets/dev-docs/'+f.name] = f.read_bytes()
    for tier,level in TIERS.items():
        folder = folders[level]
        prefix = 'assets/'+tier+'/'
        for f in sorted(folder.rglob('*')):
            if not f.is_file():
                continue
            rel = f.relative_to(folder).as_posix()
            data = f.read_bytes()
            code = f.suffix in CODE
            key = (prefix if code else 'assets/web/')+rel
            check(code or f.suffix in {'.webp','.png','.svg'} or rel in DATA,rel)
            if rel in DATA:
                check(sha(data)==DATA[rel],rel)
            elif key in files:
                check(files[key]==data,key)
            if rel=='about.html':
                data = (PUBLIC/rel).read_bytes()
            if rel in ('about.html','hub.html'):
                check(b'0.11.183' in data and b'7.3.0' in data,rel)
            files[key] = data
        check(files[prefix+'index.html'].count(b'href="/board')==17,tier)
        check(sum(k.startswith(prefix+'assets/duel.worker-') for k in files)==1,tier)
        check(files[prefix+'about.html']==(PUBLIC/'about.html').read_bytes(),tier)
    for name,digest in DATA.items():
        check(sha(files['assets/web/'+name])==digest,name)
    images = {k[7:]:sha(data) for k,data in files.items() if k.endswith('.webp')}
    files['assets/images44.idx'] = r.make_index(images)
    refs = r.aliases(files['assets/images44.idx'])
    for src,dst in refs.items():
        check(files.pop('assets/'+src)==files['assets/'+dst],src)
    print('payload',len(files),'logical WebP',len(images),'aliases',len(refs),flush=True)
    with zipfile.ZipFile(work/'unsigned.apk','x') as out:
        for k,v in files.items():
            out.writestr(k,v,zipfile.ZIP_STORED if k.endswith(('.webp','.png','.arsc','.idx')) else zipfile.ZIP_DEFLATED)
    aligned = work/'aligned.apk'
    subprocess.run(['zipalign','4',work/'unsigned.apk',aligned],check=True)
    subprocess.run(['zipalign','-c','4',aligned],check=True)
    audit(aligned,files)
    return files,images


if __name__=='__main__':
    mode, old, new = sys.argv[1:]
    if mode=='restore':
        restore(Path(old),Path(new))
    elif mode=='assemble':
        files,_ = assemble(Path(old),{i:ROOT/f'out/web183/tier{i}' for i in TIERS.values()},ROOT/'out/repro183')
        with zipfile.ZipFile(new) as release:
            for key in files:
                if not key.startswith('assets/') or key.startswith('assets/dev-docs/'):
                    check(files[key]==release.read(key), key)
        print('Unsigned assembly verified. Vite chunk names may differ from the release.')
    else:
        sys.exit('expected restore or assemble')
