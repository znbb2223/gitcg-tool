import {getNameSync} from '@gi-tcg/assets-manager';
import {RANDOM_DECK_CODES} from './data/random-deck-codes';
import {codeKey,decodeComplete} from './deck-identity';
import type {AiSettings} from './ai-settings-store';
const key='gi-tcg-ai2-opponents:1';
function list(name:string){
  try{const data=JSON.parse(localStorage.getItem(name)??'[]');return Array.isArray(data)?data:[];}
  catch{return [];}
}
export function remember(code:string){
  const id=codeKey(code);
  if(!id){return;}
  try{localStorage.setItem(key,JSON.stringify([code,...list(key).filter(c=>codeKey(c)!==id)].slice(0,5000)));}catch{/* Optional local history. */}
}
const team=(code:string)=>[...(decodeComplete(code)?.characters??[])].sort().join(',');
export function opponent(s:AiSettings,exclude:string){
  const saved=list('gi-tcg-user-decks-v1').map(x=>x?.code).filter(c=>!!decodeComplete(c));
  const pool=s.source==='saved'?saved:RANDOM_DECK_CODES;
  const recent=list(key).filter(c=>typeof c==='string');
  const seen=new Set(recent.map(c=>codeKey(c)));
  const avoid=new Set(recent.slice(0,8).map(c=>codeKey(c)));
  const teams=new Set(recent.slice(0,8).map(team));
  const id=codeKey(exclude);
  let best=-1,choice='',count=0;
  for(const code of pool){
    const fp=codeKey(code);if(!fp){continue;}
    const score=Number(fp!==id)*4+Number(s.avoid&&!avoid.has(fp))*2+
      Number(s.draw==='fresh'?!seen.has(fp):s.draw==='variety'&&!teams.has(team(code)));
    if(score>best){best=score;count=0;}
    if(score===best && Math.random()<1/++count){choice=code;}
  }
  return choice;
}
export function describeDeck(code:string,full:boolean){
  const d=decodeComplete(code);if(!d){return '尚未选择有效牌组';}
  const names=(ids:readonly number[])=>ids.map(id=>getNameSync('CHS',id)??String(id)).join(' · ');
  return names(d.characters)+(full?' ／ '+names(d.cards):'');
}
