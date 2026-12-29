import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Game, CURRENT_VERSION, CORE_VERSION, createCardEntity, EntryStatus, Aura} from '@gi-tcg/core';
import getData from '@gi-tcg/data';
import {fastReply,playChecked} from '@gi-tcg/ai';

const data = getData(CURRENT_VERSION);
const seats = [0,1];
const teams = [[[1101,1201,1301],[1401,1501,1601]],[[1302,1102,1202],[1402,1502,1602]]];
function fixture(index,first) {
  const decks = teams[index].map(characters => ({characters,noShuffle:true,
    cards:Array.from({length:15},(_,i) => 332001+i).flatMap(id => [id,id])}));
  return {...Game.createInitialState({data,decks,randomSeed:58001+index,versionBehavior:CURRENT_VERSION}),currentTurn:first};
}

// Script both seats, not the outcome. Leave the default round/hand limits,
// draw, discard, reroll, initiative and terminal processing to the engine.
async function run(state,options={}) {
  const game = new Game(state,options);
  const turns = [];
  for (const who of seats) {
    game.players[who].io = {notify:()=>{},rpc:async req => {
      if (req.request.$case === 'action') {
        turns.push([game.state.roundNumber,who]);
        assert.ok(turns.length <= 2*state.config.maxRoundsCount);
      }
      return fastReply(req,'end',()=>0.5);
    }};
  }
  const winner = await playChecked(game);
  assert.equal(winner,game.state.winner);
  return {winner,turns,after:game.state};
}

const draws = [], specials = [];
for (const first of seats) {
  for (const index of seats) {
    const state = fixture(index,first);
    const {winner,turns,after} = await run(state);
    assert.equal(after.phase,'gameEnd');
    assert.equal(winner,null);
    assert.equal(after.roundNumber,state.config.maxRoundsCount);
    assert.equal(after.roundNumber,15);
    const rounds = new Set(turns.map(([r])=>r));
    assert.equal(rounds.size,14);
    for (let round=1;round<=14;round++) {
      assert.deepEqual(turns.filter(([r])=>r===round).map(([,who])=>who),[first,1-first]);
    }
    for (const p of after.players) {
      assert.equal(p.hands.length,state.config.maxHandsCount);
      assert.equal(p.pile.length,0);
    }
    draws.push({first,index,teams:teams[index],phase:after.phase,winner,terminalRound:after.roundNumber,
      actionRounds:rounds.size,actions:turns.length,handCap:after.players[0].hands.length,emptyPiles:true,
      turnDigest:createHash('sha256').update(JSON.stringify(turns)).digest('hex')});
  }
  // At the last end phase, summon damage must resolve before the round cap.
  // One point of shielding changes lethal overload to a surviving draw.
  for (const shielded of [false,true]) {
    const state = fixture(0,first);
    Object.assign(state,{phase:'action',prevPhase:'action',roundNumber:14});
    for (const p of state.players) {
      p.activeCharacterId = p.characters[0].id;
      for (const ch of p.characters) { ch.entryStatus = EntryStatus.Settled; }
    }
    const enemy = state.players[1-first];
    enemy.declaredEnd = true;
    const [target,...others] = enemy.characters;
    Object.assign(target.variables,{health:3,aura:Aura.Pyro});
    for (const c of others) { Object.assign(c.variables,{health:0,alive:0}); }
    state.players[first].summons.push(createCardEntity(state,114011));
    if (shielded) {
      const shield = createCardEntity(state,111);
      shield.variables.shield = 1;
      enemy.combatStatuses.push(shield);
    }
    const {winner,after,turns} = await run(state,{resumeAtActionRequest:true});
    const hp = after.players[1-first].characters[0].variables.health;
    assert.deepEqual(turns,[[14,first]]);
    assert.equal(after.phase,'gameEnd');
    assert.equal(winner,shielded ? null : first);
    assert.equal(hp,shielded ? 1 : 0);
    assert.equal(after.roundNumber,shielded ? 15 : 14);
    specials.push({first,shielded,winner,hp,terminalRound:after.roundNumber});
  }
}
const stopped = await run(fixture(0,0),{stopBeforeAction:()=>true});
assert.equal(stopped.winner,null);
assert.equal(stopped.after.phase,'action');
assert.equal(stopped.turns.length,0);
console.log(JSON.stringify({rules:CURRENT_VERSION,engine:CORE_VERSION,draws,specials,cutoffPhase:stopped.after.phase}));
