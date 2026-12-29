import assert from 'node:assert/strict';
import {validateDecision} from './decision-contract.mjs';
import {poolOf} from '../packages/ai/src/pools.ts';
import {deckKey} from '../packages/ai/src/deck-identity.ts';
const cards=Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]);
const deck={characters:[1101,1201,1301],cards};
const partition=poolOf(deckKey(deck.characters,cards));
const example={version:1,step:1,seat:0,match:{id:'fixture',rules:'7.3.0',engine:'fixture',policy:'fixture',source:'ai-ai',partition,decks:[deck,deck],first:0,winner:null,status:'complete',information:'fair',seed:123},
  view:{round:1,dice:[1,1,1],hand:[],enemyDiceCount:3,enemyHandCount:2,board:[0,1].map(()=>deck.characters.map((id,i)=>({id,health:10,energy:0,active:i===0,aura:0})))},
  actions:[{key:'skill:11012:',dice:[1,1,1]},{key:'end',dice:[]}],chosen:'end',
  label:{teacher:'fixture',worlds:2,depth:4,scores:[{key:'end',wins:1,losses:1,draws:0,cutoffs:0,average:0}]}};
const inputs=validateDecision(example);
assert.deepEqual(inputs,validateDecision({...example,label:null,match:{...example.match,winner:1}}));
const corrupt=[x=>x.view.enemyHand=[1],x=>x.view.board[0][0].private=1,x=>x.match.status='timeout',x=>x.match.information='open',x=>x.match.partition='incorrect',x=>x.actions[0].dice=[8],x=>x.chosen='unknown',x=>x.actions.push(x.actions[0]),x=>x.label.scores[0].wins++,x=>x.label.scores[0].average=NaN,x=>x.label.scores[0].average=1,x=>x.label.scores[0].key='missing'];
for(const change of corrupt){const copy=structuredClone(example);change(copy);assert.throws(()=>validateDecision(copy));}
console.log('PASS synthetic contract:',corrupt.length,'rejections');
