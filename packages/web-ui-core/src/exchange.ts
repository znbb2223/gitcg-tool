import {anchoredBoard as anchored35} from './layout';
export async function exchange34(amount:number,signal:AbortSignal){
 const board=document.querySelector('.gi-tcg-chessboard-new[data-exchange=busy]');
 const table=board?.querySelector('[data-card-area=switching]')?.parentElement?.parentElement;
 if(!table||signal.aborted)return;
 const layer=document.createElement('div');layer.className='exchange34';
 layer.innerHTML='<strong>初始手牌</strong><div class="wait34" role="status">等待对方替换手牌…</div>';
 const animations:Animation[]=[];
 let timer:ReturnType<typeof setTimeout>;
 const cleanup=()=>{for(const a of animations)a.cancel();layer.remove();clearTimeout(timer)};
 try{
  table.append(layer);
  const n=Math.max(0,Math.min(5,amount|0));
  for(let j=0;j<5;j++){
   const card=document.createElement('div');layer.append(card);
   card.className=j<n?'back34':'still34';
   const x=anchored35()?60.08+1.925*j:58.8+4.08*j;
   const frame=(left:number,top:number,angle:number,scale:number)=>({transform:`translate(${left*10}%,${top*100/(anchored35()?Math.min(38,17.14*innerWidth/innerHeight):38)}%) rotate(${angle}deg) scale(${scale})`});
   const ratio35=anchored35()?Math.min(1,innerWidth/innerHeight*.45):1;const start=frame(x,-31*ratio35,0,1),drop=frame(x-1,-18*ratio35,0,.86),mid=frame(x*.52,-14*ratio35,-62,.72),end=frame(2.2,4.4+(1-ratio35)*33,-90,.82);
   card.style.transform=start.transform;
   if(j<n)animations.push(card.animate([start,drop,mid,end,end,mid,drop,start].map((v,k)=>({...v,offset:[0,.13,.31,.46,.54,.69,.87,1][k],easing:'ease-in-out'})),{duration:1450,delay:340+j*95,fill:'both'}));
  }
  await new Promise<void>(resolve=>{
   const finish=()=>{signal.removeEventListener('abort',finish);resolve()};
   signal.addEventListener('abort',finish,{once:true});
   timer=setTimeout(finish,n?2150+95*n:720);
   if(n)Promise.allSettled(animations.map(a=>a.finished)).then(()=>{if(!signal.aborted){clearTimeout(timer);timer=setTimeout(finish,130)}});
  });
 }finally{cleanup()}
 if(signal.aborted)throw signal.reason;
}
