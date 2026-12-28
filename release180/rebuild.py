"""Recreate 180 from editable code and licensed resources in a verified release.
Python 3.11+. No signing, no network, no deletion. Run with --help for modes.
"""
from pathlib import Path
import argparse, base64, hashlib, json, os, re, struct, subprocess, zipfile
from collections import defaultdict

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EXPECTED = '652d41ccbd62b52ecb8f50bb2171f190e205a1518411781905d1cc0417d86a32'


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(name):
    return json.loads((HERE / name).read_bytes())


def aliases(data):
    magic, slots, length = struct.unpack_from('>4sII', data)
    buf = data[12:]
    check(magic == b'IM44' and len(buf) == length and slots <= 65536, 'image index header')
    def path(i):
        return buf[i + 1:i + 1 + buf[i]].decode('ascii')
    result = {}
    for (ptr,) in struct.iter_unpack('>I', buf[:4 * slots]):
        if ptr:
            target, = struct.unpack_from('>I', buf, ptr + 1 + buf[ptr])
            result[path(ptr)] = path(target)
    check(not result.keys() & set(result.values()), 'alias chains not supported')
    return result


def make_index(images):
    groups = defaultdict(list)
    for path, digest in images.items():
        groups[digest].append(path)
    table = {}
    for group in groups.values():
        best = min(group, key=lambda p: ('/api/' in p, len(p), p))
        table.update({p: best for p in group if p != best})
    slots = 1 << (len(table) * 2 - 1).bit_length()
    buf = bytearray(slots * 4)
    targets = {}
    def put(s):
        b = s.encode('ascii')
        pos = len(buf)
        buf.append(len(b))
        buf.extend(b)
        return pos
    for src, dst in sorted(table.items()):
        if dst not in targets:
            targets[dst] = put(dst)
        h = 0
        for code in src.encode('ascii'):
            h = (31 * h + code) & 0xffffffff
        slot = (h ^ (h >> 16)) & (slots - 1)
        while struct.unpack_from('>I', buf, slot * 4)[0]:
            slot = (slot + 1) & (slots - 1)
        ptr = put(src)
        buf.extend(struct.pack('>I', targets[dst]))
        struct.pack_into('>I', buf, slot * 4, ptr)
    return struct.pack('>4sII', b'IM44', slots, len(buf)) + buf


def restore(z):
    # Only accept content indexed in the art manifest. Never extract arbitrary paths.
    dest = ROOT / 'packages/standalone/src/board-art'
    todo = defaultdict(list)
    for name, digest in read('board-art.json').items():
        target = dest / name
        check(target.resolve().is_relative_to(dest.resolve()), name)
        todo[digest].append(target)
    def accept(data):
        for p in todo.pop(sha(data), []):
            p.parent.mkdir(exist_ok=True, parents=True)
            if p.exists():
                check(p.read_bytes() == data, f'conflicting local file: {p}')
            else:
                with p.open('xb') as f:
                    f.write(data)
    for k in z.namelist():
        if not k.startswith('assets/web/'):
            continue
        if k.endswith('.webp'):
            accept(z.read(k))
        if k.endswith(('.css', '.js', '.html')):
            for encoded in re.findall(rb'data:image/[^;,]+;base64,([a-zA-Z0-9+/=]+)', z.read(k)):
                accept(base64.b64decode(encoded, validate=True))
    check(not todo, f'{len(todo)} missing artwork digests')
    print('Source artwork verified:', len(read('board-art.json')))


def compile_web(work):
    raw = ROOT / os.getenv('WEB180', 'out/web180')
    orig = work / 'original'
    (orig / 'assets').mkdir(parents=True)
    baseline = read('chunks.json')
    # Vite can pick different names for identical images. Normalize labels ONLY;
    # every normalized JS/CSS chunk must still have the exact expected digest.
    rename = {}
    for f in (raw / 'assets').iterdir():
        if f.suffix == '.webp':
            candidates = [k for k, h in baseline.items() if h == sha(f.read_bytes())]
        else:
            prefix = f.name[:-len(f.suffix) - 8]
            candidates = [k for k in baseline if Path(k).name.startswith(prefix) and k.endswith(f.suffix)]
        if 'assets/' + f.name in baseline:
            continue
        check(len(candidates) == 1, f'unexpected chunk {f.name}')
        rename[f.name] = Path(candidates[0]).name
    def normalize(text):
        for a, b in rename.items():
            text = text.replace(a, b)
        return text
    generated = {}
    for f in (raw / 'assets').iterdir():
        k = 'assets/' + rename.get(f.name, f.name)
        data = f.read_bytes() if f.suffix == '.webp' else normalize(f.read_text()).encode()
        if k == 'assets/deck-order-DC1mT9nl.css':
            data = data.replace(b'.gi-tcg-card-data-viewer .viewer-info,.gi-tcg-card-data-viewer .portrait-stats,.gi-tcg-card-data-viewer .expanded-skill-type{display:none}', b'', 1)
        check(k not in generated and sha(data) == baseline[k], f'chunk mismatch: {k}')
        generated[k] = data
    check(generated.keys() == baseline.keys(), 'missing chunks')
    app = 'assets/App-CFd_X-YR.js'
    text = generated[app].decode()
    for change in reversed(read('app-edits.json')):
        pos = change['offset']
        end = pos + len(change['before'])
        check(text[pos:end] == change['before'], f'stale UI patch: {pos}')
        text = text[:pos] + change['after'] + text[end:]
    generated[app] = text.encode()
    for name, data in generated.items():
        if not name.endswith('.webp'):
            (orig / name).write_bytes(data)
    boards = sorted((HERE / 'board').glob('board*.css'))
    links = ''.join(f'<link rel="stylesheet" href="/{p.name}">' for p in boards)
    for f in boards:
        (orig / f.name).write_bytes(f.read_bytes())
    for f in raw.iterdir():
        if f.suffix not in ['.css', '.html']:
            continue
        text = normalize(f.read_text())
        if f.name == 'index.html':
            text = text.replace('</head>', links + '</head>')
        (orig / f.name).write_text(text)
    subprocess.run(['node', HERE / 'build.cjs'], cwd=work, check=True)
    result = {'assets/web/' + k: v for k, v in generated.items()}
    for directory, prefix in [(orig, 'assets/web/'), (work / 'out', 'assets/')]:
        for f in directory.rglob('*'):
            if f.is_file():
                key = prefix + f.relative_to(directory).as_posix()
                if key.startswith('assets/js94/') and '.worker-' in key:
                    continue
                result[key] = f.read_bytes()
    for tier in ['web','css83','css105']:
        result[f'assets/{tier}/board38.css'] += b'\n' + (HERE / 'confirm45.css').read_bytes()
    return result


def compile_android(work):
    jar = Path(os.getenv('ANDROID_SDK', '/usr/lib/android-sdk')) / 'platforms' / ('android-' + os.getenv('ANDROID_PLATFORM', '23')) / 'android.jar'
    bt = Path(os.getenv('BUILD_TOOLS', '/opt/android/bt/android-14'))
    android = ROOT / 'android'
    classes, dex = work / 'classes', work / 'dex'
    classes.mkdir(); dex.mkdir()
    def run(*args):
        subprocess.run(args, check=True)
    run('aapt','package','-M',android/'src/AndroidManifest.xml','-S',android/'res','-I',jar,'-F',work/'shell.apk')
    run('javac','-encoding','UTF-8','--release','8','-classpath',jar,'-d',classes, *sorted((android/'src/java').rglob('*.java'), reverse=True))
    run(bt/'d8','--min-api','29','--lib',jar,'--output',dex,*sorted(classes.rglob('*.class')))
    with zipfile.ZipFile(work/'shell.apk') as apk:
        files = {k:apk.read(k) for k in apk.namelist()}
    files['classes.dex'] = (dex/'classes.dex').read_bytes()
    return files


def assemble(z, work):
    work.mkdir(parents=True)
    generated = compile_web(work)
    generated.update(compile_android(work))
    # 180 includes one new unique button image on top of the r44 dictionary.
    images = {k[7:]:sha(z.read(k)) for k in z.namelist() if k.endswith('.webp')}
    refs = aliases(z.read('assets/images44.idx'))
    check(len(refs) == 7145 and not refs.keys() & images.keys(), 'unexpected WebP mapping')
    for src, dst in refs.items():
        if 'assets/' + src in generated:
            check(generated.pop('assets/' + src) == z.read('assets/' + dst), src)
    images.update({p:images[q] for p,q in refs.items()})
    generated['assets/images44.idx'] = make_index(images)
    expected = read('payload.json')
    check(generated.keys() <= expected.keys(), str(generated.keys() - expected.keys()))
    mismatches = [k for k,data in generated.items() if sha(data) != expected[k]]
    check(not mismatches, f'compiled payload mismatch ({len(mismatches)}): {mismatches[:20]}')
    with zipfile.ZipFile(work/'unsigned.apk','x') as out:
        for info in z.infolist():
            k = info.filename
            if k.startswith('META-INF/'):
                continue
            if k in generated:
                data = generated[k]
            else:
                check(k.startswith('assets/dev-docs/') or k.startswith('assets/web/') and k.endswith(('.json','.webp','.png','.svg')), f'unbuilt file: {k}')
                data = z.read(k)
            check(sha(data) == expected[k], k)
            out.writestr(k, data, info.compress_type)
    apk = work/'aligned.apk'
    subprocess.run(['zipalign','4',work/'unsigned.apk',apk], check=True)
    subprocess.run(['zipalign','-c','4',apk], check=True)
    with zipfile.ZipFile(apk) as out:
        check(len(out.namelist()) == len(expected) and all(sha(out.read(k)) == v for k,v in expected.items()), 'failed final audit')
    print('Recompiled:',len(generated),'verified:',len(expected),'logical images:',len(images),apk)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['restore','assemble'])
    parser.add_argument('apk', type=Path)
    parser.add_argument('--work', type=Path, default=ROOT/'out/repro180')
    args = parser.parse_args()
    with args.apk.open('rb') as f:
        check(hashlib.file_digest(f,'sha256').hexdigest() == EXPECTED, 'not the official v0.11.180 release file')
    with zipfile.ZipFile(args.apk) as z:
        if args.mode == 'restore':
            restore(z)
        else:
            assemble(z,args.work.resolve())
