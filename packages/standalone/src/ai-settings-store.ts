export const scopes = {sim:'对战模拟器',lab:'实验室',train:'牌组测试'};
export type AiScope = keyof typeof scopes;
export const levels = {serious:'认真',normal:'标准',casual:'休闲'};
export const movers = {random:'随机',first:'甲方 / AI 先手',second:'乙方 / 玩家先手'};
export const sources = {code:'指定牌组码',library:'本地牌组库',saved:'我的牌组',build:'现场自组'};
export const draws = {random:'完全随机',fresh:'优先未遇',variety:'不同阵容优先'};
export const disclosure = {full:'完整展示',team:'仅展示角色',end:'结束后揭晓'};
export const intervals = {0:'紧凑',300:'适中',800:'清晰'};
export const speeds = {0:'即时',200:'快速',500:'自然',1000:'舒缓'};
export interface AiSettings {
  level:keyof typeof levels; first:keyof typeof movers; source:keyof typeof sources;
  draw:keyof typeof draws; reveal:keyof typeof disclosure; avoid:boolean;
  delayMs:number; gap:number; pause:boolean; threads:number;
}
export const defaults:AiSettings={level:'serious',first:'random',source:'code',draw:'random',reveal:'full',avoid:true,delayMs:500,gap:300,pause:true,threads:0};
const key=(scope:AiScope)=>`gi-tcg-ai2-v1:${scope}`;
function choice<T extends object>(values:T,value:unknown,fallback:keyof T){
  return typeof value==='string' && Object.prototype.hasOwnProperty.call(values,value)?value as keyof T:fallback;
}
function bounded(value:unknown,max:number,fallback:number){
  return typeof value==='number' && Number.isFinite(value)?Math.min(max,Math.max(0,Math.round(value))):fallback;
}
export function normalize(raw:unknown,scope:AiScope):AiSettings {
  const s=(raw && typeof raw==='object'?raw:{}) as Partial<AiSettings>;
  const pause=typeof s.pause==='boolean'?s.pause:true;
  if(scope!=='sim'){return {...defaults,delayMs:0,gap:0,pause,threads:bounded(s.threads,8,0)};}
  return {...defaults,level:choice(levels,s.level,'serious'),first:choice(movers,s.first,'random'),
    source:choice(sources,s.source,'code'),draw:choice(draws,s.draw,'random'),reveal:choice(disclosure,s.reveal,'full'),
    avoid:typeof s.avoid==='boolean'?s.avoid:true,delayMs:bounded(s.delayMs,3000,500),
    gap:typeof s.gap==='number' && [0,300,800].includes(s.gap)?s.gap:300,pause};
}
export function loadAiSettings(scope:AiScope){
  try{return normalize(JSON.parse(localStorage.getItem(key(scope))??'null'),scope);}
  catch{return normalize(null,scope);}
}
export function saveAiSettings(scope:AiScope,value:AiSettings){
  try{localStorage.setItem(key(scope),JSON.stringify(normalize(value,scope)));return true;}
  catch{return false;}
}
export function concurrency(scope:'train'|'lab'){
  const cores=Math.max(1,(navigator.hardwareConcurrency||2)-1);
  const memory=(navigator as Navigator & {deviceMemory?:number}).deviceMemory??4;
  return Math.min(cores,memory<=2?1:8,loadAiSettings(scope).threads||2);
}
