import {For,Show} from 'solid-js';
import {levels,movers,sources,speeds,intervals,draws,disclosure,type AiSettings} from './ai-settings-store';
export function AiControls(props:{value:AiSettings;update:(patch:Partial<AiSettings>)=>void;compact?:boolean}){
  const row=(label:string,key:'first'|'level'|'source'|'draw'|'reveal'|'gap'|'delayMs',options:Record<string,string>)=>(
    <label class="duel-setting"><span>{label}</span>
      <select value={String(props.value[key])} onChange={e=>{
        const text=e.currentTarget.value;
        props.update({[key]:key==='gap'||key==='delayMs'?Number(text):text});
      }}><For each={Object.entries(options)}>{([id,title])=><option value={id}>{title}</option>}</For>
      <Show when={key==='delayMs' && !(props.value.delayMs in speeds)}><option value={String(props.value.delayMs)}>自定义 · {props.value.delayMs} 毫秒</option></Show></select>
    </label>);
  return <div class="ai-controls">
    {row('对战难度','level',levels)}
    <small>{props.value.level==='serious'?'全力对战，不主动放水。':props.value.level==='normal'?'偶尔选择其他可用的进攻技能。':'更常尝试其他进攻技能，适合练习。'}</small>
    {row('初始行动权','first',movers)}
    {row('出牌节奏','delayMs',speeds)}
    <Show when={!props.compact}>
      <label><span>自定义毫秒</span><input type="number" min="0" max="3000" value={props.value.delayMs} onChange={e=>props.update({delayMs:Number(e.currentTarget.value)})}/></label>
      {row('连续行动间隔','gap',intervals)}
      <small>只调整展示节奏，不限制计算时间。</small>
    </Show>
    {row('甲方牌组','source',sources)}
    <Show when={!props.compact}>
      {row('抽取方式','draw',draws)}
      <label><span>避免近期重复</span><input type="checkbox" checked={props.value.avoid} onChange={e=>props.update({avoid:e.currentTarget.checked})}/></label>
      <small>抽取偏好适用于牌组库和我的牌组，候选不足时放宽。</small>
      {row('对手牌组展示','reveal',disclosure)}
      <small>仅控制开局展示，场上角色始终公开。指定牌组码时可编辑原码。</small>
    </Show>
  </div>;
}
