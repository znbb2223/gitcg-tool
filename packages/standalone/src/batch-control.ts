// Pause at a game boundary. A running match is never reported as a draw.
export function batchControl(){
  let hidden=false;
  let resume:(()=>void)|undefined;
  self.addEventListener('message',({data}:MessageEvent)=>{
    if(data?.type!=='visibility'){return;}
    hidden=data.hidden===true;
    if(!hidden){resume?.();resume=undefined;}
  });
  return async()=>{
    await new Promise(r=>setTimeout(r,0));
    if(hidden){await new Promise<void>(resolve=>{resume=resolve;});}
  };
}
export function watchBatch(workers:Worker[],pause:boolean){
  const update=()=>workers.forEach(w=>w.postMessage({type:'visibility',hidden:document.hidden}));
  if(pause){document.addEventListener('visibilitychange',update);update();}
  return ()=>document.removeEventListener('visibilitychange',update);
}
