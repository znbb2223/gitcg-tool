import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,createCardEntity,EntryStatus,Aura} from '@gi-tcg/core';
import {createAi,playChecked,fastReply,isPayable} from '@gi-tcg/ai';

const data = getData(CURRENT_VERSION);
const cases = {
  direct:{enemy:[3,0,0],hp:1,oz:true},
  knockout:{enemy:[3,9,0]},
  backline:{lead:1401,energy:3,enemy:[8,2,2]},
  sweep:{lead:1401,energy:3,enemy:[4,2,2]},
  core:{enemy:[2,0,0],core:true},
  icicle:{enemy:[2,0,0],ice:true,dice:[2]},
  iceShield:{enemy:[2,0,0],ice:true,dice:[2],shield:true},
  iceMelt:{enemy:[4,0,0],ice:true,dice:[2],pyro:true},
  iceFast:{enemy:[5,0,0],ice:true,dice:[2,3,3,3],fast:true,lead:1201,steps:2},
  iceNormal:{enemy:[5,0,0],ice:true,dice:[2,3,3,3],lead:1201},
  escape:{hp:1,oz:true,ended:true,dice:[2],steps:2},
  overload:{hp:3,oz:true,ended:true,burning:true,dice:[2],steps:2},
  shieldSafe:{hp:1,oz:true,ended:true,ownShield:true,dice:[2]},
  initiative:{hp:1,oz:true,dice:[2],steps:3},
  safeEnd:{hp:1,dice:[2],steps:2},
  healFirst:{hp:1,oz:true,ended:true,solo:true,food:true,steps:3},
  healCounter:{hp:2,counter:true,solo:true,food:true,enemy:[3,9,0],steps:2},
  winBeforeCounter:{hp:2,counter:true,solo:true,enemy:[3,0,0]},
  counterLoss:{hp:2,counter:true,solo:true,enemy:[3,9,0]},
  counterShield:{hp:2,counter:true,solo:true,ownShield:true,enemy:[3,9,0]},
  trapLoss:{hp:2,trap:true,solo:true,enemy:[3,9,0]},
  trapSpent:{hp:2,solo:true,enemy:[3,9,0]},
  guoba:{hp:2,guoba:true,ended:true,dice:[2],steps:2},
  foodOrLose:{hp:1,oz:true,ended:true,solo:true,food:true,dice:[],steps:2},
  counterFoodShort:{hp:1,counter:true,solo:true,food:true,enemy:[3,9,0],steps:2},
  chargedEscape:{hp:1,oz:true,ended:true,dice:[2],steps:2,unsafe:true},
  selfDamage:{lead:1310,hp:6},
  belowCost:{lead:1310,hp:5},
  iceNoPay:{enemy:[5,0,0],ice:true,dice:[2,3,3],fast:true,lead:1201,steps:2},
  coreCounter:{enemy:[2,0,0],hp:2,solo:true,counter:true,core:true},
};

function setup(who,c) {
  const lead = c.lead ?? 1301;
  const decks = [0,1].map(i=>({characters:i===who ? [lead,lead===1301?1201:1301,1103] : [2401,1401,1101],
    cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),noShuffle:true}));
  const s = Game.createInitialState({data,decks,randomSeed:59,versionBehavior:CURRENT_VERSION});
  Object.assign(s,{phase:'action',prevPhase:'action',currentTurn:who,roundNumber:2});
  for (const p of s.players) {
    p.activeCharacterId = p.characters[0].id;
    for (const ch of p.characters) { ch.entryStatus=EntryStatus.Settled; }
  }
  const me = s.players[who], enemy = s.players[1-who];
  me.dice = [...(c.dice ?? (lead===1401 ? [4,4,4] : [3,3,3]))];
  enemy.dice = [];
  enemy.declaredEnd = !!c.ended;
  const health = (p,hp) => p.characters.forEach((ch,i)=>{
    assert.ok(hp[i]>=0 && hp[i]<=ch.variables.maxHealth);
    Object.assign(ch.variables,{alive:Number(hp[i]>0),health:hp[i]});
  });
  health(me,[c.hp??10,c.solo?0:9,c.solo?0:8]);
  health(enemy,c.enemy??[8,9,9]);
  me.characters[0].variables.energy = c.energy??0;
  if (c.pyro) { enemy.characters[0].variables.aura=Aura.Pyro; }
  if (c.burning) { me.characters[0].variables.aura=Aura.Pyro; }
  if (c.core) { enemy.characters[0].entities.push(createCardEntity(s,124014)); }
  if (c.ice) { me.combatStatuses.push(createCardEntity(s,111031)); }
  if (c.fast) { me.combatStatuses.push(createCardEntity(s,303206)); }
  if (c.shield) { enemy.combatStatuses.push(createCardEntity(s,111)); }
  if (c.ownShield) { me.combatStatuses.push(createCardEntity(s,111)); }
  if (c.oz) { enemy.summons.push(createCardEntity(s,114011)); }
  if (c.guoba) { enemy.summons.push(createCardEntity(s,113021)); }
  if (c.unsafe) { Object.assign(me.characters[1].variables,{health:3,aura:Aura.Pyro}); }
  if (c.trap) {
    const trap=createCardEntity(s,124052);
    trap.variables.usage=1;
    me.combatStatuses.push(trap);
  }
  if (c.counter) { me.combatStatuses.push(createCardEntity(s,113063)); }
  if (c.food) { me.hands=[createCardEntity(s,333005)]; }
  return s;
}

async function play(who,c,forced=null) {
  const s = setup(who,c);
  const moves = [];
  const game = new Game(s,{resumeAtActionRequest:true,stopBeforeAction:st=>st.roundNumber>2 || moves.length>=(c.steps??1)});
  let position;
  const decisions=[];
  const bot = createAi({who,data,seed:59,blunderRate:0,selectAction:async(req,ctx)=>{
    position=ctx.position;
    assert.ok(ctx.heuristicScores.every(r=>Number.isFinite(r.score)));
    if (forced && !moves.length) {
      const index=position.options.findIndex(a=>a.legal && (a.skill===forced || a.kind===forced));
      assert.ok(index>=0,'counterfactual not legal');
      return {chosenActionIndex:index,usedDice:position.options[index].payment};
    }
    return null;
  }});
  for (const side of [0,1]) {
    game.players[side].io = {notify:side===who?bot.notify:()=>{},rpc:async req=>{
      const reply=side===who?await bot.rpc(req):fastReply(req,'end',()=>0.1);
      if (req.request.$case==='action') {
        const {chosenActionIndex,usedDice} = reply.response.value;
        const a=req.request.value.action[chosenActionIndex];
        assert.ok(isPayable(a));
        const v=a.action.value;
        moves.push({own:side===who,kind:v.skillDefinitionId??v.cardDefinitionId??a.action.$case,
          paid:usedDice,fast:a.isFast,target:v.characterDefinitionId});
        if (side===who) {
          const option=position.options[chosenActionIndex];
          assert.ok(option.legal);
          assert.deepEqual(usedDice,option.payment);
          const arrow=position.options.find(x=>x.skill===13102);
          decisions.push({threats:position.threats,chosen:chosenActionIndex,remaining:option.unspent.length,
            arrow:arrow?.preview?.selfDamage,knockouts:option.preview?.kills??0});
        }
      }
      return reply;
    }};
  }
  const winner=await playChecked(game);
  const st=game.state, me=st.players[who], enemy=st.players[1-who];
  const hp=p=>p.characters.map(ch=>ch.variables.health);
  return {moves,hp:hp(me),enemy:hp(enemy),dice:me.dice.length,round:st.roundNumber,turn:st.currentTurn===who,
    terminal:st.phase==='gameEnd',winner:winner===null?null:winner===who,decisions};
}

function verify(name,c,result) {
  const {moves,decisions,hp,enemy,turn,terminal,winner,round,dice}=result;
  const [first,second]=moves;
  const {threats,chosen,knockouts}=decisions[0];
  const wins=['direct','sweep','icicle','iceMelt','iceFast','winBeforeCounter'].includes(name);
  assert.equal(terminal,wins);
  assert.equal(winner,wins?true:null);
  assert.equal(threats.finishes.includes(chosen),wins && name!=='iceFast');
  assert.ok(first.own && hp[0]>0);
  if (wins) { assert.deepEqual(enemy,[0,0,0]); }
  if (first.kind==='switchActive') { assert.deepEqual(first.paid,[2]); }
  if (first.kind===333005) { assert.ok(first.fast && !first.paid.length); }
  if (round===2) { assert.equal(dice,decisions.at(-1).remaining); }
  switch (name) {
    case 'direct': case 'winBeforeCounter':
      assert.equal(first.kind,13012);
      assert.deepEqual(first.paid,[3,3,3]);
      assert.equal(hp[0],c.hp);
      assert.equal(knockouts,1);
      break;
    case 'knockout':
      assert.deepEqual(enemy,[0,9,0]);
      assert.ok(!turn && knockouts===1 && !threats.finishes.length);
      break;
    case 'sweep': case 'backline':
      assert.equal(first.kind,14013);
      assert.deepEqual(first.paid,[4,4,4]);
      assert.equal(knockouts,wins?3:2);
      if (!wins) { assert.deepEqual(enemy,[4,0,0]); assert.ok(!turn); }
      break;
    case 'core':
      assert.deepEqual(enemy,[1,0,0]);
      assert.deepEqual(threats.knockouts,[]);
      assert.deepEqual(threats.finishes,[]);
      break;
    case 'icicle': case 'iceMelt': case 'iceShield':
      assert.equal(first.kind,'switchActive');
      assert.equal(dice,0);
      if (c.shield) { assert.deepEqual(enemy,[1,0,0]); assert.ok(!turn); }
      break;
    case 'iceFast':
      assert.ok(first.fast && first.target===1301 && second.own);
      assert.equal(decisions[0].remaining,3);
      assert.equal(second.kind,13012);
      assert.deepEqual(second.paid,[3,3,3]);
      assert.ok(decisions[1].threats.finishes.includes(decisions[1].chosen));
      break;
    case 'iceNormal':
      assert.ok(!first.fast && !turn && moves.length===1);
      assert.equal(enemy[0],3);
      break;
    case 'iceNoPay':
      assert.ok(first.fast && second.own && decisions[0].remaining===2);
      assert.equal(second.kind,'switchActive');
      assert.equal(enemy[0],1);
      assert.equal(dice,1);
      break;
    case 'escape': case 'overload': case 'initiative': case 'guoba': case 'chargedEscape':
      assert.ok(threats.endDanger && first.kind==='switchActive' && hp[0]===c.hp);
      assert.equal(round,3);
      assert.equal(turn,false);
      assert.ok(hp.every(v=>v>0));
      if (c.unsafe) { assert.deepEqual(hp,[1,3,7]); }
      if (name==='initiative') { assert.ok(!second.own && moves[2].own); }
      break;
    case 'safeEnd': case 'shieldSafe':
      assert.equal(first.kind,'declareEnd');
      assert.equal(round,3);
      assert.equal(turn,!c.ended);
      assert.ok(!threats.endDanger && hp[0]===1);
      break;
    case 'healFirst': case 'foodOrLose':
      assert.ok(first.kind===333005 && threats.endDanger);
      assert.equal(round,3);
      assert.equal(hp[0],1);
      break;
    case 'healCounter': case 'counterFoodShort':
      assert.ok(first.kind===333005 && threats.counterRisks.length>0);
      assert.ok(second.own && decisions[0].remaining===3);
      assert.equal(second.kind,c.hp===2?13012:'declareEnd');
      assert.equal(enemy[0],c.hp===2?0:3);
      assert.equal(hp[0],c.hp===2?1:2);
      break;
    case 'counterLoss': case 'trapLoss': case 'coreCounter':
      assert.ok(threats.counterRisks.length || threats.losses.length);
      assert.equal(first.kind,'declareEnd');
      assert.equal(hp[0],2);
      assert.ok(!turn);
      break;
    case 'counterShield': case 'trapSpent':
      assert.deepEqual(threats.counterRisks,[]);
      assert.equal(first.kind,13012);
      assert.deepEqual(enemy,[0,9,0]);
      assert.equal(hp[0],c.ownShield?1:2);
      break;
    case 'selfDamage': case 'belowCost':
      assert.equal(decisions[0].arrow,Number(c.hp>=6));
      assert.equal(first.kind,13103);
      assert.equal(hp[0],c.hp);
      break;
    default: assert.fail(`unverified case ${name}`);
  }
}

// Exercise the rejected action on a fresh engine, not by editing winner/HP.
const controls = {counterLoss:13012,trapLoss:13012,healCounter:13012,coreCounter:13012,
  escape:'declareEnd',overload:'declareEnd',foodOrLose:'declareEnd',selfDamage:13102,belowCost:13102};
const results=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const result=await play(who,c);
    let alternative;
    try {
      verify(name,c,result);
      if (Object.hasOwn(controls,name)) {
        const other=await play(who,c,controls[name]);
        if (name==='selfDamage'||name==='belowCost') {
          assert.equal(other.hp[0],5);
          assert.equal(other.enemy[0],6);
        } else {
          assert.equal(other.hp[0],0);
          assert.equal(other.winner,c.solo?false:null);
        }
        alternative={forced:controls[name],hp:other.hp,winner:other.winner};
      }
    } catch (error) {
      console.error(name,who,JSON.stringify(result));
      throw error;
    }
    results.push({name,who,...result,alternative});
  }
}
console.log(JSON.stringify({rules:CURRENT_VERSION,results}));
