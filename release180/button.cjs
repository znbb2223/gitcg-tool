const fs=require('fs'),v=+process.env.V,base='http://127.0.0.1:'+process.env.PORT+'/',dir=process.env.RUN+'/'+v,wait=t=>new Promise(r=>setTimeout(r,t));
fs.mkdirSync(dir,{recursive:true});let go,ev,size,shot,quit,ver,errors=[];
async function setup(){
 if(v===159){const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');const b=await chromium.launch({executablePath:process.env.CHROMIUM});const p=await b.newPage({locale:'zh-CN',hasTouch:true});await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());p.on('pageerror',e=>errors.push(String(e).slice(0,120)));ver=b.version();go=n=>p.goto(base+n+'.html',{waitUntil:'domcontentloaded'});ev=s=>p.evaluate(s);size=(width,height)=>p.setViewportSize({width,height});shot=()=>p.screenshot({type:'png',timeout:15000});quit=()=>b.close()}
 else {const {app,BrowserWindow}=require('electron');app.setPath('userData',require('path').resolve(dir));await app.whenReady();const w=new BrowserWindow({width:2560,height:1152,frame:false,webPreferences:{backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,partition:'tmp'}}),c=w.webContents;c.session.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(base)&&!/^data:|^blob:/.test(d.url)}));c.on('console-message',(_,level,msg)=>{if(level===3&&typeof msg==='string'&&!msg.includes('favicon'))errors.push(msg.slice(0,120))});ver=process.versions.chrome;go=n=>c.loadURL(base+n+'.html');ev=s=>c.executeJavaScript(s);size=(a,b)=>w.setContentSize(a,b);shot=async()=>(await c.capturePage()).toPNG();quit=()=>app.exit(0)}
 if(parseInt(ver)!==v)throw Error(ver);fs.writeFileSync(dir+'/version',ver);console.log(ver)
}
const q=s=>`document.querySelector('${s}')`,click=s=>ev(q(s)+'.click()');
async function until(s){for(let i=0;i<80;i++){if(await ev('!!('+s+')'))return;await wait(140)}throw Error('timeout '+s)}
async function load(n,s){errors=[];await go(n);if(s)await until(s);await wait(430)}
function measure(){
 const b=document.querySelector('.phase-heading~button'),p=b.querySelector('p'), r=b.getBoundingClientRect(), t=p.getBoundingClientRect(), s=getComputedStyle(b), text=getComputedStyle(p), title=document.querySelector('.phase-heading').getBoundingClientRect();
 const dice=Array.from(document.querySelectorAll('.reroll-die')).map(d=>{const k=d.getBoundingClientRect();return k.top>title.bottom&&k.bottom<r.top&&d.contains(document.elementFromPoint(k.x+k.width/2,k.y+k.height/2))});
 return {layout:document.body.dataset.gameLayout,screen:[innerWidth,innerHeight],box:[r.x,r.y,r.width,r.height],label:[t.x,t.y,t.width,t.height],color:text.color,font:text.fontSize,weight:text.fontWeight,art:s.backgroundImage.endsWith('/confirm45.webp")'),after:getComputedStyle(b,'::after').content,hit:[.16,.5,.84].map(a=>b.contains(document.elementFromPoint(r.x+r.width*a,r.y+r.height/2))),dice,text:b.innerText.trim(),cards:document.querySelectorAll('[data-card-area=switching]').length};
}
async function test(){
 await setup();await size(2560,1152);await load('app',q('.row-mover select'));await ev("localStorage.setItem('gitcg.gameLayout','anchor')");await load('app',q('.row-mover select'));await until('innerWidth===2560&&innerHeight===1152');
 await ev(`(()=>{let e=document.querySelector('.row-mover select');e.value='human';e.dispatchEvent(new Event('change',{bubbles:true}));for(let i of [0,1]){e=document.querySelector('#deck'+i);e.value='AZFh4AIOAfGh4T4PBAHR8kMQBREh9KcQCzFh9bYQDEFR+bkQDIKBC8MRDaIhDMoRDbEB';e.dispatchEvent(new Event('input',{bubbles:true}))}let seed=531;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})()`);
 const read=()=>ev(`(${measure.toString()})()`);
 const press=()=>ev(`(()=>{let b=document.querySelector('.phase-heading~button'), r=b.getBoundingClientRect(), hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!b.contains(hit))throw Error('hit failed');hit.click()})()`);
 await click('.start-top');await until(q('.phase-heading'));await wait(1750);
 await ev(`document.querySelectorAll('[data-card-area=switching]')[1].click()`);await wait(600);const hand=await read();console.log('hand',JSON.stringify(hand));await press();
 await until(q('[data-opening-select=yes][data-board-view=normal]'));await wait(850);await click('.character-face[data-opponent=no]');await until(q('.card-panel .card-name'));await wait(500);await click('.player-skills .skill-button');await until(q('.reroll-die'));await until(q('.reroll-view[data-cast=idle]'));await wait(1900);
 const dice=await read();console.log('dice',JSON.stringify(dice));
 await ev(`new Promise((ok,no)=>{const i=new Image();i.onload=()=>i.naturalWidth===480?ok(1):no('size');i.onerror=no;i.src='/confirm45.webp'})`);
 const file=dir+'/20x9.png';if(fs.existsSync(file))throw Error('existing shot');fs.writeFileSync(file,await shot(),{flag:'wx'});
 await press();await until("!document.querySelector('.reroll-die')&&document.querySelectorAll('.character-face').length===6&&document.querySelector('.player-skills .skill-button')");await wait(500);
 fs.writeFileSync(dir+'/result.json',JSON.stringify({ver,hand,dice,errors,action:true}),{flag:'wx'});await quit();
}
test().catch(e=>{console.error(e);process.exit(1)})
