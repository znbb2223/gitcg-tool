import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,EntryStatus,createCardEntity} from '@gi-tcg/core';

export const data=getData(CURRENT_VERSION);
export function setup(who,c) {
  const decks=[0,1].map(side=>({
    characters:side===who?[c.lead??1301,1103,1201]:[1401,1101,1302],noShuffle:true,
    cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),
  }));
  const state=Game.createInitialState({data,decks,randomSeed:6001});
  Object.assign(state,{phase:'action',prevPhase:'action',currentTurn:who,roundNumber:c.round??4});
  for (const p of state.players) {
    p.activeCharacterId=p.characters[0].id;
    p.characters.forEach((ch,i)=>{
      ch.entryStatus=EntryStatus.Settled;
      if (i && (c.solo || (c.oppSolo && p.who!==who))) { Object.assign(ch.variables,{health:0,alive:0}); }
    });
  }
  const me=state.players[who], opp=state.players[1-who];
  me.dice=[...(c.dice??[2])];
  opp.dice=c.reply?[4,4,4]:[];
  if (c.reply) { opp.hands=opp.pile.splice(0,2); }
  opp.declaredEnd=c.ended??true;
  me.characters[0].variables.health=c.hp;
  me.characters[0].variables.aura=c.aura??0;
  opp.characters[0].variables.health=c.oppHp??8;
  const entity=id=>createCardEntity(state,id);
  me.summons=(c.own??[]).map(entity);
  opp.summons=(c.enemy??[]).map(entity);
  if (c.lastUse) { opp.summons[0].variables.usage=1; }
  if (c.support) { me.supports.push(entity(c.support)); }
  if (c.status) { me.characters[0].entities.push(entity(c.status)); }
  if (c.frozen) { me.characters[0].entities.push(entity(106)); }
  if (c.food) { me.hands.push(entity(c.paid?333006:333005)); }
  if (c.shield) { me.combatStatuses.push(entity(111)); }
  if (c.barrier) { me.combatStatuses.push(entity(111012)); }
  return state;
}
