// Assemble a fresh Web output without modifying the archival 180 reproducer.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'../../../release180');
const [input,destination,levelArg]=process.argv.slice(2);
const level=Number(levelArg);
if(![83,105,120].includes(level)||!input||!destination||fs.existsSync(destination)){throw Error('Expected input, new destination and tier 83/105/120');}
const read=name=>fs.readFileSync(path.join(base,name),'utf8');
const builder=read('build.cjs');
if(crypto.createHash('sha256').update(builder).digest('hex')!=='3817860b67e72b6a605d8d30f200db2909dd7e971f3a06ac5778cd7fc62c5736'){throw Error('Review CSS conversion before use');}
const source=builder.slice(builder.indexOf('const relations='),builder.indexOf('const entries='));
const deps=process.env.AI_DEPS||path.resolve(base,'..');
const lib=id=>require(path.join(deps,'node_modules/.pnpm',id,'node_modules',id.split('@')[0]));
const {css,relations}=new Function('lightning','postcss','read',source+'\nreturn {css,relations};')(lib('lightningcss@1.32.0'),lib('postcss@8.5.9'),read);
const boards=fs.readdirSync(path.join(base,'board')).filter(n=>/^board\d+\.css$/.test(n)).sort();
if(boards.length!==17){throw Error('Missing board layers');}
fs.cpSync(input,destination,{recursive:true,errorOnExist:true,force:false});
const output=(name,text)=>fs.writeFileSync(path.join(destination,name),text);
const load=name=>fs.readFileSync(path.join(destination,name),'utf8');
const tier=(name,text)=>level===120?text:css(name,text,level);
for(const name of boards){output(name,tier(name,read('board/'+name))+(name==='board38.css'?'\n'+read('confirm45.css'):''));}
const duplicate='.gi-tcg-card-data-viewer .viewer-info,.gi-tcg-card-data-viewer .portrait-stats,.gi-tcg-card-data-viewer .expanded-skill-type{display:none}';
for(const file of fs.readdirSync(path.join(destination,'assets'))){
  const name='assets/'+file;
  // Vite can retain explicit resource management even in worker IIFEs.
  // Older WebViews reject the whole chunk before the game can start.
  if(file.endsWith('.js') && /\busing\s+\w+\s*=/.test(load(name))){
    const result=lib('esbuild@0.27.7').transformSync(load(name),{
      target:'chrome'+level,supported:{using:false},minifyWhitespace:true,
    });
    output(name,result.code);
  }
 if(file.endsWith('.css')){output(name,tier(name,load(name).replace(duplicate,'')));}
 if(level===83 && /^App-.*\.js$/.test(file)){
   let js=load(name).replace(/(`)\$\{([^`]+)\}cqh`/g,'`calc(${$2} * var(--unit41))`').replaceAll('transform:`var(--override-transform,','transform:`var(--t41, ) var(--r41, ) var(--s41, ) var(--override-transform,');
   if(js.replaceAll('--board-cqh43','').includes('cqh'))throw Error('Unconverted dice positions');
   output(name,js);
 }
}
const html=load('index.html');
const links=boards.map(n=>`<link rel="stylesheet" href="/${n}">`).join('');
const compat=level===83?'<script defer src="/relations41.js"></script>':'';
if(level===83){
  const legacy=fs.readFileSync(path.join(__dirname,'keyframes83.js'),'utf8');
  output('relations41.js',legacy+'\n'+read('compat.js').replace('__RELATIONS__',JSON.stringify([...relations.values()])));
}
output('index.html',html.replace('</head>',`<style>${tier('motion18.css',read('motion18.css'))}</style>${links}${compat}</head>`));
if(!boards.every(n=>load('index.html').includes(`href="/${n}"`) && load(n).trim()))throw Error('Incomplete board styles');
console.log('board layers',boards.length,'tier',level,'relations',relations.size);
