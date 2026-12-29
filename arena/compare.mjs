import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {globSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createAi as createA} from 'arena-arm-A';
import {createAi as createB} from 'arena-arm-B';
import {play,tally} from './main.mjs';

const {ARM_A:a,ARM_B:b,SRC_A:pathA,SRC_B:pathB}=process.env;
assert.equal(createA===createB,pathA===pathB,'policy module resolution mismatch');
function fingerprint(path){
  const hash=createHash('sha256');
  for(const name of globSync('**/*.{ts,json}',{cwd:path}).sort()){
    hash.update(name+'\0').update(readFileSync(join(path,name))).update('\0');
  }
  return hash.digest('hex');
}
const arms=[{name:a,source:fingerprint(pathA)},{name:b,source:fingerprint(pathB)}];
const versions=new Map([[a,createA],[b,createB]]);
const count=Number(process.env.ARENA_BLOCKS??1);
assert.ok(Number.isSafeInteger(count)&&count>=1&&count<=232);
const pairs=[];
const timingUs=[];
const controller = new AbortController();
const interrupt = () => controller.abort();
process.once('SIGINT',interrupt);
schedule: for(let index=0;index<count;index++){
  for(const first of [0,1]){
    const pair=[];
    const times=[];
    for(const policies of [[a,b],[b,a]]){
      const metrics = [0,1].map(() => ({rpc:{},candidates:{},timing:{}}));
      const game = await play(55001+index,index,policies,first,versions,metrics,controller.signal);
      pair.push(game);
      if (game.status === 'ok') {
        game.rpc = metrics.map(m => m.rpc);
        game.candidates = metrics.map(m => m.candidates);
        times.push(metrics.map(({timing}) => Object.fromEntries(Object.entries(timing)
          .map(([label,bins]) => [label,[...bins].sort(([a],[b]) => a-b)]))));
      } else { times.push(null); }
      if (controller.signal.aborted) { break; }
    }
    if(pathA===pathB && pair.length === 2 && pair.every(g=>g.status==='ok')){assert.equal(pair[0].trace,pair[1].trace);}
    pairs.push(pair);
    timingUs.push(times);
    if (controller.signal.aborted) { break schedule; }
  }
}
process.off('SIGINT',interrupt);
// Never invent a mirror for an interrupted game. The offline report can
// diagnose partial pairs, but the legacy pair tally cannot represent them.
const totals=controller.signal.aborted ? null : tally(pairs);
if(pathA===pathB && totals){assert.deepEqual(totals.byArm[0],totals.byArm[1]);}
console.log(JSON.stringify({schema:2,mode:'source-player',pool:'probe',search:false,blunderRate:0,
  plannedBlocks:count,arms,pairs,totals,timingUs}));
if (!totals) { process.exitCode=130; }
else if (totals.excludedPairs) { process.exitCode=1; }
