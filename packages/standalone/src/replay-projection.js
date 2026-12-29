export function project32(frames,events,snapshots,final,step,seat){
 const valid=id=>Number.isSafeInteger(id)&&id>0?id:0;
 const last=step===frames.length-1;
 const rows=last&&Array.isArray(final)&&final.length>(snapshots[step]?.length??0)?final:snapshots[step]??[];
 const records=[[],[]];
 for(let k=0;k<=step;k++){
  const batch=events[k];if(!Array.isArray(batch))continue;
  for(const m of batch){
   if(m?.type!=='removeEntity'||m.reason!=='elementalTuning'||m.from?.type!=='hands')continue;
   const w=m.from.who;if(w!==0&&w!==1)continue;
   const id=m.oldState?.id??m.from.cardId;
   const card=Number.isInteger(id)?frames[k-1]?.state.players[w].hands.find(v=>v.id===id):null;
   const def=valid(m.oldState?.definition?.id??m.oldState?.definitionId)||valid(card?.definition?.id);
   const die=batch.find(x=>x?.type==='resetDice'&&x.reason==='elementalTuning'&&x.who===w)?.conversionTargetHint;
   records[w].push({def,die,id});
  }
 }
 const counts=[0,0],seen=[0,0];
 for(const row of rows)if(row.type==='elementalTuning')counts[row.who]++;
 const complete=events.length>step&&events.slice(0,step+1).every(Array.isArray);
 const result=rows.map(row=>{
  if(row.type!=='elementalTuning'){
   const children=row.children?.map(c=>c.who!==seat&&['overflowCard','createCard'].includes(c.type)?{...c,cardDefinitionId:0}:c);
   return children?{...row,children}:row;
  }
  const w=row.who,idx=seen[w]++,id=row.cardInstance32;
  if(w!==seat)return {...row,cardDefinitionId:0};
  let def=valid(row.cardDefinitionId);
  if(!def&&Number.isSafeInteger(id)&&id!==0){
   const entries=records[w].filter(m=>m.id===id);
   if(entries.length===1)def=entries[0].def;
   // A terminal frame can be saved without the matching mutation batch.
   // Require the exact same instance leaving this player's own hand.
   if(!def)for(let k=step;k>0;k--){
    const old=frames[k-1]?.state?.players?.[w]?.hands;
    const now=frames[k]?.state?.players?.[w]?.hands;
    if(!Array.isArray(old)||!Array.isArray(now)||now.some(c=>c.id===id))continue;
    const card=old.find(c=>c.id===id);
    if(card){def=valid(card.definition?.id??card.definitionId);break}
   }
  }else if(!def&&complete&&records[w].length>=counts[w])def=records[w][idx]?.def||0;
  return {...row,cardDefinitionId:def};
 });
 // Older recordings captured the UI queue one notification late.
 if(complete)for(const w of [0,1])for(const item of records[w].slice(counts[w])){
  if(item.id!=null&&rows.some(row=>row.type==='elementalTuning'&&row.who===w&&row.cardInstance32===item.id))continue;
   result.push({type:'elementalTuning',who:w,cardDefinitionId:w===seat?item.def:0,indent:0,children:item.die?[{type:'convertDice',who:w,count:1,isTuning:true,diceType:item.die}]:[]});
 }
 return result;
}
