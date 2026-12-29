// Copyright (C) 2024-2025 Guyutongxue
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

import { For, Match, Show, Switch, createSignal, onSettled, untrack } from "solid-js";
import getData from "@gi-tcg/data";
import {
  CURRENT_VERSION,
  GameStateLogEntry,
  Version,
  deserializeGameStateLog,
  VERSIONS,
  Deck,
  Game,
  GameState,
  DetailLogEntry,
} from "@gi-tcg/core";
import { StandaloneChild } from "./StandaloneChild";
import { StandaloneParent } from "./StandaloneParent";
import './lobby.css';
import {decodeComplete} from './deck-identity';
import {getNameSync} from '@gi-tcg/assets-manager';
import { DeckBuilder } from "@gi-tcg/deck-builder";
import "@gi-tcg/deck-builder/style.css";
import "@gi-tcg/state-editor/style.css";
import { DEFAULT_ASSETS_MANAGER } from "@gi-tcg/assets-manager";
import { GameStateEditor } from "@gi-tcg/state-editor";
import { exportExperience, importExperience } from "./learning-storage";
import { listCacheLogs, pickTextFile, readCacheLog, saveTextFile } from "./native";
import { GAME_VERSION, validateDeck } from "@gi-tcg/ai";

enum GameMode {
  NotStarted = 0,
  Standalone = 1,
  Editor = 2,
}

/** 本地模拟的玩法：双人 / 人机 / 机机 */
type PlayMode = "pvp" | "ai" | "aiai";

/** 「本地双人」入口暂时关闭，相关对局代码保留，改回 true 即可恢复 */
const ENABLE_PVP = false;

import {AiControls} from './ai-controls';
import {describeDeck,opponent} from './opponents';
import { RANDOM_DECK_CODES } from "./data/random-deck-codes";
import {loadAiSettings,saveAiSettings,normalize,type AiSettings} from "./ai-settings-store";
import { validateDeckRules } from "./deck-rules";


/** 每次进入从牌组库里随机挑两套预填（不做任何筛选） */
const pickRandomCode = (exclude?: string) => {
  const pool = RANDOM_DECK_CODES.filter((code) => code !== exclude);
  return pool[Math.floor(Math.random() * pool.length)] ?? RANDOM_DECK_CODES[0] ?? "";
};
const INIT_DECK0 = pickRandomCode();
const INIT_DECK1 = pickRandomCode(INIT_DECK0);

if (import.meta.env.DEV) {
  // Debug here!
}

export function App() {
  if (window.opener !== null) {
    // eslint-disable-next-line solid/components-return-once
    return <StandaloneChild />;
  }
  const [mode, setMode] = createSignal<GameMode>(GameMode.NotStarted);
  const [fromSnapshot, setFromSnapshot] = createSignal(false);
  const [logs, setLogs] = createSignal<GameStateLogEntry[]>();
  const [replayDetailLog, setReplayDetailLog] = createSignal<DetailLogEntry[]>([]);
  const [replayDetailRanges, setDetailRanges] = createSignal<number[]>([]);
  const [replayFrameMutations, setFrameMutations] = createSignal<unknown[][]>([]);
  const [replayHistoryBlocks, setHistoryBlocks] = createSignal<readonly unknown[]>([]);
  const [replayFrameHistory, setFrameHistory] = createSignal<unknown[][]>([]);
  const saved = loadAiSettings("sim");
  const [deck0, setDeck0] = createSignal(INIT_DECK0);
  const [deck1, setDeck1] = createSignal(INIT_DECK1);
  const [version, setVersion] = createSignal<Version>(CURRENT_VERSION);
  const [playMode, setPlayMode] = createSignal<PlayMode>("ai");
  const [settings,setSettings]=createSignal(saved);
  const [more,setMore]=createSignal(false);
  const [error,setError]=createSignal('');
  const drawOpponent=(s:AiSettings)=>{
    const next=opponent(s,deck1());
    setDeck0(next);
    setError(next?'':'没有可用牌组，请添加牌组或更换来源。');
  };
  const update=(patch:Partial<AiSettings>)=>{
    const next=normalize({...settings(),...patch},'sim');
    setSettings(next);setError('');
    if(['library','saved'].includes(next.source) && ('source' in patch || 'draw' in patch || 'avoid' in patch)){drawOpponent(next);}
    if(!saveAiSettings('sim',next)){setError('无法保存，设置仅本次生效');}
  };
  if(['saved','library'].includes(saved.source)){untrack(()=>drawOpponent(saved));}
  const REPLAY_KEY = "gi-tcg-replay-bundle";

  const setOrientation = (mode: "landscape" | "portrait") => {
    (window as { AndroidHost?: { setOrientation?: (mode: string) => void } })
      .AndroidHost?.setOrientation?.(mode);
  };

  // 系统返回键：对局/摆盘回到配置页，配置页才回工具首页
  (window as { __dshBack?: () => string }).__dshBack = () => untrack(() => {
    const cancel = document.querySelector<HTMLButtonElement>("#cancel-replay");
    if (cancel) {
      cancel.click();
      return "handled";
    }
    if (mode() === GameMode.Standalone && fromSnapshot()) {
      // 从摆盘器开的局：标记恢复草稿后回退历史到摆盘器（不新增条目）
      sessionStorage.setItem("gi-tcg-editor-resume", "1");
      history.back();
      return "handled";
    }
    if (mode() === GameMode.Standalone && editorLaunched()) {
      // 摆盘器开的局：退回摆盘器，保留刚才的盘面方便继续调试
      setMode(GameMode.Editor);
      return "handled";
    }
    if (mode() === GameMode.Standalone || mode() === GameMode.Editor) {
      setMode(GameMode.NotStarted);
      return "handled";
    }
    // 开局页没有可退的子界面时，回到进入模拟器之前的页面
    return "back";
  });

  /** 从日志 bundle / 单局日志里选择一局，返回反序列化后的状态日志 */
  const chooseReplay = (raw: unknown) =>
    new Promise<GameStateLogEntry[]>((resolve, reject) => {
      const bundle = raw as {
        kind?: string;
        games?: {
          index: number;
          winner: number | null;
          finished?: boolean;
          rounds?: number;
          stateLog: string;
          detailLog?: unknown;
          detailRanges?: number[];
          frameMutations?: unknown[][];
          historyBlocks?: readonly unknown[];
          frameHistory?: unknown[][];
        }[];
      };
      if (Array.isArray(bundle.games)) {
        if (!bundle.games.length) {
          reject(new Error("日志中没有对局"));
          return;
        }
        const overlay = document.createElement("div");
        overlay.style.cssText =
          "position:fixed;inset:0;background:#000c;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:safe center;overflow:auto;padding:16px;gap:12px;font-family:system-ui;color:#fff";
        const title = document.createElement("div");
        title.textContent = `共 ${bundle.games.length} 局，选择要重演的：`;
        title.style.cssText = "font-size:18px;margin-bottom:8px";
        overlay.appendChild(title);
        for (const game of bundle.games) {
          const btn = document.createElement("button");
          const resultText = game.finished === false ? "未结束" : game.winner === null ? "平局" : `玩家${game.winner + 1} 获胜`;
          btn.textContent = `第 ${game.index} 局 · ${resultText} · ${game.rounds ?? "?"} 回合`;
          btn.style.cssText =
            "min-width:260px;padding:12px 18px;border-radius:10px;border:1px solid #c8a15a;background:#1f242a;color:#f0e6d2;font-size:15px";
          btn.onclick = () => {
            overlay.remove();
            setReplayDetailLog(
              (Array.isArray(game.detailLog) ? game.detailLog : []) as DetailLogEntry[],
            );
            setDetailRanges(Array.isArray(game.detailRanges) ? game.detailRanges : []);
            setFrameMutations(
              Array.isArray(game.frameMutations) ? game.frameMutations : [],
            );
            setHistoryBlocks(
              Array.isArray(game.historyBlocks) ? game.historyBlocks : [],
            );
            setFrameHistory(
              Array.isArray(game.frameHistory) ? game.frameHistory : [],
            );
            try {
              const entry = typeof game.stateLog === "string" ? JSON.parse(game.stateLog) : game.stateLog;
              const version = entry.gv?.replace(/^official\//, "");
              resolve(deserializeGameStateLog(getData(version as Version), entry));
            } catch (error) {
              reject(error);
            }
          };
          overlay.appendChild(btn);
        }
        const cancel = document.createElement("button");
        cancel.id = "cancel-replay";
        cancel.textContent = "取消";
        cancel.style.cssText =
          "margin-top:8px;padding:8px 18px;border-radius:8px;border:none;background:#555;color:#fff";
        cancel.onclick = () => {
          overlay.remove();
          reject(new DOMException("已取消", "AbortError"));
        };
        overlay.appendChild(cancel);
        document.body.appendChild(overlay);
        return;
      }
      setReplayDetailLog([]);setDetailRanges([]);setFrameMutations([]);setHistoryBlocks([]);setFrameHistory([]);
      const entry = raw as { gv?: string };
      try {
        const version = entry.gv?.replace(/^official\//, "");
        resolve(deserializeGameStateLog(getData(version as Version), raw as never));
      } catch (error) {
        reject(error);
      }
    });

  const importLog = () =>
    new Promise<GameStateLogEntry[]>((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/json";
      input.onchange = (e) => {
        const file = (e.target as HTMLInputElement)?.files?.[0];
        if (!file) {
          reject(`Failed to read uploaded file`);
          return;
        }
        const reader = new FileReader();
        reader.onload = (event) => {
          const contents = event.target?.result as string;
          try {
            chooseReplay(JSON.parse(contents)).then(resolve, reject);
          } catch (error) {
            reject(error);
          }
        };
        reader.readAsText(file);
      };
      input.oncancel = () => {
        reject(new DOMException("已取消", "AbortError"));
      };
      input.click();
    });

  const replayError = (error: unknown) => {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      alert(`回放加载失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const openPendingReplay = () => {
  setOrientation("landscape");
  const pendingReplay = sessionStorage.getItem(REPLAY_KEY);
  if (pendingReplay) {
    sessionStorage.removeItem(REPLAY_KEY);
    let parsed;
    try {
      parsed = JSON.parse(pendingReplay);
      if (parsed?.kind === 'cached-replay') {
        const name = parsed.name;
        const text = listCacheLogs().some(entry => entry.name === name) && readCacheLog(name);
        if (!text) {
          throw new Error('缓存日志已失效，请重新选择或导入已导出的日志');
        }
        parsed = JSON.parse(text);
      }
    } catch (error) {
      replayError(error);
      return;
    }
    if (parsed?.kind === "gi-tcg-game-log-bundle" || Array.isArray(parsed?.games)) {
      chooseReplay(parsed)
        .then((logs) => {
          setLogs(logs);
          setMode(GameMode.Standalone);
        })
        .catch(replayError);
    } else {
      try {
        if (parsed?.stateLog) {
          const replayLog = typeof parsed.stateLog === "string" ? JSON.parse(parsed.stateLog) : parsed.stateLog;
          const version = replayLog.gv?.replace(/^official\//, "");
          setLogs(
            deserializeGameStateLog(getData(version as Version), replayLog as never),
          );
          setFrameMutations(Array.isArray(parsed.frameMutations)?parsed.frameMutations:[]);
          setHistoryBlocks(Array.isArray(parsed.historyBlocks)?parsed.historyBlocks:[]);
          setFrameHistory(Array.isArray(parsed.frameHistory)?parsed.frameHistory:[]);
          setReplayDetailLog(Array.isArray(parsed.detailLog) ? parsed.detailLog : []);
          setDetailRanges(
            Array.isArray((parsed as { detailRanges?: number[] }).detailRanges)
              ? ((parsed as { detailRanges?: number[] }).detailRanges as number[])
              : [],
          );
        } else {
          const entry = parsed as { gv?: string };
          const version = entry.gv?.replace(/^official\//, "");
          setLogs(
            deserializeGameStateLog(getData(version as Version), parsed as never),
          );
        }
        setMode(GameMode.Standalone);
      } catch (error) {
        alert(`回放加载失败：${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  };
  const downloadExperience = () => {
    const name = `ai-experience-${GAME_VERSION}-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      saveTextFile(name, exportExperience());
    } catch (error) {
      alert(`导出失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const uploadExperience = async () => {
    try {
      const text = await pickTextFile();
      if (text === null) {
        return;
      }
      const result = importExperience(text);
      alert(`已导入经验：${result.games} 局 / ${result.decks} 副牌组`);
    } catch (error) {
      alert(`导入失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  let deckBuilderDialog!: HTMLDialogElement;
  const [loadDeckBuilder, setLoadDeckBuilder] = createSignal(false);
  const [deckBuilderValue, setDeckBuilderValue] = createSignal<Deck>({
    characters: [],
    cards: [],
  });
  const openDeckBuilder = () => {
    try {
      setDeckBuilderValue(DEFAULT_ASSETS_MANAGER.decode(deck1()));
    } catch {
      setDeckBuilderValue({ characters: [], cards: [] });
    }
    setLoadDeckBuilder(true);
    deckBuilderDialog.showModal();
  };
  const closeDeckBuilder = () => {
    deckBuilderDialog.close();
  };
  const loadDeckBuilderValue = async () => {
    const code = prompt(`Input share code:`);
    if (code === null) {
      return;
    }
    try {
      const deck = DEFAULT_ASSETS_MANAGER.decode(code);
      setDeckBuilderValue(deck);
    } catch (e) {
      if (e instanceof Error) {
        alert(e.message);
      }
      console.error(e);
    }
  };
  const saveDeckBuilderValue = async () => {
    const deck = deckBuilderValue();
    try {
      Game.createInitialState({ decks: [deck, deck], data: getData(version()) });
      const code = DEFAULT_ASSETS_MANAGER.encode(deck);
      await navigator.clipboard.writeText(code);
      alert(`Deck code copied to clipboard: ${code}`);
    } catch (e) {
      if (e instanceof Error) {
        alert(e.message);
      }
      console.error(e);
    }
  };

  const editorInitialState = () => {
    const d0 = deck0();
    const d1 = deck1();
    try {
      const deck0 = DEFAULT_ASSETS_MANAGER.decode(d0);
      const deck1 = DEFAULT_ASSETS_MANAGER.decode(d1);
      return Game.createInitialState({
        decks: [deck0, deck1],
        data: getData(version()),
      });
    } catch (e) {
      if (e instanceof Error) {
        alert(e.message);
      }
      console.error(e);
    }
  };
  // 摆盘器提交后的局面快照：打完对局按返回时，回到摆盘器仍是同一盘面
  const [editorSnapshot, setEditorSnapshot] = createSignal<GameState | null>(null);
  const [editorLaunched, setEditorLaunched] = createSignal(false);

  const deckLabel = (who: 0 | 1) => playMode() === "ai"
    ? (who === 0 ? "AI 牌组" : "我的牌组")
    : playMode()==='aiai'?(who===0?'甲方牌组':'乙方牌组'):(who===0?'先手牌组':'后手牌组');
  const autoDeck=()=>playMode()!=='pvp' && settings().source==='build';
  const drawn=()=>playMode()!=='pvp' && ['saved','library'].includes(settings().source);
  const [editing,edit]=createSignal<number>(-1);
  const [starting,setStarting]=createSignal(false);
  const launch=async()=>{
    if(starting()){return;}
    setStarting(true);
    try{await startMatch();}finally{setStarting(false);}
  };
  const startMatch = async () => {
    const deckData = await DEFAULT_ASSETS_MANAGER.getDeckData().catch(() => null);
    if (!deckData) {
      alert("无法读取构筑规则，未开始对局。请检查离线资源。");
      return;
    }
    for (const who of [0, 1] as const) {
      if (who === 0 && autoDeck()) {
        continue;
      }
      try {
        const deck = DEFAULT_ASSETS_MANAGER.decode((who === 0 ? deck0() : deck1()).trim());
        const errors = validateDeckRules(deck, { extraErrors: validateDeck(deck, deckData).errors });
        if (errors.length) {
          throw new Error(errors[0]);
        }
      } catch (error) {
        alert(`${deckLabel(who)}无效，请检查牌组码。${error instanceof Error ? error.message : ""}`);
        return;
      }
    }
    setVersion(CURRENT_VERSION);
    setLogs(undefined);
    setFromSnapshot(false);
    setEditorLaunched(false);
    setReplayDetailLog([]);
    setDetailRanges([]);
    setFrameMutations([]);
    setHistoryBlocks([]);
    setFrameHistory([]);
    setMode(GameMode.Standalone);
  };

  const onEditorSubmit = (state: GameState) => {
    setEditorSnapshot(state);
    setEditorLaunched(true);
    setLogs([{ state, canResume: true }]);
    setMode(GameMode.Standalone);
  };

  // 摆盘器的「开始对局」：把快照经 sessionStorage 带过来，直接以该局面开局
  onSettled(() => {
    openPendingReplay();
    const pendingSnapshot = sessionStorage.getItem("gi-tcg-start-snapshot");
    if (pendingSnapshot) {
      sessionStorage.removeItem("gi-tcg-start-snapshot");
      try {
        const payload = JSON.parse(pendingSnapshot) as {
          mode?: PlayMode;
          version?: string;
          log?: Parameters<typeof deserializeGameStateLog>[1];
        };
        if (payload?.log) {
          const snapshotVersion = VERSIONS.find((v) => v === payload.version) ?? CURRENT_VERSION;
          const restored = deserializeGameStateLog(getData(snapshotVersion), payload.log);
          if (restored.length > 0) {
            setVersion(snapshotVersion);
            setFromSnapshot(true);
            setPlayMode(payload.mode ?? "ai");
            setLogs(restored);
            // 摆盘器「开始对局」直接开局（与配置页开局同一套布局逻辑）
            setMode(GameMode.Standalone);
          }
        }
      } catch (error) {
        console.error(error);
      }
    }
  });

  return (
    <div>
      <Switch>
        <Match when={mode() === GameMode.NotStarted}>
          <main class="duel-lobby">
            <header>
              <button type="button" onClick={()=>location.href='/hub.html'}>‹ 工具箱</button>
              <h1>对局准备</h1>
              <nav aria-label="对局模式">
                <button aria-pressed={playMode()==='ai'?'true':'false'} onClick={()=>setPlayMode('ai')}>人机对战</button>
                <button aria-pressed={playMode()==='aiai'?'true':'false'} onClick={()=>setPlayMode('aiai')}>观战</button>
                <Show when={ENABLE_PVP}><button aria-pressed={playMode()==='pvp'?'true':'false'} onClick={()=>setPlayMode('pvp')}>双人</button></Show>
              </nav>
              <nav><button onClick={async()=>{const logs=await importLog().catch(replayError);if(logs){setLogs(logs);setMode(1);}}}>导入日志</button>
              <button onClick={()=>setMode(GameMode.Editor)}>摆盘器</button></nav>
            </header>
            <div class="match-grid">
              <div class="rosters">
              <For each={[0,1] as const}>{who=>{
                const code=()=>who===0?deck0():deck1();
                const write=who===0?setDeck0:setDeck1;
                const editable=()=>who===1||(!autoDeck()&&!drawn());
                const hidden=()=>who===0 && (autoDeck() || (drawn()&&settings().reveal==='end'));
                return <section class="team">
                  <div class="deck-actions">
                    <b>{deckLabel(who)}</b>
                    <Show when={!hidden() && (editable() || settings().reveal==='full')}><button onClick={()=>alert(describeDeck(code(),true))}>详情</button></Show>
                    <Show when={editable()}><button onClick={()=>edit(editing()===who?-1:who)}>{editing()===who?'收起':'牌组码'}</button></Show>
                    <Show when={who!==0||!autoDeck()}><button onClick={()=>who===0&&drawn()?drawOpponent(settings()):write(pickRandomCode(code()))}>换一套</button></Show>
                  </div>
                  <Show when={!hidden() && decodeComplete(code())} fallback={<div class="concealed">{hidden()?(autoDeck()?'开局时自动组牌':'对局结束后揭晓'):'请填写完整的牌组码'}</div>}>
                    {deck=><div class="portraits"><For each={deck().characters}>{id=><figure>
                      <img alt="" src={`/assets-local/api/v5/image/${id}/unspecified/full.webp`} onError={e=>{e.currentTarget.style.visibility='hidden';}}/>
                      <figcaption>{getNameSync('CHS',id)??id}</figcaption>
                    </figure>}</For></div>}
                  </Show>
                  <Show when={editable() && editing()===who}><div class="deck-edit"><input aria-label={deckLabel(who)+'码'} id={'deck'+who} value={code()} onFocus={e=>e.currentTarget.select()} onInput={e=>write(e.currentTarget.value.trim())}/></div></Show>
                </section>;
              }}</For>
              </div>
              <aside>
                <Show when={playMode()!=='pvp'}>
                  <AiControls value={settings()} update={update} compact={!more()}/>
                  <button type="button" class="ai-more" onClick={()=>setMore(!more())}>{more()?'收起设置 ↑':'更多 AI 设置 ↓'}</button>
                  <Show when={more()}>
                    <label><input type="checkbox" checked={settings().pause} onChange={e=>update({pause:e.currentTarget.checked})}/>退到后台暂停</label>
                    <small>公平对战始终开启 · 设置自动保存</small>
                  </Show>
                  <p role="alert">{error()}</p>
                </Show>
                <button class="start-match" disabled={starting()} onClick={launch}>{starting()?'准备中…':playMode()==='aiai'?'开始观战':'开始对局'}</button>
              </aside>
            </div>
          </main>
        </Match>
        <Match when={mode() === GameMode.Standalone}>
          <StandaloneParent
            logs={logs()}
            autoStartFromSnapshot={fromSnapshot()}
            importedDetailLog={replayDetailLog()}
            initialDetailRanges={replayDetailRanges()}
            initialFrameMutations={replayFrameMutations()}
            initialHistoryBlocks={replayHistoryBlocks()}
            initialFrameHistory={replayFrameHistory()}
            deck0={autoDeck() ? INIT_DECK0 : deck0().trim()}
            deck1={deck1().trim()}
            version={version()}
            playMode={playMode()}
            settings={settings()}
            aiBuildsDeck={autoDeck()}
            onExit={() => {if(drawn()){drawOpponent(settings());}setMode(GameMode.NotStarted);}}
          />
        </Match>
        <Match when={mode() === GameMode.Editor}>
          <GameStateEditor
            initialValue={editorSnapshot() ?? editorInitialState()}
            onSubmit={onEditorSubmit}
          >
            <button
              class="editor-back-button"
              type="button"
              onClick={() => {
                setEditorLaunched(false);
                setMode(GameMode.NotStarted);
              }}
            >
              返回首页
            </button>
          </GameStateEditor>
        </Match>
      </Switch>
      <dialog ref={deckBuilderDialog!} class="deck-builder-dialog">
        <Show when={loadDeckBuilder()}>
          <DeckBuilder
            class="deck-builder"
            deck={deckBuilderValue()}
            onChangeDeck={setDeckBuilderValue}
          />
        </Show>
        <div class="deck-builder-actions">
          <button onClick={closeDeckBuilder}>Close</button>
          <button onClick={saveDeckBuilderValue}>Save</button>
          <button onClick={loadDeckBuilderValue}>Load from code</button>
        </div>
      </dialog>
    </div>
  );
}
