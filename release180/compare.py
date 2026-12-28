"""Diff release APKs by physical entries, logical routes and bilingual data."""
import csv, sys, json, zipfile, hashlib, collections
from pathlib import Path
from rebuild import aliases, sha, check, EXPECTED


def inspect(path, digest):
    with open(path,'rb') as f:
        check(hashlib.file_digest(f,'sha256').hexdigest()==digest, 'release digest mismatch')
    z=zipfile.ZipFile(path)
    physical={k:sha(z.read(k)) for k in z.namelist()}
    logical={k:h for k,h in physical.items() if not k.startswith('META-INF/')}
    mapping={}
    if 'assets/images44.idx' in physical:
        mapping={'assets/'+a:'assets/'+b for a,b in aliases(z.read('assets/images44.idx')).items()}
        check(not mapping.keys() & physical.keys(), 'overlapping alias')
        logical.update({k:physical[v] for k,v in mapping.items()})
    return z,physical,logical,mapping


def changes(a,b):
    for k in sorted(a.keys()|b.keys()):
        yield k, '新增' if k not in a else '移除' if k not in b else '变化' if a[k]!=b[k] else '相同'


def main(old,new,folder):
    out=Path(folder);out.mkdir(parents=True,exist_ok=True)
    a,pa,la,_=inspect(old,'8c1adcbcfbff94f88ef6dc8ba4a7d7a14969a7ac426d72a8b22ecfaed8b5d160')
    b,pb,lb,refs=inspect(new,EXPECTED)
    counts={}
    def save(name,header,rows):
        with (out/(name+'.tsv')).open('w',encoding='utf-8',newline='') as f:
            w=csv.writer(f,delimiter='\t',lineterminator='\n');w.writerow(header);w.writerows(rows)
    for name,first,second in [('physical',pa,pb),('logical',la,lb)]:
        status=list(changes(first,second));counts[name]=dict(collections.Counter(x for _,x in status))
        save(name,['状态','路径','158 SHA256','180 SHA256','180 重定向至'],((s,k,first.get(k,''),second.get(k,''),refs.get(k,'') if name=='logical' else '') for k,s in status))
    for lang in ['CHS','EN']:
        rows=[]
        for k,s in changes(la,lb):
            if f'/datum/latest/{lang}/' not in k or s=='相同':continue
            x=json.loads(a.read(k)) if k in la else {};y=json.loads(b.read(k)) if k in lb else {}
            fields=sorted(t for t in x.keys()|y.keys() if t not in x or t not in y or x[t]!=y[t])
            rows.append([s,Path(k).stem,y.get('name',x.get('name','')),y.get('shareId',x.get('shareId','')),','.join(fields) or '仅序列化'])
        counts[lang]=dict(collections.Counter(x[0] for x in rows))
        save('datum-'+lang,['状态','定义 ID','名称','分享 ID','差异字段'],rows)
    for key,ext in [('images','.webp'),('scripts','.js'),('styles','.css'),('json','.json')]:
        counts[key]=dict(collections.Counter(s for k,s in changes(la,lb) if k.endswith(ext)))
    counts['aliases']=len(refs)
    (out/'counts.json').write_text(json.dumps(counts,ensure_ascii=False,indent=2)+'\n');print(counts)


if __name__=='__main__':
    main(*sys.argv[1:])
