import {createAi} from '../../ai/src/player';
import type {GameData,Version} from '@gi-tcg/core';
import type {AiSettings} from './ai-settings-store';

// Deliberately no option for weights, hidden state, memory, user history or search.
export function officialAi(who:0|1,data:GameData,seed:number,version:Version,level:AiSettings['level']='serious'){
  let random=seed>>>0;
  const bot=createAi({who,data,seed,version,delayMs:0,blunderRate:0,
    selectAction:level==='serious'?undefined:async(req,ctx)=>{
      const {position,heuristicIndex:best,heuristicScores:scores}=ctx;
      const chosen=position.options[best];
      if(chosen.kind!=='useSkill'||chosen.preview?.kills||position.threats.finishes.length||ctx.initiative){return null;}
      random=(Math.imul(random,1664525)+1013904223)>>>0;
      const relaxed=level==='casual';
      if(random/4294967296>(relaxed?0.75:0.28)){return null;}
      const base=scores.find(s=>s.index===best)?.score;
      if(base===undefined){return null;}
      const other=scores.filter(s=>{
        const a=position.options[s.index];
        return s.index!==best && s.score>=base-(relaxed?8:4) && a.legal && a.kind==='useSkill' &&
          a.preview && a.preview.damage>0 && !a.preview.loses && !a.preview.counterRisk && !a.preview.selfKills;
      }).sort((a,b)=>b.score-a.score)[0];
      if(!other){return null;}
      return {chosenActionIndex:other.index,usedDice:[...req.action[other.index].autoSelectedDice]};
    }});
  return bot;
}
