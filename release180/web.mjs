// Production exported the viewer separately. Eliminate the newer viewer's duplicate
// display reset from the core CSS, not from the viewer stylesheet itself.
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'..'),pkg=resolve(root,'packages/standalone');
process.chdir(pkg);
const req=createRequire(resolve(pkg,'package.json'));
const {build}=await import(pathToFileURL(req.resolve('vite')));
const core=resolve(root,'packages/web-ui-core/dist'),viewer=resolve(root,'packages/card-data-viewer/dist');
const css=readFileSync(core+'/style.css','utf8');
const extra='.gi-tcg-card-data-viewer .viewer-info,.gi-tcg-card-data-viewer .portrait-stats,.gi-tcg-card-data-viewer .expanded-skill-type{display:none}';
if(css.split(extra).length!==2)throw Error('Unexpected viewer reset; review the CSS delta before porting');
const file=resolve(core,'release180.css');writeFileSync(file,css.replace(extra,''));
await build({logLevel:'error',plugins:[{name:'support-motion',transformIndexHtml(){return [{tag:'style',children:readFileSync(resolve(import.meta.dirname,'motion18.css'),'utf8'),injectTo:'head'}]}}],resolve:{alias:[{find:/^@gi-tcg\/web-ui-core$/,replacement:core+'/index.js'},{find:'@gi-tcg/web-ui-core/style.css',replacement:file},{find:/^@gi-tcg\/card-data-viewer$/,replacement:viewer+'/index.js'},{find:'@gi-tcg/card-data-viewer/style.css',replacement:viewer+'/style.css'}]},build:{outDir:resolve(root,process.env.WEB180 || 'out/web180')}});
