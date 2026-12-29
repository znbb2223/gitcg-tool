import {
  CURRENT_VERSION, DiceType, EntryStatus, Game, StateSymbol, createCardEntity,
  createRpcResponse, exposeState, type AttachmentState, type EntityState, type GameData,
  type GameState, type PlayerState, type Version, type SkillDefinition,
} from '@gi-tcg/core';
import {
  PbPhaseType, type Action, type PbEntityState, type PbGameState,
} from '@gi-tcg/typings';
import { isPayable } from './position';
import { summarizePreview, type ShieldDataSource } from './evaluate';
import { decisionActions } from './observation';

interface Replacement {
  seat:0|1;
  ids:number[];
  id:number;
  tied?:boolean;
  // Only a strictly preferable own choice can be reused at the real prompt.
  key?:string;
}

export type EndForecast = {
  status:'estimated';
  opponent:'already-ended' | 'assume-end';
  terminal:boolean;
  winner:0 | 1 | null;
  next:0 | 1 | null;
  round:number;
  hp:number[][];
  active:number[];
  summons:[number,number|null][][];
  replacements:Replacement[];
  replies:Replacement[];
  lines:number;
  assumptions:string[];
} | {
  status:'unknown';
  reason:'not-action' | 'unsupported' | 'invalid-action' | 'engine' | 'random' | 'choice' | 'limit';
};

export interface EndPlan {
  end:EndForecast;
  alternatives:Map<number,EndForecast>;
  initiative?:InitiativeRace;
}

export interface InitiativeRace {
  end:InitiativeLine;
  attacks:InitiativeLine[];
  preferEnd:boolean;
}

export type InitiativeLine={status:'unknown'} | {
  status:'conditional';
  dice:'synthetic-omni';
  roll:0|1|null;
  free:0|1|null;
  lethalSkill:number|null;
  winner:0|1|null;
  terminal:boolean;
};

export function fullData(data:ShieldDataSource | undefined):data is GameData {
  return !!data?.characters && 'extensions' in data && 'attachments' in data;
}

function endTrigger(skill:SkillDefinition) {
  return skill.triggerOn==='onEndPhase' || skill.triggerOn==='onDeclareEnd' ||
    skill.triggerOn==='onRoundEnd' || skill.triggerOn==='onAction' || skill.triggerOn==='onBeforeAction';
}

// Rebuild from the same public notification used by the basic player. This
// API deliberately has no GameState, RNG iterator or real opponent deck input.
export function shadow(view:PbGameState, who:0|1, data:GameData, version:Version) {
  const deck = (seat:number) => ({characters:view.player[seat].character.map(c=>c.definitionId),
    cards:[],noShuffle:true});
  const state = Game.createInitialState({data,decks:[deck(0),deck(1)],randomSeed:60013,versionBehavior:version});
  const visibleIds = view.player.flatMap((p,i)=>[
    ...p.character.map(c=>c.id),
    ...[...p.character.flatMap(c=>c.entity),...p.combatStatus,...p.summon,...p.support,
      ...(i===who?p.handCard:[])].flatMap(e=>[e.id,...e.attachment.map(a=>a.id)]),
  ]);
  const base = {...state,iterators:{id:Math.min(state.iterators.id,...visibleIds)-1,random:60013}};
  const entity = (e:PbEntityState):EntityState => {
    const initial = createCardEntity(base,e.definitionId);
    const variables = {...initial.variables};
    if (e.variableName && e.variableName===initial.definition.visibleVarName) {
      variables[e.variableName] = e.variableValue;
    }
    if (e.hintIcon!==undefined) { variables.hintIcon=e.hintIcon; }
    if (!e.hasUsagePerRound) {
      for (const k of Object.keys(variables)) {
        if (/^usagePerRound\d*$/.test(k)) { variables[k]=0; }
      }
    }
    const attachments = e.attachment.map((a):AttachmentState=>{
      const definition=data.attachments.get(a.definitionId);
      if (!definition) { throw new Error('Unknown attachment'); }
      return {[StateSymbol]:'attachment',id:a.id,definition,variables:Object.fromEntries(
        Object.entries(definition.varConfigs).map(([k,v])=>[k,k===a.variableName?a.variableValue:v.initialValue]))};
    });
    return {...initial,id:e.id,variables,attachments};
  };
  // A plain event with no draw trigger stands in for unknown slots. Counts
  // are public, card identity is not. Never inspect a hidden slot's contents.
  const slots = (length:number) => Array.from({length},()=>createCardEntity(base,332004));
  const side = (seat:0|1):PlayerState => {
    const p=view.player[seat], initial=base.players[seat];
    const active=p.character.find(c=>c.id===p.activeCharacterId && !c.defeated);
    if (!active) { throw new Error('Missing active'); }
    return {...initial,activeCharacterId:active.id,declaredEnd:p.declaredEnd,legendUsed:p.legendUsed,
      canCharged:p.dice.length%2===0,dice:p.dice.map(d=>d===0?DiceType.Void:d as DiceType),
      characters:p.character.map((ch,i)=>{
        const c=initial.characters[i];
        return {...c,id:ch.id,entryStatus:EntryStatus.Settled,entities:ch.entity.map(entity),
          variables:{...c.variables,health:ch.health,maxHealth:ch.maxHealth,alive:ch.defeated?0:1,
            aura:ch.aura,energy:ch.specialEnergyName?0:ch.energy,maxEnergy:ch.specialEnergyName?c.variables.maxEnergy:ch.maxEnergy,
            ...(ch.specialEnergyName?{[ch.specialEnergyName]:ch.energy}:{})}};
      }),
      combatStatuses:p.combatStatus.map(entity),summons:p.summon.map(entity),supports:p.support.map(entity),
      hands:seat===who?p.handCard.map(entity):slots(p.handCard.length),pile:slots(p.pileCard.length)};
  };
  const projected:GameState = {...base,phase:view.phase===PbPhaseType.END?'end':'action',
    prevPhase:'action',currentTurn:view.currentTurn===0?0:1,
    roundNumber:view.roundNumber,players:[side(0),side(1)]};
  return projected;
}

// Only replay the exact public first action and payment. Never substitute a
// similarly named card or different target when the projected world disagrees.
export function sameAction(a:Action,b:Action) {
  const x=a.action,y=b.action;
  if (!x || !y || a.isFast!==b.isFast || !isPayable(b)) { return false; }
  if (x.$case==='elementalTuning' && y.$case==='elementalTuning') {
    return x.value.removedCardId===y.value.removedCardId && x.value.targetDice===y.value.targetDice;
  }
  if (x.$case==='switchActive' && y.$case==='switchActive') {
    return x.value.characterId===y.value.characterId && x.value.characterDefinitionId===y.value.characterDefinitionId;
  }
  if (x.$case==='useSkill' && y.$case==='useSkill') {
    return x.value.skillDefinitionId===y.value.skillDefinitionId &&
      JSON.stringify(x.value.targetIds)===JSON.stringify(y.value.targetIds);
  }
  if (x.$case==='playCard' && y.$case==='playCard') {
    return x.value.cardId===y.value.cardId && x.value.cardDefinitionId===y.value.cardDefinitionId &&
      x.value.willBeEffectless===y.value.willBeEffectless &&
      JSON.stringify(x.value.targetIds)===JSON.stringify(y.value.targetIds);
  }
  return x.$case==='declareEnd' && y.$case==='declareEnd';
}

// Deliberately omit IO status, opaque hidden IDs and allocator state. Check the
// public board again because the opponent may have acted instead of passing.
function replacementKey(view:PbGameState,who:0|1) {
  const entity=(e:PbEntityState)=>[e.definitionId,e.variableName,e.variableValue,e.hasUsagePerRound,
    e.hintIcon,e.attachment.map(a=>[a.definitionId,a.variableName,a.variableValue])];
  return JSON.stringify([view.phase,view.roundNumber,view.currentTurn,view.player.map((p,i)=>[
    p.declaredEnd,p.legendUsed,p.activeCharacterId,p.dice,p.pileCard.length,
    i===who?p.handCard.map(entity):p.handCard.length,p.summon.map(entity),p.combatStatus.map(entity),
    p.support.map(entity),p.character.map(c=>[c.id,c.definitionId,c.defeated,c.health,c.maxHealth,
      c.aura,c.energy,c.maxEnergy,c.tags,c.entity.map(entity)]),
  ])]);
}

type Estimate=Extract<EndForecast,{status:'estimated'}>;

// Compare terminal outcomes first, then the difference in survivors, then HP.
// Do not attach a probability to an opponent's replacement choice.
function compareLines(a:Estimate,b:Estimate,who:0|1) {
  const outcome=(e:Estimate)=>e.winner===null?0:e.winner===who?1:-1;
  const balance=(e:Estimate,value:(n:number)=>number)=>e.hp[who].reduce((s,n)=>s+value(n),0)-
    e.hp[1-who].reduce((s,n)=>s+value(n),0);
  const alive=(n:number)=>Number(n>0);
  return outcome(a)-outcome(b) || balance(a,alive)-balance(b,alive) || balance(a,n=>n)-balance(b,n=>n);
}

/** Public conditional lines: optional switch/card, then both sides pass.
 * Stop on transition to roll, before generating next-round dice or actions. */
export async function forecastEndPhase(view:PbGameState, who:0|1, data:GameData,
  first?:Action, version:Version=CURRENT_VERSION):Promise<EndForecast> {
  if (view.phase!==PbPhaseType.ACTION || view.currentTurn!==who || view.winner!==undefined ||
      view.player[who].declaredEnd) { return {status:'unknown',reason:'not-action'}; }
  if (first && (!isPayable(first) || !['switchActive','playCard','declareEnd'].includes(first.action?.$case??''))) {
    return {status:'unknown',reason:'invalid-action'};
  }
  return projectLines(view,who,data,first,version);
}

async function projectLines(view:PbGameState,who:0|1,data:GameData,first?:Action,
  version:Version=CURRENT_VERSION):Promise<EndForecast> {
  let projected:GameState;
  try { projected=shadow(view,who,data,version); }
  catch { return {status:'unknown',reason:'unsupported'}; }
  // A mid-skill snapshot lacks the remaining event queue. Replay each other
  // path from the same action boundary, never from a half-resolved skill.
  let lines=0;
  const replies:Replacement[]=[];
  async function explore(prefix:number[],known?:Estimate):Promise<EndForecast> {
    if (!known && ++lines>8) { return {status:'unknown',reason:'limit'}; }
    const base=known??await replay(projected,view,who,first,prefix);
    if (base.status==='unknown') { return base; }
    const choice=base.replacements[prefix.length];
    if (!choice) { return base; }
    if (prefix.length>=6) { return {status:'unknown',reason:'limit'}; }
    let best:Estimate|undefined;
    let tied=false;
    for (const id of choice.ids) {
      const result=await explore([...prefix,id],id===choice.id?base:undefined);
      if (result.status==='unknown') { return result; }
      const delta=best?compareLines(result,best,choice.seat):1;
      if (delta>0) { best=result; tied=false; }
      else if (!delta) { tied=true; }
    }
    if (!best) { return {status:'unknown',reason:'choice'}; }
    if (tied) {
      best.replacements[prefix.length].tied=true;
      delete best.replacements[prefix.length].key;
      if (!best.assumptions.includes('representative-tie')) { best.assumptions.push('representative-tie'); }
    } else if (choice.seat===who) {
      // Keep contingencies even when the opponent deviates from its best
      // replacement. Only a matching public prompt can select one of them.
      replies.push(best.replacements[prefix.length]);
    }
    return best;
  }
  const result=await explore([]);
  if (result.status==='estimated') { result.lines=lines; result.replies=replies; }
  return result;
}

async function replay(projected:GameState,view:PbGameState,who:0|1,first:Action|undefined,
  prefix:readonly number[]):Promise<EndForecast> {
  const replacements:Replacement[]=[];
  const game = new Game(projected,{silent:true,skipPreview:true,resumeAtActionRequest:true});
  const boundary = new Error('End of current round');
  const assumptions = new Set(['public-projection','default-rules-config','private-counters-reset']);
  if (view.player.some((p,i)=>p.pileCard.length || (i!==who && p.handCard.length))) {
    assumptions.add('hidden-slots');
  }
  let actions=0,pauses=0;
  let failure:Extract<EndForecast,{status:'unknown'}> | undefined;
  game.onIoError=()=>{ failure ??= {status:'unknown',reason:'engine'}; };
  game.onPause=async (s,mutations)=>{
    if (++pauses>256) { failure={status:'unknown',reason:'limit'}; throw boundary; }
    if (mutations.some(m=>m.type==='stepRandom')) { failure={status:'unknown',reason:'random'}; throw boundary; }
    if (s.phase==='roll' && s.roundNumber>view.roundNumber) { throw boundary; }
  };
  for (const seat of [0,1] as const) {
    game.players[seat].io={notify:()=>{},rpc:async req=>{
      const body=req.request;
      if (body?.$case==='chooseActive' && body.value.candidateIds.length) {
        const ids=body.value.candidateIds;
        if (ids.length===1) { return createRpcResponse('chooseActive',{activeCharacterId:ids[0]}); }
        const id=prefix[replacements.length]??ids[0];
        // Simultaneous hidden choices cannot be modeled as sequential replies.
        if (!ids.includes(id) || game.state.players.every(p=>p.defeatedSwitching)) {
          failure={status:'unknown',reason:'choice'};
          throw boundary;
        }
        assumptions.add(seat===who?'own-replacement':'opponent-best-reply');
        replacements.push({seat,ids,id,key:seat===who?replacementKey(exposeState(who,game.state),who):undefined});
        return createRpcResponse('chooseActive',{activeCharacterId:id});
      }
      if (body?.$case!=='action') {
        failure={status:'unknown',reason:'choice'};
        throw boundary;
      }
      if (++actions>3 || (actions===1 && seat!==who)) {
        failure={status:'unknown',reason:'limit'};
        throw boundary;
      }
      const forced=actions===1?first:undefined;
      const index=body.value.action.findIndex(a=>forced?sameAction(forced,a):a.action?.$case==='declareEnd' && isPayable(a));
      if (index<0) {
        failure={status:'unknown',reason:'invalid-action'};
        throw boundary;
      }
      return createRpcResponse('action',{chosenActionIndex:index,usedDice:[...(forced??body.value.action[index]).autoSelectedDice]});
    }};
  }
  try { await game.start(); }
  catch (error) {
    if (error!==boundary) { return {status:'unknown',reason:'engine'}; }
  }
  if (failure) { return failure; }
  if (replacements.length<prefix.length) { return {status:'unknown',reason:'choice'}; }
  const after=game.state;
  const terminal=after.phase==='gameEnd';
  if ((!actions && projected.phase!=='end') || (!terminal && after.phase!=='roll')) {
    return {status:'unknown',reason:'engine'};
  }
  return {status:'estimated',opponent:projected.phase==='end' || view.player[1-who].declaredEnd?'already-ended':'assume-end',
    terminal,winner:after.winner,next:terminal?null:after.currentTurn,round:after.roundNumber,
    hp:after.players.map(p=>p.characters.map(c=>c.variables.health)),
    summons:after.players.map(p=>p.summons.map((e):[number,number|null]=>[e.definition.id,
      e.definition.visibleVarName==='usage'?(e.variables.usage??null):null])),
    active:after.players.map(p=>p.activeCharacterId),assumptions:[...assumptions],replacements,replies:[],lines:1};
}

// Only the changePhase notification precedes the entire onEndPhase queue.
// Later END notifications (including chooseActive) cannot be replayed as a round.
export async function replacementAfterEnd(entry:PbGameState,current:PbGameState,who:0|1,
  data:ShieldDataSource|undefined,ids:readonly number[],version?:Version) {
  if (!fullData(data) || entry.roundNumber!==current.roundNumber || current.phase!==PbPhaseType.END ||
      entry.phase!==PbPhaseType.END || entry.winner!==undefined || ids.length<2) { return; }
  const result=await projectLines(entry,who,data,undefined,version);
  if (result.status!=='estimated') { return; }
  const key=replacementKey(current,who);
  const matches=result.replies.filter(r=>r.seat===who && r.key===key && r.ids.length===ids.length &&
    r.ids.every(id=>ids.includes(id)));
  if (matches.length===1) { return matches[0].id; }
}

// A separate counterfactual, not a forecast of actual dice. Play the exact
// first skill or pass, then pass until the first unrestricted action next
// round. Test an immediate winning skill with real payment, not damage alone.
export async function probeInitiative(view:PbGameState,who:0|1,data:GameData,
  first?:Action,version:Version=CURRENT_VERSION):Promise<InitiativeLine> {
  const unknown={status:'unknown'} as const;
  if (view.phase!==PbPhaseType.ACTION || view.currentTurn!==who || view.player[who].declaredEnd ||
      view.winner!==undefined || (first && (!isPayable(first) || first.action?.$case!=='useSkill'))) {
    return unknown;
  }
  let projected:GameState;
  try { projected=shadow(view,who,data,version); }
  catch { return unknown; }
  const stop=new Error('initiative boundary');
  let roll:0|1|null=null,free:0|1|null=null,lethalSkill:number|null=null;
  let failed=false,actions=0,pauses=0;
  let noLethal:InitiativeLine|undefined;
  const game=new Game(projected,{silent:true,resumeAtActionRequest:true,stopBeforeAction:s=>
    s.roundNumber>view.roundNumber && free!==null});
  game.onIoError=()=>{ failed=true; };
  game.onPause=async (s,mutations)=>{
    if (++pauses>256 || mutations.some(m=>m.type==='stepRandom')) { failed=true; throw stop; }
    if (s.roundNumber>view.roundNumber && s.phase==='roll') { roll??=s.currentTurn; }
    if (s.roundNumber>view.roundNumber+1) { failed=true; throw stop; }
  };
  for (const seat of [0,1] as const) {
    game.players[seat].config.alwaysOmni=true;
    game.players[seat].io={notify:()=>{},rpc:async req=>{
      const body=req.request;
      if (body?.$case==='rerollDice' && game.state.roundNumber===view.roundNumber+1) {
        return createRpcResponse('rerollDice',{diceToReroll:[]});
      }
      if (body?.$case!=='action' || ++actions>4) { failed=true; throw stop; }
      const options=body.value.action;
      if (game.state.roundNumber>view.roundNumber) {
        free=seat;
        const visible=exposeState(seat,game.state);
        const index=decisionActions(options).findIndex(a=>a.action?.$case==='useSkill' && isPayable(a) &&
          summarizePreview(a,seat,visible).finishes);
        if (index<0) {
          // Save the actual request boundary. The mandatory RPC reply is only
          // for unwinding the isolated game; its effects must never be scored.
          noLethal={status:'conditional',dice:'synthetic-omni',roll,free,lethalSkill:null,winner:null,terminal:false};
          return createRpcResponse('action',{chosenActionIndex:options.findIndex(a=>a.action?.$case==='declareEnd'),usedDice:[]});
        }
        const chosen=options[index].action;
        if (chosen?.$case!=='useSkill') { failed=true; throw stop; }
        lethalSkill=chosen.value.skillDefinitionId;
        return createRpcResponse('action',{chosenActionIndex:index,usedDice:[...options[index].autoSelectedDice]});
      }
      const forced=actions===1?first:undefined;
      const index=options.findIndex(a=>forced?sameAction(forced,a):a.action?.$case==='declareEnd' && isPayable(a));
      if (index<0 || (actions===1 && seat!==who)) { failed=true; throw stop; }
      return createRpcResponse('action',{chosenActionIndex:index,usedDice:[...(forced??options[index]).autoSelectedDice]});
    }};
  }
  try { await game.start(); }
  catch { return unknown; }
  if (failed || !actions) { return unknown; }
  if (noLethal) { return noLethal; }
  return {status:'conditional',dice:'synthetic-omni',roll,free,lethalSkill,
    winner:game.state.winner,terminal:game.state.phase==='gameEnd'};
}

// At most one pass line plus the legal switches and two fast defensive cards.
// No recursive AI calls, no stale action queue, no sampling of real hidden cards.
export async function planEndPhase(view:PbGameState,who:0|1,data:ShieldDataSource|undefined,
  actions:readonly Action[],pool:readonly number[],version?:Version):Promise<EndPlan|undefined> {
  if (!fullData(data) || !pool.some(i=>actions[i].action?.$case==='declareEnd')) { return; }
  const me=view.player[who], enemy=view.player[1-who];
  // No tactical choice with only End. When a normal skill is available,
  // prioritize its live preview unless a low-health race warrants a pass line.
  if (pool.length===1) { return; }
  if (me.dice.length>=3 && pool.some(i=>actions[i].action?.$case==='useSkill')) {
    if (!enemy.declaredEnd && enemy.dice.length>=3) { return; }
    if (view.player.every(p=>p.character.every(ch=>ch.defeated || ch.health>4))) { return; }
  }
  // A narrow race: neither player can switch, no hidden hand or current
  // enemy dice, and every alternative is a turn-ending, all-in attack.
  const skills=pool.map(i=>actions[i]).filter(a=>a.action?.$case!=='declareEnd');
  const race=!enemy.declaredEnd && !enemy.dice.length && me.dice.length===3 &&
    view.player.every(p=>!p.handCard.length && p.character.filter(c=>!c.defeated).length===1) &&
    me.character.some(c=>!c.defeated && c.health<=3) && skills.length>0 && skills.length<=3 &&
    skills.every(a=>a.action?.$case==='useSkill' && !a.isFast && a.autoSelectedDice.length===3 &&
      !summarizePreview(a,who,view).finishes);
  const triggers = (e:PbEntityState) => data.entities.get(e.definitionId)?.skills.some(endTrigger);
  const relevant = view.player.some(p=>p.summon.length || p.support.some(triggers) || p.combatStatus.some(triggers) ||
    p.character.some(ch=>ch.entity.some(triggers) || data.characters.get(ch.definitionId)?.skills.some(endTrigger))) ||
    me.handCard.some(triggers);
  if (!relevant && !race) { return; }
  const end=await forecastEndPhase(view,who,data,undefined,version);
  const plan:EndPlan={end,alternatives:new Map()};
  if (race && end.status==='estimated' && !end.terminal && end.next===who) {
    const pass=await probeInitiative(view,who,data,undefined,version);
    const attacks:InitiativeLine[]=[];
    if (pass.status==='conditional' && pass.free===who && pass.lethalSkill!==null && pass.winner===who) {
      for (const skill of skills) { attacks.push(await probeInitiative(view,who,data,skill,version)); }
    }
    plan.initiative={end:pass,attacks,preferEnd:attacks.length===skills.length && attacks.every(line=>
      line.status==='conditional' && line.free===1-who && line.lethalSkill!==null && line.winner===1-who)};
  }
  if (end.status==='unknown' || end.winner===who) { return plan; }
  const endangered=me.character.filter((ch,i)=>!ch.defeated && end.hp[who][i]===0);
  if (!endangered.length) { return plan; }
  let cards=0;
  for (const i of pool) {
    const a=actions[i];
    const act=a.action;
    if (act?.$case==='playCard' && a.isFast && !act.value.willBeEffectless && cards<2 &&
        a.preview.some(({mutation:m})=>
          (m?.$case==='damage' && endangered.some(ch=>ch.id===m.value.targetId) && m.value.healKind!==0) ||
          (m?.$case==='createEntity' && m.value.who===who && m.value.entity?.variableName==='shield'))) {
      cards++;
    } else if (act?.$case!=='switchActive') { continue; }
    plan.alternatives.set(i,await forecastEndPhase(view,who,data,a,version));
  }
  return plan;
}
