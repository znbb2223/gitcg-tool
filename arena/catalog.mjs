import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {staticDecode,staticEncode} from '../packages/assets-manager/src/sharing.ts';
import {getDeckData} from '../packages/assets-manager/src/deck_data.ts';
import {deckKey} from '../packages/ai/src/deck-identity.ts';
import {validateDeck} from '../packages/ai/src/deck.ts';
const apk=process.env.AI_APK_180;
const inputs=process.env.AI_CATALOG_INPUTS;
assert(apk && inputs,'Set AI_APK_180 and AI_CATALOG_INPUTS');
const read=name=>JSON.parse(execFileSync('unzip',['-p',apk,'assets/web/'+name+'.json'],{maxBuffer:64e6}));
const old=read('data/deck-library'), meta=read('data/filter-meta');
const api='assets-local/api/v5/data/latest/CHS/';
const pool=getDeckData(read(api+'characters'),read(api+'entities'));
const fresh=fs.readFileSync(inputs+'/mys.jsonl','utf8').trim().split('\n').map(line=>JSON.parse(line));
const seen=new Map(), rejected=[], counts={};
const add=(k)=>{counts[k]=(counts[k]??0)+1;};
for(const [group,rows] of [['local',old.decks],['mys',fresh]]){
  for(const [index,row] of rows.entries()){
    let deck;
    try {assert.match(row.code,/^[a-zA-Z0-9+/]{68}$/);deck=staticDecode(row.code,{requireComplete:true});}
    catch {add(group+'Decoding');rejected.push({group,index,code:row.code,reason:'decode'});continue;}
    const key=deckKey(deck.characters,deck.cards);
    if(group==='local' && key!==deckKey(row.chars,row.cards)){add('oldMismatch');}
    const check=validateDeck(deck,pool);
    if(!key||!check.valid){add(group+'Invalid');rejected.push({group,index,code:row.code,reason:check.errors});continue;}
    if(seen.has(key)){
      const previous=seen.get(key);
      if(group==='mys'){
        const oldTime=previous.source==='miyoushe'?0:previous.createdAt;
        const latest=Math.max(previous.squareAt??oldTime,Number(row.createdAt)||0);
        if(latest>oldTime){previous.squareAt=latest;}
      }
      add(group+'Duplicate');continue;
    }
    assert.deepEqual(staticDecode(staticEncode(deck),{requireComplete:true}),deck);
    const chars=deck.characters;
    const traits=chars.map(id=>meta.characters[id]);
    const d={id:group==='local'?row.id:'r47-'+seen.size,code:row.code,chars,cards:deck.cards,title:String(row.title||'').slice(0,80),source:group==='local'?row.source:'cardsquare-live',createdAt:Number(row.createdAt)||0,likes:Number(row.likes)||0,views:Number(row.views)||0,popularity:Number(row.likes)||0,tags:[],elements:[...new Set(traits.map(t=>t?.e).filter(Boolean))],nations:[...new Set(traits.flatMap(t=>t?.nations??[]))],weapons:[...new Set(traits.map(t=>t?.w).filter(Boolean))]};
    if(group==='local') { d.note=row.note;d.author=row.author; }
    seen.set(key,d);add(group+'Added');
  }
}
const baseCount=seen.size;
const fromJsonl=name=>fs.readFileSync(inputs+'/'+name,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s));
const full=fromJsonl('videos.jsonl'), dynamics=fromJsonl('public-feed.jsonl');
const videos=[...new Map([...fromJsonl('space-videos.jsonl'),...full].map(row=>[row.bv,row])).values()];
const verified=[];
for(const row of [...videos,...dynamics]){
  const ref=row.id||row.bv;
  assert.match(ref,/^(BV[a-zA-Z0-9]{10}|\d+)$/);
  const text=row.text.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'');
  const codes=[...new Set(text.match(/(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{68}(?![A-Za-z0-9+/])/g)??[])];
  for(const code of codes){
    let deck;
    try {deck=staticDecode(code,{requireComplete:true});}catch {rejected.push({ref,code,reason:'decode'});continue;}
    const key=deckKey(deck.characters,deck.cards), check=validateDeck(deck,pool);
    if(!key||!check.valid){rejected.push({ref,code,reason:check.errors});continue;}
    assert.deepEqual(staticDecode(staticEncode(deck),{requireComplete:true}),deck);
    const title=(row.title||'比利君动态').replace(/^【比利君】/,'').slice(0,100);
    if(!seen.has(key)){
      const chars=deck.characters,traits=chars.map(id=>meta.characters[id]);
      seen.set(key,{id:'bili-'+key,source:'bilijun',title,code,chars,cards:deck.cards,tags:[],createdAt:row.ts||0,popularity:0,elements:[...new Set(traits.map(t=>t?.e).filter(Boolean))],nations:[...new Set(traits.flatMap(t=>t?.nations??[]))],weapons:[...new Set(traits.map(t=>t?.w).filter(Boolean))]});
    }
    const item=seen.get(key);item.bili??=[];
    if(!item.bili.some(x=>x.ref===ref)){item.bili.push({ref,title,ts:row.ts||0});}
    verified.push({ref,code,key});
  }
}
const decks=[...seen.values()];
const bili=decks.filter(d=>d.bili?.length);
const {characters,cards,characterHp,cardCosts}=old;
const dir='packages/standalone/public/data/';
const write=(name,object)=>fs.writeFileSync(name,JSON.stringify(object));
const summary={local:old.decks.length,publicCodes:fresh.length,...counts,baseCount,videos:videos.length,fullVideos:full.length,dynamics:dynamics.length,biliCodes:verified.length,biliDecks:bili.length,added:decks.length-baseCount,overlap:bili.length-(decks.length-baseCount),total:decks.length,rejected:rejected.length,trainingGames:0};
assert.deepEqual(summary,JSON.parse(fs.readFileSync(inputs+'/summary.json')));
assert.deepEqual(verified,JSON.parse(fs.readFileSync(inputs+'/verified.json')));
assert.deepEqual(rejected,JSON.parse(fs.readFileSync(inputs+'/rejected.json')));
const current=JSON.parse(fs.readFileSync(dir+'deck-library.json'));
assert.deepEqual(current.decks.map(d=>[d.code,d.chars,d.cards]),decks.map(d=>[d.code,d.chars,d.cards]));
console.log(summary,'square metadata',decks.filter(d=>d.squareAt).length);
if(process.env.UPDATE_SOURCES==='1'){
  for(const [i,d] of decks.entries()){
    if(d.squareAt){current.decks[i].squareAt=d.squareAt;}
  }
  write(dir+'deck-library.json',current);
}
if(!process.argv.includes('--refresh')) { process.exit(0); }
write(dir+'deck-library.json',{version:'7.3.0',totalGames:0,lastScrapedAt:Math.floor(Date.now()/1000),characters,cards,characterHp,cardCosts,decks});
write(dir+'deck-index.json',Object.fromEntries(decks.map(d=>[d.code,{id:d.id,t:d.title,c:d.chars,k:d.cards}])));
write(dir+'random-decks.json',decks.map(d=>({c:d.chars,k:d.cards})));
const aiDecks=decks.map(d=>({id:d.id,characters:d.chars,cards:d.cards,code:d.code,source:d.source,subject:'',tags:[],strategy:'',popularity:0}));
const file='packages/ai/src/data/deck-library.ts';
const schema=fs.readFileSync(file,'utf8').match(/export interface LibraryDeck \{[^}]+\}/)[0];
fs.writeFileSync(file,schema+'\nexport const DECK_LIBRARY: LibraryDeck[] = '+JSON.stringify(aiDecks)+';\n');
console.log(summary);
