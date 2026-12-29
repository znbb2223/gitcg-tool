import 'core-js';
import {createSignal,For,Show} from 'solid-js';
import {render} from '@solidjs/web';
import {AiControls} from './ai-controls';
import {scopes,normalize,defaults,loadAiSettings,saveAiSettings,type AiScope,type AiSettings} from './ai-settings-store';
import './ai-settings.css';
function Settings(){
  const arg=new URLSearchParams(location.search).get('scope');
  const initial=arg==='train'||arg==='lab'?arg:'sim';
  const [scope,setScope]=createSignal<AiScope>(initial);
  const [settings,setSettings]=createSignal(loadAiSettings(initial));
  const [status,setStatus]=createSignal('更改后自动保存，下局生效');
  const update=(patch:Partial<AiSettings>)=>{
    const next=normalize({...settings(),...patch},scope());
    setSettings(next);setStatus(saveAiSettings(scope(),next)?'已保存 · 下局生效':'无法保存，请检查存储空间');
  };
  return <div class="ai-settings-page">
    <header class="ai-settings-bar"><button onClick={()=>history.length>1?history.back():location.replace('/hub.html')}>返回</button><b>AI 设置</b><span class="spacer"/><button onClick={()=>update(defaults)}>恢复本页默认</button></header>
    <main class="ai-settings-body">
      <nav><For each={Object.keys(scopes) as AiScope[]}>{s=><button aria-pressed={scope()===s?'true':'false'} onClick={()=>{setScope(s);setSettings(loadAiSettings(s));setStatus('各页独立保存');}}>{scopes[s]}</button>}</For></nav>
      <section><h3>{scopes[scope()]}</h3>
      <Show when={scope()==='sim'} fallback={<>
        <label><span>并行对局</span><select value={String(settings().threads)} onChange={e=>update({threads:Number(e.currentTarget.value)})}>
          <option value="0">自动 · 最多 2 路</option><For each={[1,2,3,4,5,6,7,8]}>{n=><option value={n}>最多 {n} 路</option>}</For></select></label>
        <p class="ai-settings-tip">双方全力出牌，无展示等待。多核设备至少保留一个核心的并发余量，低内存设备限制为一路。</p>
      </>}><AiControls value={settings()} update={update}/></Show>
      <label><span>退到后台暂停</span><input type="checkbox" checked={settings().pause} onChange={e=>update({pause:e.currentTarget.checked})}/></label>
      </section>
      <section><h3>公平对战 · 始终启用</h3><p class="ai-settings-tip">不会读取对方隐藏手牌、完整牌表、隐藏骰色或未来抽牌顺序。</p></section>
      <p role="status">{status()}</p>
    </main>
  </div>;
}
render(()=><Settings/>,document.getElementById('root')!);
