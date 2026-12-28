const fs=require('fs'), path=require('path');
const deps=require('path').resolve(__dirname,'../node_modules/.pnpm')+'/';
const es=require(deps+'esbuild@0.27.7/node_modules/esbuild');
const lightning=require(deps+'lightningcss@1.32.0/node_modules/lightningcss');
const postcss=require(deps+'postcss@8.5.9/node_modules/postcss');
function read(name){return fs.readFileSync(name.startsWith('original/') ? name : path.join(__dirname,name),'utf8')}
function write(name,s){fs.mkdirSync(path.dirname(name),{recursive:true}); fs.writeFileSync(name,s)}
const files=fs.readdirSync('original',{recursive:true}).filter(f=>/\.(css|js|html)$/.test(f));
const relations=new Map();
const targets={'.round-notification':'.gi-tcg-chessboard-new','.reroll-view:not([data-cast=idle])':'.gi-tcg-chessboard-new',
  '>.character-face':'.transition-transform','>.viewer-info':'.card-panel','>.filter-menu-control:checked':'.filter-bar',
  '.deck-page-control:checked':'.gi-tcg-deck-builder','.rounded-full':'.aura','.status-icon':'.character-face + .flex.flex-row',
  '.board-options[data-open=yes]':'.board-controls','.preview-toggle':'.board-controls','.current-turn-hint':'.board-controls',
  '.skill-type+.grid':'.skill-entry','+.grid':'.skill-type','.portrait-energy':'.gi-tcg-card-data-viewer',
  '>.skirk-foreground':'.character-face .grid','body[data-clear38=yes]':'html','.replay-toolbar:not([data-collapsed])':'body',
  'input[type=text]':'.config-panel__deck','input[type=number]':'.config-panel__deck',select:'.config-panel__deck',
  '.tuning-area[data-status=shown-hovering]':'.gi-tcg-chessboard-new','span:empty':'.action-hint,.action-notification,.round-notification,.current-turn-hint',
  '.dfoot:not(.folded)':'.detailpanel'};
function has(_,q){q=q.replace(/^>\s+/,'>');let target=targets[q]||(q.startsWith('>.character-face')?'.transition-transform':null);if(!target)throw Error(q);
 if(!relations.has(q)) relations.set(q,[target,q,'data-rel41-'+relations.size]);return '['+relations.get(q)[2]+']'}
// Map individual transforms onto independent CSS variables. Keep the base
// transform separate so scale, translation and orientation can combine.
const tr={translate:'t',rotate:'r',scale:'s',transform:'b'};
const reset='*,*:before,*:after{--t41: ;--s41: ;--r41: ;--b41: }';
function oldTransforms(rule){
 let parts=rule.nodes.filter(d=>d.type==='decl'&&Object.hasOwn(tr,d.prop));
 if(!parts.length)return;
 for(let d of parts){let v=d.value,prop=d.prop;
  if(v==='none')v=' ';
  else if(prop==='translate'){let a=v.split(/\s+/);v=(a.length===3?'translate3d':'translate')+'('+a.join(',')+')'}
  else if(prop!=='transform')v=prop+'('+v+')';
  d.prop='--'+tr[prop]+'41';d.value=v;
 }
 rule.append({prop:'transform',value:'var(--t41) var(--r41) var(--s41) var(--b41)',important:parts.some(d=>d.important)});
}
function css(f,source,level){
 let s=source.replace(/(\d)d(v[hw])/g,'$1$2');
 if(level===83&&f==='board38.css')s=s.replace('html:has(>body.game-active[data-mobile-classic=yes])','html[data-fixed43]');
 if(level===83)s=s.replace(/:has\(((?:[^()]|\([^()]*\))*)\)/g,has).replace(/(-?[\d.]+)cqh/g,'calc($1 * var(--unit41))').replace(/overflow:clip\b/g,'overflow:hidden');
 let out=lightning.transform({filename:f,code:Buffer.from(s),targets:{chrome:level<<16},minify:true,exclude:lightning.Features.IsSelector}).code.toString();
 if(level!==83){const numbers=read('legacy42.css');return out+(f==='board38.css'?numbers.slice(numbers.indexOf('/* Before Chromium')):'')}
 const root=postcss.parse(out);
 root.walkAtRules(r=>{if(r.name==='layer'){if(r.nodes)r.replaceWith(...r.nodes);else r.remove()}
  if(r.name==='container'){r.name='media';r.params=r.params.replace(/width\s*>=\s*/,'min-width:')}});
 root.walkRules(r=>{
  let sel=r.selector;
  // Scoped utilities are small, single-class selectors. Prefix only their
  // own component; reset rules precede them so utilities still take priority.
  sel=postcss.list.comma(sel).map(x=>{
    let parent='';
    x=x.replace(/:where\((\.gi-[\w-]+),\1 \*\)/g,(_,a)=>{parent=a+' ';return ''})
       .replace(/:is\((\.[\w-]+\[data-rel41-\d+\]) \*\)/g,(_,a)=>{parent=a+' ';return ''})
       .replace(/:where\(\[data-(dark|light)\],\[data-\1\] \*\)/g,(_,a)=>{parent='[data-'+a+'] ';return ''})
       .replace(/(\.[\w-]+):where\((\[data-[\w-]+\])>\*\)/g,'$2>$1')
       .replace(/:where\(\[data-has-opp-chessboard\] \*,\.dice-bar-my\)/g,'.dice-bar-my')
       .replace(/:where\(\.gi-state-editor \*\)/g,()=>{parent='.gi-state-editor ';return ''})
       .replace(/:where\(((?:[^()]|\([^()]*\))*)\)/g,'$1').replace(/:is\(/g,':-webkit-any(');
    if(/[>+~ ]$/.test(x))x+='*';return parent+x;
  }).join(',');
  r.selector=sel;
  if(!r.parent.name?.endsWith('keyframes'))oldTransforms(r);
 });
 let extra='';
 if(f==='board19.css')extra=`@supports not (aspect-ratio:1/1){
 .chessboard-bg-container::before{height:0;padding-top:75.4875%}
  @media(max-aspect-ratio:16/9){body[data-game-layout=anchor] .chessboard-bg-container::before{padding-top:95.625%}}
  @media(max-aspect-ratio:11/10){body[data-game-layout=anchor] .chessboard-bg-container::before{padding-top:102.375%}}
 .gi-stage .chessboard-bg-container{overflow:hidden!important}
 }
 .gi-stage .character-face .rotate-y-180,.gi-stage .card[data-card-area=switching]>.card-back,.gi-stage .card[data-card-area=myHand]>.card-back,.gi-stage .card[data-card-area=dragging]>.card-back{visibility:hidden!important}
  .gi-stage .reroll-view{--unit41:var(--board-cqh43,1vh)}
  body[data-mobile-classic=yes] .gi-stage .reroll-view{--unit41:.275rem}
 .gi-stage .phase-heading~button:after{height:1.12rem}`;
 if(f==='board38.css')extra+=read('legacy42.css');
 return reset+root.toString()+extra;
}
const entries=new Set(files.filter(f=>f.endsWith('.html')).flatMap(f=>Array.from(read('original/'+f).matchAll(/<script[^>]+src="\/(assets\/[^" ]+\.js)"/g),m=>m[1])));
for(const f of files){let s=read('original/'+f);
 if(f.endsWith('.js')){
  const entry=entries.has(f)||f.includes('.worker-');
  if(f.includes('.worker-')){
   const prelude=es.buildSync({tsconfigRaw:{compilerOptions:{alwaysStrict:false}},entryPoints:['original/assets/core-js-CBKc0eqP.js'],bundle:true,format:'iife',write:false,target:'chrome83',minify:true}).outputFiles[0].text;
   s=prelude+'\n;'+s;
  }else if(entry)s='import "./core-js-CBKc0eqP.js";\n'+s;
  if(f.startsWith('assets/App-')){
   const dice=s.replace(/(`)\$\{([^`]+)\}cqh`/g,'`calc(${$2} * var(--unit41))`');
   if(dice===s||dice.includes('cqh'))throw Error('dice position mismatch');
   s=dice.replace('Z=e=>({transform:`var(--override-transform,','Z=e=>({transform:`var(--t41, ) var(--r41, ) var(--s41, ) var(--override-transform,');
    if(s===dice)throw Error('missing base transform');
    // Local, unscaled height of the spread grid; reuse the existing resize
    // computation. Classic and stretch both use 110 quarter-rem units.
    const grid='n.style.setProperty(`--chessboard-merge-scale`,`${u}`)';
    if(s.split(grid).length!==2)throw Error('missing grid sizing');
    s=s.replace(grid,grid+',n.style.setProperty(`--board-cqh43`,`${p/100}px`)');
    // Set before the first layout measurement; no frame-delayed observer.
    const enter='document.body.dataset.mobileClassic=e===`anchor`?`no`:`yes`',leave='delete document.body.dataset.mobileClassic';
    if(!s.includes(enter)||!s.includes(leave))throw Error('missing stage lifecycle');
    s=s.replace(enter,enter+',document.documentElement.toggleAttribute(`data-fixed43`,e!==`anchor`)')
       .replace(leave,leave+',document.documentElement.removeAttribute(`data-fixed43`)');
   write('out/css83/'+f,s);
  }
  if(entry&&!f.includes('.worker-'))write('out/js94/'+f,s);
  s=s.replace(/\binset:\s*0(?=[;}])/g,'left:0;top:0;right:0;bottom:0');
  write('out/js83/'+f,es.transformSync(s,{target:'chrome83',minifyWhitespace:true,charset:'utf8',legalComments:'inline'}).code);
 }else if(f.endsWith('.css')){
   // CSS orientation classifies an exact square as portrait. The board shell
   // still runs landscape there; include equality in all of its layers.
   // Apply after minification: 83–104 reject the shortened ratio "1".
   const board=/^(board\d+|assets\/style-7MWAiIVz)\.css$/.test(f);
   const landscape=text=>board?text.replace(/\(orientation:\s*landscape\)/g,'(min-aspect-ratio:1/1)'):text;
   if(landscape(s)!==s)write('out/web/'+f,landscape(s));
   for(const level of [83,105]) write('out/css'+level+'/'+f,landscape(css(f,s,level)));
 }else{
  if(f==='hub.html')s=s.slice(0,s.indexOf('  /* 矮屏：'))+`</style>\n<script>window.__dshBack=()=>"exit";</script>\n<link rel="stylesheet" href="/genshin-ui.css">\n<style>${read('home.css')}</style>`;
   if(['hub.html','about.html'].includes(f)) {write('out/web/'+f,s)}
  let html=s.replace(/<style([^>]*)>([\s\S]*?)<\/style>/g,(_,a,b)=>`<style${a}>${b.replace(/inset:\s*(0|3px);/g,'top:$1;right:$1;bottom:$1;left:$1;').replace(/:has\(((?:[^()]|\([^()]*\))*)\)/g,has)}</style>`)
   .replace(/<script>([\s\S]*?)<\/script>/g,(_,b)=>'<script>'+es.transformSync(b,{target:'chrome83',charset:'utf8'}).code+'</script>');
  if(['index.html','deck-builder.html','deck-library.html','state-editor.html'].includes(f))html=html.replace('</head>','<script defer src="/relations41.js"></script></head>');
  write('out/css83/'+f,html);
 }
}
write('out/web/relations41.js',read('compat.js').replace('__RELATIONS__',JSON.stringify([...relations.values()])));
console.log(entries,relations.size);
