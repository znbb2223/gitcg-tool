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

import getData from "@gi-tcg/data";
import {
  CancellablePlayerIO,
  type Deck,
  DetailLogEntry,
  Game,
  GameState,
  GameStateLogEntry,
  Version,
  exposeState,
  serializeGameStateLog,
  setAsyncContext,
} from "@gi-tcg/core";

import { createClient, StandaloneChessboard } from "@gi-tcg/web-ui-core";
import {
  applyLayoutVars,
  createContext,
  dumpAllAnchors,
  dumpLayout,
  HUD_ANCHOR,
  mountLayoutDebug,
  place,
  stageRect,
} from "./board-layout";
import "@gi-tcg/web-ui-core/style.css";
import { Show, createSignal, onCleanup, onSettled, For } from "solid-js";
import { DetailLogViewer } from "@gi-tcg/detail-log-viewer";
import { DEFAULT_ASSETS_MANAGER, getNameSync } from "@gi-tcg/assets-manager";
import {
  buildDeck,
} from '@gi-tcg/ai';
import {project32} from './replay-projection.js';
import {duel} from './duel';
import type {AiSettings} from './ai-settings-store';
import { appendMatches, newId } from "./match-ledger";
import { sortCardsForShare } from "./deck-order";
import {remember,describeDeck} from './opponents';
import { writeCacheLog } from "./native";
import mergeErrorCause from "merge-error-cause";

export type LocalPlayMode = "pvp" | "ai" | "aiai";

export interface StandaloneParentProps {
  logs?: GameStateLogEntry[];
  importedDetailLog?: readonly DetailLogEntry[];
  /** 回放时带进来的「帧 → detailLog 下标」映射 */
  initialDetailRanges?: number[];
  /** 回放时带进来的「每帧 mutations」 */
  initialFrameMutations?: unknown[][];
  /** 回放时带进来的历史块 */
  initialHistoryBlocks?: readonly unknown[];
  /** 回放时带进来的「每帧历史块」 */
  initialFrameHistory?: unknown[][];
  deck0: string;
  deck1: string;
  version: Version;
  /** 双人 / 人机 / 机机 */
  playMode?: LocalPlayMode;
  settings:AiSettings;
  aiBuildsDeck?:boolean;
  /** 返回首页（对局结束/主动退出时调用） */
  onExit?: () => void;
  /** 带着快照进来时，直接从这个局面开始实况对局（不先进回放） */
  autoStartFromSnapshot?: boolean;
}

const CHILD_WHO = 0;
const PARENT_WHO = 1;

/** 机机对战每局的严格记录 */
interface GameRecord {
  index: number;
  deck0: string;
  deck1: string;
  winner: 0 | 1 | null;
  rounds: number;
  at: number;
  /** 逐阶段局面（serializeGameStateLog 格式） */
  stateLog: unknown;
  /** 引擎的结算细节日志 */
  detailLog: unknown;
}

export function StandaloneParent(props: StandaloneParentProps) {
  const playMode = () => props.playMode ?? "pvp";
  const [uiIo, Chessboard] = createClient(PARENT_WHO, {
    onGiveUp: () => {
      game?.giveUp(PARENT_WHO);
    },
    // 机机对战时人类只观战，不能操作
    disableAction: playMode() === "aiai",
  });

  const [popupWindow, setPopupWindow] = createSignal<Window | null>(null);
  const [aiDeckCode, setAiDeckCode] = createSignal<string | null>(null);
  const [layoutMode, setLayoutMode] = createSignal<
    "classic" | "stretch" | "anchor"
  >("classic");
  const [records, setRecords] = createSignal<GameRecord[]>([]);

  /** 原生壳（安卓 APK）里用来切横竖屏；网页版自动 no-op */
  const setOrientation = (mode: "landscape" | "portrait") => {
    (window as any).AndroidHost?.setOrientation?.(mode);
  };

  const exitToHome = () => {
    setOrientation("portrait");
    // 从摆盘器开的局：退出直接回摆盘器（草稿会恢复同一盘面），不回对局配置页
    if (props.autoStartFromSnapshot) {
      // 标记摆盘器恢复草稿后回退历史（不新增/覆盖条目，避免返回时绕路）
      sessionStorage.setItem("gi-tcg-editor-resume", "1");
      if (history.length > 1) {
        history.back();
      } else {
        location.replace("/state-editor.html");
      }
      return;
    }
    props.onExit?.();
  };

  let session:ReturnType<typeof duel>|undefined;
  let repeat:'new'|'same'|'swap'='new';
  let opening: GameState | undefined;
  let starting=false;
  const [paused,setPaused]=createSignal(false);
  const [speed,setSpeed]=createSignal(1);
  const [hands,setHands]=createSignal(false);
  const [turn,setTurn]=createSignal('');
  const [finished,setFinished]=createSignal(false);
  const resultButton = {
    padding: '0.5rem 1rem', 'border-radius': '999px',
    background: 'rgba(26,22,20,.76)', color: '#f5e6c8',
    border: '1px solid #e8dcc0', 'white-space': 'nowrap',
  } as const;
  const restartGame = async (mode:'new'|'same'|'swap'='new') => {
    if(starting){return;}
    repeat=mode;
    session?.close();
    uiIo.cancelRpc?.();
    recordCacheLog();
    cacheRecorded = false;
    game?.terminate();
    game = null;
    uiIo.resetHistory();
    setStateLog([]);
    setDetailRanges([]);
    setFrameHistory([]);
    setFrameMutations([]);
    setViewingLogIndex(-1);
    setFromImport(false);
    await startGame();
  };
  let lastDecks: [Deck, Deck] | null = null;
  const UI_BASE = () =>
    (globalThis as { __UI_ASSET_BASE__?: string }).__UI_ASSET_BASE__ ??
    "https://ui-assets.piovium.org/";
  const [travelerAvatar, setTravelerAvatar] = createSignal<"lumine" | "aether">(
    Math.random() < 0.5 ? "lumine" : "aether",
  );
  const avatarUrl = (who: 0 | 1) => {
    if (playMode() === "aiai") {
      return `${UI_BASE()}avatar-paimon.webp`;
    }
    return who === PARENT_WHO
      ? `${UI_BASE()}avatar-${travelerAvatar()}.webp`
      : `${UI_BASE()}avatar-paimon.webp`;
  };

  const showPopup = async () => {
    if (popupWindow() !== null) {
      return;
    }
    const newWindow = window.open(
      window.location.href,
      "_blank",
      "popup=yes, depended=yes, height=750, width=750",
    );
    // 安卓 WebView / 浏览器拦截弹窗时 window.open 返回 null，
    // 继续等 initialized 消息会永远挂住（带快照进房就是这么卡在回放界面的）
    if (!newWindow) {
      return;
    }
    setPopupWindow(newWindow);
    // 不知道为什么 onbeforeload 不起作用
    const autoGiveupWhenChildCloseInterval = window.setInterval(() => {
      if (newWindow?.closed && autoGiveupWhenChildCloseInterval !== null) {
        window.clearInterval(autoGiveupWhenChildCloseInterval);
        game?.giveUp(CHILD_WHO);
        setPopupWindow(null);
      }
    }, 1000);
    await new Promise<void>((resolve) => {
      const handler = (e: MessageEvent) => {
        const { data } = e;
        if (typeof data !== "object" || data === null) {
          return;
        }
        if (data.giTcg !== "1.0") {
          return;
        }
        if (!("method" in data)) {
          return;
        }
        if (data.method === "initialized") {
          window?.removeEventListener("message", handler);
          resolve();
        }
      };
      window?.addEventListener("message", handler);
    });
  };

  const childIo: CancellablePlayerIO = {
    notify: (...params) => {
      popupWindow()?.postMessage({
        giTcg: "1.0",
        method: "notify",
        params,
      });
    },
    rpc: async (...params): Promise<any> => {
      const id = Math.random().toString(36).slice(2);
      const result = new Promise((resolve) => {
        const handler = (e: MessageEvent) => {
          const { data } = e;
          if (typeof data !== "object" || data === null) {
            return;
          }
          if (data.giTcg !== "1.0") {
            return;
          }
          if (!("method" in data)) {
            return;
          }
          if (data.method === "rpc" && data.id === id) {
            window?.removeEventListener("message", handler);
            resolve(data.result);
          }
        };
        window?.addEventListener("message", handler);
      });
      popupWindow()?.postMessage({
        giTcg: "1.0",
        method: "rpc",
        params,
        id,
      });
      return result;
    },
    cancelRpc: () => {
      popupWindow()?.postMessage({
        giTcg: "1.0",
        method: "cancelRpc",
      });
    },
  };

  const [stateLog, setStateLog] = createSignal<GameStateLogEntry[]>([]);
  const [fromImport, setFromImport] = createSignal(false);
  // 每帧对应 detailLog 的结束下标，用来把技能/事件翻译成可读步骤
  const [detailRanges, setDetailRanges] = createSignal<number[]>(props.initialDetailRanges ?? []);
  // 每帧的 mutations，回放时喂给棋盘，历史面板才有内容
  const [frameMutations, setFrameMutations] = createSignal<unknown[][]>(
    props.initialFrameMutations ?? [],
  );
  // 每帧累积的历史块快照（回放随时间轴前进/后退）
  const [frameHistory, setFrameHistory] = createSignal<unknown[][]>(
    props.initialFrameHistory ?? [],
  );
  const [toolbarCollapsed, setToolbarCollapsed] = createSignal(false);
  const [autoPlay, setAutoPlay] = createSignal(false);
  const [autoSpeed, setAutoSpeed] = createSignal(1);
  // -1 代表不显示历史
  const [viewingLogIndex, setViewingLogIndex] = createSignal<number>(-1);
  const [viewingWho, setViewingWho] = createSignal<0 | 1>(1);
  const viewingState = (): GameStateLogEntry | undefined => {
    const index = viewingLogIndex();
    return stateLog()[index];
  };
  const pauseReplay=()=>{window.clearInterval(autoTimer);setAutoPlay(false);};
  const seek=(index:number)=>{pauseReplay();setViewingLogIndex(Math.max(0,Math.min(maxLogIndex(),Math.trunc(index)||0)));};
  const showLogIndex = (index: number) => {
    pauseReplay();
    setViewingLogIndex(index);
    document.body.classList.toggle("replaying", index >= 0);
  };
  const detailSource = () =>
    (game?.detailLog ?? props.importedDetailLog ?? []) as readonly {
      type: string;
      value: string;
    }[];
  const stepHighlights = (index: number): string[] => {
    const source = detailSource();
    const ranges = detailRanges();
    if (!source.length || !ranges.length) {
      return [];
    }
    const from = index > 0 ? ranges[index - 1] ?? 0 : 0;
    const to = ranges[index] ?? source.length;
    const picks = new Set<string>();
    for (let i = from; i < Math.min(to, source.length); i++) {
      const entry = source[i];
      if (!entry) continue;
      const value = String(entry.value);
      const nameOf = (id: number) =>
        DEFAULT_ASSETS_MANAGER.getNameSync(id) ?? `#${id}`;
      for (const m of value.matchAll(/Using skill \[skill:(\d+)/g)) {
        picks.add(`使用「${nameOf(Number(m[1]))}」`);
      }
      for (const m of value.matchAll(
        /play card \[(?:eventCard|support|equipment|status|character):(\d+)\]/g,
      )) {
        picks.add(`打出「${nameOf(Number(m[1]))}」`);
      }
      for (const m of value.matchAll(/Switch active .* to \[character:(\d+)\]/g)) {
        picks.add(`换成「${nameOf(Number(m[1]))}」`);
      }
      if (picks.size >= 4) break;
    }
    return [...picks].slice(0, 4);
  };

  const describeStep = (index: number) => {
    const prev = index > 0 ? stateLog()[index - 1]?.state : null;
    const cur = stateLog()[index]?.state;
    if (!cur) {
      return `第 ${index + 1} 步`;
    }
    if (!prev) {
      return `第 ${index + 1} 步 · 开局`;
    }
    const parts: string[] = [`第 ${index + 1} 步`];
    parts.push(...stepHighlights(index));
    if (cur.roundNumber !== prev.roundNumber) {
      parts.push(`进入第 ${cur.roundNumber} 回合`);
    }
    if (cur.phase !== prev.phase) {
      parts.push(`进入${phaseLabel(cur.phase)}`);
    }
    if (cur.currentTurn !== prev.currentTurn) {
      parts.push(cur.currentTurn === 0 ? "切换为先手行动" : "切换为后手行动");
    }
    const hands=(state:GameState)=>state.players.reduce((sum,p)=>sum+p.hands.length,0);
    const handDelta=hands(cur)-hands(prev);
    if(handDelta!==0){parts.push(`手牌${handDelta>0?'增加':'减少'} ${Math.abs(handDelta)} 张`);}
    const dice=(state:GameState)=>state.players.reduce((sum,p)=>sum+p.dice.length,0);
    const delta=dice(cur)-dice(prev);
    if(delta!==0){parts.push(`骰子 ${delta>0?'+':''}${delta}`);}
    const name=(c:{definition:{id:number}})=>DEFAULT_ASSETS_MANAGER.getNameSync(c.definition.id)??`#${c.definition.id}`;
    for(const who of [0,1] as const){
      const before=prev.players[who],after=cur.players[who];
      for(const c of after.characters){
        const from=before.characters.find(v=>v.id===c.id)?.variables.health??0,to=c.variables.health;
        if(to<from){parts.push(`${name(c)} -${from-to} 血`+(to<=0?'（被击倒）':`（剩 ${to}）`));}
      }
      if(who===viewingWho()){
        const ids=new Set(before.hands.map(c=>c.id));
        const gained=after.hands.filter(c=>!ids.has(c.id));
        if(gained.length){parts.push(`我方获得「${gained.map(name).join('」「')}」`);}
      }
    }
    if (parts.length === 1) {
      parts.push(`回合 ${cur.roundNumber} · ${phaseLabel(cur.phase)}`);
    }
    return parts.join(" · ");
  };

  const phaseLabel = (phase: string) =>
    ({
      initHands: "开局换牌",
      initActives: "选择出战角色",
      roll: "掷骰阶段",
      action: "行动阶段",
      end: "结束阶段",
      gameEnd: "对局结束",
    })[phase] ?? phase;
  const statusLine = (who: 0 | 1) => {
    const state = viewingState()?.state;
    if (!state) {
      return "";
    }
    const player = state.players[who];
    const characters = player.characters
      .filter(
        (character): character is NonNullable<typeof character> =>
          character !== null,
      )
      .map(
        (character) =>
          `${getNameSync("CHS", character.definition.id) ?? character.definition.id} ${character.variables.health}/${character.variables.maxHealth}`,
      )
      .join("、");
    return `${who === 0 ? "先手" : "后手"}：${characters} · 骰${player.dice.length} · 手${player.hands.length} · 牌堆${player.pile.length}`;
  };
  const enableLog = () => {
    setViewingWho(1);
    showLogIndex(stateLog().length - 1);
  };
  const maxLogIndex = () => {
    return Math.max(0,stateLog().length-1);
  };

  let autoTimer = 0;
  const startAutoTimer = () => {
    window.clearInterval(autoTimer);
    autoTimer = window.setInterval(() => {
      setViewingLogIndex((index) => {
        const next=Math.min(index+1,maxLogIndex());
        if(next===maxLogIndex()){pauseReplay();}
        return next;
      });
    }, 800 / autoSpeed());
  };
  const toggleAutoPlay = () => {
    if (autoPlay()) {
      window.clearInterval(autoTimer);
      setAutoPlay(false);
      return;
    }
    if (viewingLogIndex() >= maxLogIndex()) {
      setViewingLogIndex(0);
    }
    setAutoPlay(true);
    startAutoTimer();
  };
  const restartReplay = () => {
    window.clearInterval(autoTimer);
    setAutoPlay(false);
    setViewingLogIndex(0);
  };
  const changeSpeed = (value: number) => {
    setAutoSpeed(value);
    if (autoPlay()) {
      startAutoTimer();
    }
  };

  const exportLog = () => {
    const logs = serializeGameStateLog(stateLog());
    const blob = new Blob([JSON.stringify({ ...logs, gv: props.version })], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gameLog.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  let game: Game | null = null;
  let disposed = false;
  const pause = async (
    state: GameState,
    mutations: unknown,
    canResume: boolean,
  ) => {
    if (game !== null) {
      setStateLog((logs) => [...logs, { state, canResume }]);
      setDetailRanges((ranges) => [...ranges, game?.detailLog.length ?? 0]);
      // 深拷贝：历史块是同一个数组引用，不拷贝的话每一帧都会变成最终内容
      setFrameHistory((frames) => [
        ...frames,
        JSON.parse(
          JSON.stringify(uiIo.getHistoryBlocks?.() ?? []),
        ) as unknown[],
      ]);
      setFrameMutations((frames) => [
        ...frames,
        Array.isArray(mutations) ? (mutations as unknown[]) : [],
      ]);
      // Non-resumable frames also occur during normal skills and draws.
      if (state.phase === 'gameEnd') {
        recordCacheLog();
      }
    }
  };

  const onGameError = (e: unknown, from?: Game) => {
    if (!disposed && (!from || from === game)) {
      const merged = mergeErrorCause(e);
      console.error(merged);
      alert(
        `游戏出现了内部错误！请点击主窗口下方“导出日志”按钮生成日志文件，并反馈至 GitHub Issue，thanks~\n${merged.message}\n${merged.stack}`,
      );
    }
  };

  /** 现场自组出来的牌必须先过组牌器规则 + 引擎校验，不合法就重抽/回退 */
  const ensureLegalAiDeck = async (candidate: Deck, deckData: Awaited<ReturnType<typeof DEFAULT_ASSETS_MANAGER.getDeckData>>) => {
    const { validateDeck: validateByEngine } = await import("@gi-tcg/ai");
    const { validateDeckRules } = await import("./deck-rules");
    const check = (deck: Deck) => {
      const localErrors = validateDeckRules({ characters: deck.characters, cards: deck.cards });
      const engineErrors = validateByEngine(deck as never, deckData).errors;
      return [...localErrors, ...engineErrors];
    };
    if (check(candidate).length === 0) {
      return candidate;
    }
    return null;
  };

  const createGame = async (state?: GameState) => {
    // Initial shuffle is independent of randomSeed. Reuse the immutable
    // opening, not the finished game's state or another shuffled deck.
    if (!state && repeat !== 'new' && opening) {
      state = repeat === 'swap'
        ? { ...opening, currentTurn: opening.currentTurn === 0 ? 1 : 0 }
        : opening;
      opening = state;
      repeat = 'new';
    }
    if (!state) {
      let deck0: Deck;
      if (playMode() !== 'pvp' && props.aiBuildsDeck) {
        const deckData = await DEFAULT_ASSETS_MANAGER.getDeckData();
        const buildOnce = () =>
          buildDeck({
            deckData,
            seed: Math.floor(Math.random() * 1e9),
            deckStrength:'random',
            log: import.meta.env.DEV ? console.debug : undefined,
          });
        // 组牌器规则 + 引擎校验，不合法就重抽；实在不行回退到玩家给的牌组
        let legal: Deck | null = null;
        for (let attempt = 0; attempt < 5 && !legal; attempt++) {
          legal = await ensureLegalAiDeck(buildOnce(), deckData);
        }
        if(!legal){throw new Error('未能生成合法牌组，请重试');}
        deck0=legal;
        // 出码前统一成规范顺序（天赋→装备→支援→事件→料理），和游戏内导出一致
        deck0 = {
          characters: [...deck0.characters],
          cards: sortCardsForShare(deck0.cards, (id) => deckData.actionCards.get(id)),
        };
      } else {
        deck0 = DEFAULT_ASSETS_MANAGER.decode(props.deck0);
      }
      if(playMode()!=='pvp'){
        setAiDeckCode(DEFAULT_ASSETS_MANAGER.encode(deck0));
      }
      const deck1 = DEFAULT_ASSETS_MANAGER.decode(props.deck1);
      lastDecks = [deck0, deck1];
      setTravelerAvatar(Math.random() < 0.5 ? "lumine" : "aether");
      state = Game.createInitialState({
        decks: [deck0, deck1],
        randomSeed:Math.floor(Math.random()*1e9)+1,
        data: getData(props.version),
        versionBehavior: props.version,
      });
      const first=playMode()==='pvp'?0:props.settings.first==='random'?Number(Math.random()<0.5):Number(props.settings.first==='second');
      state={...state,currentTurn:first===0?0:1};
      opening=state;repeat='new';
    }
    await setAsyncContext(true);
    const game = new Game(state);
    if (disposed) {
      game.terminate();
      throw new Error("已退出对局");
    }
    Object.assign(window, { theGame: game });
    setPaused(false);setSpeed(1);setHands(false);setFinished(false);
    game.onPause=async(s,m,c)=>{
      if(disposed || (window as Window & {theGame?:Game}).theGame!==game){return;}
      setTurn(`第${s.roundNumber}回合 · ${s.currentTurn===0?'甲':'乙'}方`);
      if(s.phase==='gameEnd'){setFinished(true);}
      await pause(s,m,c);
    };
    game.players[PARENT_WHO].io = uiIo;
    if (playMode() === "pvp") {
      game.players[CHILD_WHO].io = childIo;
    } else {
      const current=duel(props.settings,props.version,state.config.randomSeed,uiIo.waitForBoard);
      session=current;
      game.players[CHILD_WHO].io=current.player(CHILD_WHO);
      if (playMode() === "aiai") {
        // 后手方也是 AI；顺便把通知转给棋盘，让人类能观战
        const secondAi=current.player(PARENT_WHO);
        game.players[PARENT_WHO].io = {
          notify: (notification) => {
            secondAi.notify(notification);
            uiIo.notify(notification);
          },
          rpc: (request) => secondAi.rpc(request),
        };
      }
    }
    return game;
  };

  const startGame = async () => {
    if(starting){return;}
    starting=true;
    try {
      if (playMode() === "pvp") {
        await showPopup();
      }
      const initialGame = await createGame();
      if(playMode()!=='pvp' && aiDeckCode()){remember(aiDeckCode()!);}
      const first = initialGame.state.currentTurn;
      const seed = initialGame.state.config.randomSeed;
      let failed = false;
      const observe = initialGame.onIoError;
      initialGame.onIoError = (error) => {
        failed = true;
        observe?.(error);
      };
      game = initialGame;
      setOrientation("landscape");
      initialGame
        .start()
        .then((winner) => {
          if (disposed || initialGame !== game) {
            return winner;
          }
          session?.close();
          if(initialGame.state.phase!=='gameEnd'){return winner;}
          recordCacheLog();
          setFinished(true);
          if (!failed && playMode() !== "pvp" && lastDecks && !fromImport()) {
            const bots = playMode() === "aiai";
            try {
              appendMatches([{
                id: newId(), rules: props.version.slice(1), at: Date.now(), seed, first, winner,
                decks: [lastDecks[0],lastDecks[1]],
                mode:bots?'ai-ai':'human-ai',
              }]);
            } catch {
              alert("本局 AI 战绩未保存，请检查数据或存储空间。");
            }
          }
          if (!failed && playMode() === "aiai") {
            setRecords((previous) => [
              ...previous,
              {
                index: previous.length + 1,
                deck0: aiDeckCode() ?? props.deck0,
                deck1: props.deck1,
                winner,
                rounds: initialGame.state.roundNumber,
                at: Date.now(),
                stateLog: serializeGameStateLog(stateLog()),
                detailLog: initialGame.detailLog,
              },
            ]);
          }
          return winner;
        })
        .catch((e) => {if(initialGame===game){session?.close();}onGameError(e, initialGame);});
    } catch (e) {
      onGameError(e);
    } finally {starting=false;}
  };

  const resumeGame = async () => {
    pauseReplay();
    if (playMode() === "pvp") {
      await showPopup();
    }
    const logs = stateLog().slice(0, viewingLogIndex() + 1);
    childIo.cancelRpc?.();
    session?.close();
    uiIo.cancelRpc?.();
    game?.terminate();
    game=null;
    const latestState = logs[logs.length - 1];
    if (!latestState?.state) {
      return;
    }
    // 带快照进来时 lastDecks 还是空的，AI 会拿到空牌组；按场上信息补一份
    if (!lastDecks) {
      const build = (player: (typeof latestState.state.players)[number]): Deck => ({
        characters: player.characters.map((character) => character.definition.id),
        cards: [...player.hands, ...player.pile].map((card) => card.definition.id),
      });
      const rebuilt: [Deck, Deck] = [
        build(latestState.state.players[CHILD_WHO]),
        build(latestState.state.players[PARENT_WHO]),
      ];
      lastDecks = rebuilt;
    }
    const newGame = await createGame(latestState.state);
    game = newGame;
    uiIo.resetHistory(frameHistory()[logs.length-1]??[]);
    setStateLog(logs);
    setDetailRanges(detailRanges().slice(0,logs.length));
    setFrameMutations(frameMutations().slice(0,logs.length));
    setFrameHistory(frameHistory().slice(0,logs.length));
    showLogIndex(-1);
    setFromImport(false);
    newGame.start().then(() => {
      if (newGame === game && newGame.state.phase === 'gameEnd') {
        recordCacheLog();
      }
    }).catch((e) => onGameError(e, newGame)).finally(()=>{if(newGame===game){session?.close();}});
  };

  const exportRecords = () => {
    const lines = records().map((record) => JSON.stringify(record)).join("\n");
    const blob = new Blob([lines], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-games-${Date.now()}.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const childGiveUpHandler = (e: MessageEvent) => {
    const { data } = e;
    if (typeof data !== "object" || data === null) {
      return;
    }
    if (data.giTcg !== "1.0") {
      return;
    }
    if (!("method" in data)) {
      return;
    }
    if (data.method === "giveUp") {
      game?.giveUp(CHILD_WHO);
    }
  };
  let detailDialog!: HTMLDialogElement;
  const [detailLog, setDetailLog] = createSignal<readonly DetailLogEntry[]>([]);
  const showDetail = () => {
    pauseReplay();
    setDetailLog(
      fromImport() ? (props.importedDetailLog ?? []) : (game?.detailLog ?? []),
    );
    detailDialog.showModal();
    detailDialog.scrollIntoView({ block: "end" });
  };
  const closeDetail = () => {
    detailDialog.close();
    setDetailLog([]);
  };

  // 打过的对局写进实验室同一套缓存日志，方便之后回放；
  // 摆盘器快照局复用导入通道但也是真实对局，同样要写缓存。
  // 写在 pagehide：历史后退走 bfcache 不会卸载组件，onCleanup 不触发。
  let cacheRecorded = false;
  const recordCacheLog = () => {
    if (cacheRecorded) {
      return;
    }
    if ((!fromImport() || props.autoStartFromSnapshot) && stateLog().length > 1) {
      try {
        // 引擎在结束后不再回调 pause，这里手动补最后一帧（含胜负），否则回放少了结局
        const logged = stateLog();
        const finalState = game?.state;
        const logs =
          finalState && logged[logged.length - 1]?.state !== finalState
            ? [...logged, { state: finalState, canResume: false }]
            : logged;
        cacheRecorded = writeCacheLog(
          `sim-${playMode()}-${Date.now()}.json`,
          JSON.stringify({
            kind: "gi-tcg-game-log-bundle",
            version: props.version.slice(1),
            deckCode: "",
            mode: playMode(),
            ai: playMode() === 'pvp' ? undefined : {
              policy: 'official-ai/r66', level: props.settings.level,
              source: props.settings.source,
            },
            games: [
              {
                index: 1,
                winner: logs[logs.length - 1].state.winner,
                finished: logs[logs.length - 1].state.phase === "gameEnd",
                rounds: logs[logs.length - 1].state.roundNumber,
                stateLog: JSON.stringify({
                  ...serializeGameStateLog(logs),
                  gv: props.version,
                }),
                detailLog: game?.detailLog ?? [],
                detailRanges: detailRanges(),
                frameMutations: logs.map((_,i)=>frameMutations()[i]??[]),
                historyBlocks: JSON.parse(
                  JSON.stringify(uiIo.getHistoryBlocks?.() ?? []),
                ) as unknown[],
                frameHistory: logs.map((_,i)=>frameHistory()[i]??uiIo.getHistoryBlocks?.()??[]),
              },
            ],
          }),
        );
      } catch (error) {
        console.error(error);
      }
    }
  };

  // 页面每次离开时都尝试写缓存（bfcache / 卸载 / 关闭都能触发）
  const hideReplay=()=>{if(document.hidden){pauseReplay();}};
  document.addEventListener('visibilitychange',hideReplay);
  window.addEventListener("pagehide", recordCacheLog);
  onCleanup(() => {
    document.removeEventListener('visibilitychange',hideReplay);
    disposed = true;
    recordCacheLog();
    game?.terminate();
    const host = window as Window & { theGame?: Game };
    if (host.theGame === game) {
      delete host.theGame;
    }
    session?.close();
    window.clearInterval(autoTimer);
    document.body.classList.remove("replaying");
    window.removeEventListener("pagehide", recordCacheLog);
  });

  onSettled(() => {
    document.body.classList.add("game-active");
    // 布局方案：20:9 屏幕专用回滚——始终用 0.11.121 布局（classic），
    // 设置里的三个选项在 20:9 下不生效；其他比例默认锚点偏移，stretch/anchor
    // 各自生效，显式 classic 或未知值回落 classic。
    const resolveLayoutMode = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (Math.abs(vw / vh - 20 / 9) < 0.001) {
        return "classic";
      }
      const stored = localStorage.getItem("gitcg.gameLayout");
      return stored === "stretch" || stored === "anchor"
        ? stored
        : stored === null
          ? "anchor"
          : "classic";
    };
    const applyLayoutMode = () => {
      const mode = resolveLayoutMode();
      document.body.dataset.gameLayout = mode;
      document.body.dataset.mobileClassic = mode==='anchor' ? 'no':'yes';
      document.documentElement.toggleAttribute('data-fixed43',mode!=='anchor');
      setLayoutMode(mode);
      (window as { __WIDE_BOARD__?: boolean }).__WIDE_BOARD__ = true;
      (window as { __GI_CLASSIC_20X9__?: boolean }).__GI_CLASSIC_20X9__ =mode!=='anchor';
      return mode;
    };
    applyLayoutMode();

    // 相对定位系统：用 2400×1080 设计基准换算出舞台缩放与十字中心偏移
    const syncLayout = () => {
      const mode=applyLayoutMode();
      const ctx = createContext(window.innerWidth, window.innerHeight);
      const clear=mode==='classic' && Math.abs(ctx.vw/ctx.vh-20/9)>=0.001;
      if((document.body.dataset.clear38==='yes')!==clear){
        if(clear){document.body.dataset.clear38='yes';}else{delete document.body.dataset.clear38;}
        (window as {AndroidHost?:{clearTableMargins?:(value:boolean)=>void}}).AndroidHost?.clearTableMargins?.(clear);
      }
      if(mode!=='anchor'){
        const fit=Math.min(ctx.vw/1280,ctx.vh/576);
        const fill=mode==='stretch'||Math.abs(ctx.vw-ctx.vh*20/9)<=1.62;
        const sx=fill?ctx.vw/1280:fit,sy=fill?ctx.vh/576:fit;
        const style=document.documentElement.style;
        style.setProperty('--sx37',String(sx));style.setProperty('--sy37',String(sy));
        style.setProperty('--x37',`${(ctx.vw-1280*sx)/2}px`);style.setProperty('--y37',`${(ctx.vh-576*sy)/2}px`);
      }
      applyLayoutVars(ctx);
      // HUD 锚定在 20:9 舞台的右上角：距舞台边 12px/8px，按舞台缩放同比放大
      const stage = stageRect(ctx);
      const root = document.documentElement;
      root.style.setProperty("--gi-hud-top", `${stage.y + 8 * ctx.scale}px`);
      root.style.setProperty(
        "--gi-hud-right",
        `${ctx.vw - (stage.x + stage.w) + 12 * ctx.scale}px`,
      );
      // HUD 也走锚点计算：右上角距舞台边 12/8 设计像素
      const hud = HUD_ANCHOR;
      const hudRect = place(
        { ...hud, dx: hud.dx, dy: hud.dy },
        ctx,
      );
      root.style.setProperty("--gi-anchor-hud-x", `${hudRect.x}px`);
      root.style.setProperty("--gi-anchor-hud-y", `${hudRect.y}px`);
      // 铺满模式不使用虚拟尺寸：虚拟宽高与真实容器单位不一致会把内容挤偏，
      // 改为保持真实尺寸、只让棋盘填满窗口（等比由根字号控制）。
      delete (window as { __GI_VIRTUAL_SIZE?: unknown }).__GI_VIRTUAL_SIZE;
      // 锚点模式不再改根字号：等比缩放与十字中心偏移由
      // TransformWrapper + layout.ts 的 spread 机制负责。
      root.style.removeProperty("font-size");
      root.style.setProperty("--gi-stretch-x", "1");
      root.style.setProperty(
        "--gi-stretch-y",
        String(ctx.vh / Math.max(1, (ctx.vw * 9) / 20)),
      );
      // 棋盘可能比 onSettled 更晚挂载：重试几次，确保样式一定写上
      if (new URLSearchParams(location.search).get("debugLayout") === "1") {
        mountLayoutDebug(ctx);
      }
      if (new URLSearchParams(location.search).get("dumpLayout") === "1") {
        setTimeout(() => {
          dumpLayout(ctx);
          const all = dumpAllAnchors(ctx);
          console.info("[gi-layout-all]", JSON.stringify(all));
        }, 1500);
      }
    };
    syncLayout();
    window.addEventListener("resize", syncLayout);
    window.addEventListener("orientationchange", syncLayout);

    const closePopup = () => popupWindow()?.close();
    window.addEventListener("beforeunload", closePopup);
    window.addEventListener("message", childGiveUpHandler);
    if (Array.isArray(props.logs)) {
      setStateLog(props.logs);
      showLogIndex(0);
      setFromImport(true);
      if (props.autoStartFromSnapshot) {
        // 摆盘器快照：直接开局（布局与配置页开局一致），不进回放
        queueMicrotask(() => void resumeGame());
      }
    } else {
      startGame();
    }
    return () => {
      window.removeEventListener("resize", syncLayout);
      window.removeEventListener("orientationchange", syncLayout);
      document.body.classList.remove("game-active");
      delete document.body.dataset.mobileClassic;
      delete document.body.dataset.clear38;
      document.documentElement.removeAttribute('data-fixed43');
      (window as {AndroidHost?:{clearTableMargins?:(value:boolean)=>void}}).AndroidHost?.clearTableMargins?.(false);
      window.removeEventListener("beforeunload", closePopup);
      window.removeEventListener("message", childGiveUpHandler);
    };
  });

  return (
    <>
      <div class="standalone-board-shell">
      <Show
        when={viewingState()}
        fallback={
          <>
            <div class="title-row">
              <span class="title">
                {playMode() === "pvp"
                  ? "后手方棋盘"
                  : playMode() === "ai"
                    ? "你的棋盘（对手：AI）"
                    : "观战：AI vs AI"}
              </span>
              <button disabled={stateLog().length <= 1} onClick={enableLog}>
                查看历史
              </button>
              <Show when={records().length > 0}>
                <span class="record-count">已记录 {records().length} 局</span>
                <button onClick={exportRecords}>导出记录</button>
              </Show>
            </div>
            <Show when={playMode()==='aiai' && !finished()}>
              <details class="duel-controls"><summary>{turn() || '观战控制'}</summary>
                <button onClick={()=>{session?.pause(!paused());setPaused(!paused());}}>{paused()?'继续':'暂停'}</button>
                <button onClick={()=>{session?.step();setPaused(true);}}>单步</button>
                <button onClick={()=>{const value=speed()===1?2:speed()===2?4:1;session?.speed(value);setSpeed(value);}}>{speed()}×</button>
                <button onClick={()=>setHands(!hands())}>{hands()?'收起手牌':'双方手牌'}</button>
                <Show when={hands()}><For each={stateLog()[stateLog().length-1]?.state.players??[]}>{(p)=><p>{p.who===0?'甲':'乙'}：{p.hands.map(c=>getNameSync('CHS',c.definition.id)??c.definition.id).join('、')||'无'}</p>}</For></Show>
              </details>
            </Show>
            <div class="gi-stage">
            <Chessboard
              spectatorMode={playMode() === "aiai"}
              spread={layoutMode() === "anchor" && playMode() !== "pvp"}
              myPlayerInfo={{
                name: playMode() === "aiai" ? "AI" : "旅行者",
                avatarUrl: avatarUrl(1),
              }}
              oppPlayerInfo={{ name: "AI", avatarUrl: avatarUrl(0) }}
              gameEndExtra={
                <div
                  style={{
                    display: "flex",
                    "flex-wrap": "wrap",
                    "justify-content": "center",
                    "max-width": "94vw",
                    gap: "0.5rem",
                    "margin-top": "0.5rem",
                  }}
                >
                  <button
                    style={{
                      padding: "0.5rem 1.5rem",
                      "border-radius": "999px",
                      background: "#f5e6c8",
                      color: "#4a3a1a",
                      "font-weight": "bold",
                    }}
                    onClick={() => void restartGame()}
                  >
                    再来一局
                  </button>
                  <Show when={aiDeckCode()}>
                    <button style={resultButton} onClick={()=>alert(describeDeck(aiDeckCode()!,true)+'\n'+aiDeckCode())}>查看甲方牌组</button>
                  </Show>
                  <Show when={finished() && lastDecks && playMode()!=='pvp'}>
                    <button style={resultButton} onClick={()=>void restartGame('same')}>同局重来</button>
                    <button style={resultButton} onClick={()=>void restartGame('swap')}>交换先手</button>
                  </Show>
                  <button
                    style={resultButton}
                    onClick={exitToHome}
                  >
                    返回配置
                  </button>
                </div>
              }
            />
            </div>
          </>
        }
      >
        {(state) => (
          <>
            <div class="title-row replay-toolbar" data-collapsed={toolbarCollapsed() ? "true" : undefined}>
              <button
                class="toolbar-toggle"
                title={toolbarCollapsed() ? "展开工具条" : "收起工具条"}
                onClick={() => setToolbarCollapsed((value) => !value)}
              >
                {toolbarCollapsed() ? "展开" : "收起"}
              </button>
              <span class="title">
                {viewingWho() ? "后手" : "先手"}回放
              </span>
              <Show when={!fromImport()}>
                <Show
                  when={viewingLogIndex() <= maxLogIndex() && state().canResume}
                >
                  <button onClick={resumeGame}>从此处继续</button>
                </Show>
              </Show>
              <button
                title="切换玩家"
                onClick={() => {pauseReplay();setViewingWho((i) => (1 - i) as 0 | 1);}}
              >
                ⇄
              </button>
              <Show
                when={stateLog().length > 1}
                fallback={<span class="replay-warning">该日志只有结果（旧版导出），请在实验室「对局详情」重新生成</span>}
              >
                <button title="从头播放" onClick={restartReplay}>
                  ⏮
                </button>
                <button
                  title="后退一步"
                  disabled={viewingLogIndex() <= 0}
                  onClick={() => seek(viewingLogIndex()-1)}
                >
                  ‹
                </button>
                <input
                  class="replay-slider"
                  type="range"
                  min="0"
                  max={maxLogIndex()}
                  value={viewingLogIndex()}
                  onInput={(e) => {
                    window.clearInterval(autoTimer);
                    setAutoPlay(false);
                    seek(Number(e.currentTarget.value));
                  }}
                />
                <span>
                  {viewingLogIndex() + 1} / {stateLog().length} · 回合 {state().state.roundNumber}
                </span>
                <button
                  title="前进一步"
                  disabled={viewingLogIndex() >= maxLogIndex()}
                  onClick={() => seek(viewingLogIndex()+1)}
                >
                  ›
                </button>
                <button
                  title={autoPlay() ? "暂停" : "自动播放"}
                  onClick={toggleAutoPlay}
                >
                  {autoPlay() ? "⏸" : "▶"}
                </button>
                <select
                  value={autoSpeed()}
                  onChange={(e) => changeSpeed(Number(e.currentTarget.value))}
                >
                  <option value="1">1x</option>
                  <option value="2">2x</option>
                  <option value="4">4x</option>
                </select>
                <Show when={!fromImport()}>
                  <button title="返回游戏" onClick={() => showLogIndex(-1)}>
                    ↩
                  </button>
                </Show>
              </Show>
              <button title="对局日志" onClick={showDetail}>
                📜
              </button>
              <button title="退出回放，返回配置" onClick={exitToHome}>
                ✕
              </button>
            </div>
            <div class="gi-stage">
            <StandaloneChessboard
              who={viewingWho()}
              myPlayerInfo={{name:viewingWho()?'后手':'先手',avatarUrl:avatarUrl(viewingWho())}}
              oppPlayerInfo={{name:viewingWho()?'先手':'后手',avatarUrl:avatarUrl(viewingWho()?0:1)}}
              state={exposeState(viewingWho(), state().state)}
              mutations={
                (frameMutations()[viewingLogIndex()] ?? []) as never
              }
              historyBlocks={project32(stateLog(),frameMutations(),frameHistory(),fromImport()?props.initialHistoryBlocks:uiIo.getHistoryBlocks?.(),viewingLogIndex(),viewingWho()) as never}
            />
            </div>
          </>
        )}
      </Show>
      <button disabled={stateLog().length === 0} onClick={exportLog}>
        导出日志
      </button>
      <button onClick={showDetail}>显示细节</button>
      <dialog ref={detailDialog!} class="replay-detail-dialog">
        <div class="replay-dialog-head">
          <div class="replay-state-panel">
            <div>
              回合 {viewingState()?.state.roundNumber} · 阶段{" "}
              {phaseLabel(viewingState()?.state.phase ?? "")} · 当前{" "}
              {viewingState()?.state.currentTurn === 0 ? "先手" : "后手"}
            </div>
            <div>{statusLine(0)}</div>
            <div>{statusLine(1)}</div>
            <div class="replay-state-tip">点日志文字跳到那一步</div>
          </div>
          <button class="replay-dialog-x" onClick={closeDetail} title="关闭">
            ✕
          </button>
        </div>
        <div class="replay-log-scroll">
          <Show
            when={detailLog().length > 0}
            fallback={
              <div class="replay-state-log">
                <For each={stateLog()}>
                  {(entry, i) => (
                    <button
                      class="replay-state-log-line"
                      onClick={() => {
                        seek(i());
                        closeDetail();
                      }}
                    >
                      {describeStep(i())}
                    </button>
                  )}
                </For>
              </div>
            }
          >
            <DetailLogViewer
              logs={detailLog()}
              onSeek={(index: number) => {
                const at=detailRanges().findIndex(end=>end>index);seek(at>=0?at:detailRanges().length?maxLogIndex():index);
                closeDetail();
              }}
            />
          </Show>
        </div>
        <button class="replay-dialog-bottom" onClick={closeDetail}>
          关闭
        </button>
      </dialog>
      </div>
    </>
  );
}
