import {
  DiceType, EntryStatus, StateSymbol, createCardEntity, serializeGameStateLog,
  type GameState, type PlayerState, type EntityState, type AttachmentState,
} from "@gi-tcg/core";
import { PbEntityArea, PbEntityState, type Action, type PbGameState, type PreviewData } from "@gi-tcg/typings";

// The UI protocol masks names but still includes ids and variable metadata.
// Preserve counts only; never modify a notification shared with the board.
export function decisionView(state: PbGameState, who: 0 | 1): PbGameState {
  const slots = (length: number) => Array.from({length}, () => PbEntityState.create());
  return {...state, player: state.player.map((p,i) => ({
    ...p, pileCard: slots(p.pileCard.length),
    handCard: i === who ? p.handCard : slots(p.handCard.length),
  }))};
}

// A preview can contain the real next draw and effects triggered by that draw.
// Discard the whole dependent preview rather than just hiding the card name.
export function decisionActions(actions: readonly Action[]): Action[] {
  return actions.map(action => {
    const privateOutcome = action.preview.some(({mutation:m}) => {
      switch (m?.$case) {
        case "moveEntity":
          return m.value.fromWhere === PbEntityArea.PILE || m.value.toWhere === PbEntityArea.PILE ||
            m.value.toWhere === PbEntityArea.HAND;
        case "createEntity":
          return m.value.where === PbEntityArea.PILE || m.value.where === PbEntityArea.HAND;
        case "removeEntity":
          return m.value.where === PbEntityArea.PILE;
        default: return false;
      }
    });
    if (privateOutcome) {
      return {...action,preview:[]};
    }
    // The engine allocates negative ids, even for simulated summons. Exposing
    // the next id reveals the allocator after hidden events. Keep references
    // within this preview consistent without changing real targets or payment.
    const local = new Map<number,number>();
    for (const {mutation:m} of action.preview) {
      if (m?.$case === "createEntity" && m.value.entity) {
        local.set(m.value.entity.id,local.size+1);
        for (const a of m.value.entity.attachment) {
          local.set(a.id,local.size+1);
        }
      }
    }
    if (!local.size) { return action; }
    const id = (value:number) => local.get(value) ?? value;
    const project = <T extends {entity: PbEntityState | undefined}>(value:T) => {
      const e = value.entity;
      return e ? {...value,entity:{...e,id:id(e.id),
        attachment:e.attachment.map(a => ({...a,id:id(a.id)}))}} : value;
    };
    const preview = action.preview.map((entry): PreviewData => {
      const m = entry.mutation;
      switch (m?.$case) {
        case "createEntity":
          return {mutation:{$case:m.$case,value:project(m.value)}};
        case "moveEntity":
          return {mutation:{$case:m.$case,value:project(m.value)}};
        case "removeEntity":
          return {mutation:{$case:m.$case,value:project(m.value)}};
        case "damage":
          return {mutation:{$case:m.$case,value:{...m.value,sourceId:id(m.value.sourceId)}}};
        case "modifyEntityVar":
          return {mutation:{$case:m.$case,value:{...m.value,entityId:id(m.value.entityId)}}};
        case "transformDefinition":
          return {mutation:{$case:m.$case,value:{...m.value,entityId:id(m.value.entityId)}}};
        default: return entry;
      }
    });
    return {...action,preview};
  });
}

// Rebuild the decision snapshot before serialization. Hidden zones supply only
// counts. In particular, even opaque engine card ids can encode draw order.
export function decisionState(state: GameState, who: 0 | 1): GameState {
  let nextId = -500000;
  const visibleId = (id: number) => {
    nextId = Math.min(nextId, id - 1);
    return id;
  };
  const variables = ({ definition, variables }: EntityState | AttachmentState) => {
    const visible = definition.visibleVarName;
    return Object.fromEntries(Object.entries(definition.varConfigs).map(([name, config]) =>
      [name, name === visible ? variables[name] : config.initialValue],
    ));
  };
  const entity = (e: EntityState): EntityState => ({
    [StateSymbol]: "entity", id: visibleId(e.id), definition: e.definition,
    variables: variables(e), entryStatus: EntryStatus.Settled,
    attachments: e.attachments.map(a => ({
      [StateSymbol]: "attachment", id: visibleId(a.id), definition: a.definition, variables: variables(a),
    })),
  });
  const side = (seat: 0 | 1): PlayerState => {
    const p = state.players[seat];
    const mine = seat === who;
    const dice = mine || state.config.publicDice ? [...p.dice] : Array<DiceType>(p.dice.length).fill(DiceType.Void);
    return {
      [StateSymbol]: "player", who: seat, activeCharacterId: p.activeCharacterId,
      characters: p.characters.map(c => {
        const {health, maxHealth, energy, maxEnergy, aura, alive} = c.variables;
        const special = c.definition.specialEnergy?.variableName;
        return {
          [StateSymbol]: "character", id: visibleId(c.id), definition: c.definition,
          entryStatus: EntryStatus.Settled, entities: c.entities.map(entity),
          variables: {
            ...Object.fromEntries(Object.entries(c.definition.varConfigs).map(([k,v]) => [k,v.initialValue])),
            health, maxHealth, energy, maxEnergy, aura, alive,
            ...(special ? {[special]:c.variables[special]} : {}),
          },
        };
      }),
      initialPile: mine ? [...p.initialPile].sort((a,b) => a.id-b.id) : [],
      pile: [], hands: mine ? p.hands.map(entity) : [], dice,
      combatStatuses: p.combatStatuses.map(entity), supports: p.supports.map(entity), summons: p.summons.map(entity),
      declaredEnd: p.declaredEnd, legendUsed: p.legendUsed, canCharged: dice.length % 2 === 0,
      // These follow from public actions, unlike arbitrary extension state.
      hasDefeated: p.hasDefeated, plungingStatus: p.plungingStatus, skipNextTurn: p.skipNextTurn,
      roundSkillLog: new Map(p.roundSkillLog), defeatedSwitching: false,
      phaseDamageLog: [], phaseReactionLog: [], removedEntities: [],
    };
  };
  const players = [side(0),side(1)] as const;
  const snapshot: GameState = {
    [StateSymbol]: "game", data: state.data, config: {...state.config, randomSeed: 1},
    versionBehavior: state.versionBehavior, iterators: {id: nextId, random: 1},
    phase: state.phase, prevPhase: state.prevPhase, currentTurn: state.currentTurn,
    roundNumber: state.roundNumber, winner: state.winner, players,
    extensions: Array.from(state.data.extensions.values(), definition => ({
      [StateSymbol]: "extension", definition, state: definition.initialState,
    })),
  };
  // Use fresh placeholders, not actual pile entities or a shuffled true hand.
  const template = players[who].initialPile[0] ?? players[who].hands[0]?.definition;
  const slots = (length: number) => Array.from({length}, () => {
    if (!template) { throw new Error("Missing own deck for simulation"); }
    return createCardEntity(snapshot, template.id);
  });
  const withCounts = (seat: 0 | 1): PlayerState => ({
    ...players[seat], pile: slots(state.players[seat].pile.length),
    hands: seat === who ? players[seat].hands : slots(state.players[seat].hands.length),
  });
  return {...snapshot, players: [withCounts(0),withCounts(1)]};
}

export function decisionLog(state: GameState, who: 0 | 1, open = false) {
  return JSON.stringify(serializeGameStateLog([{
    state: open === true ? state : decisionState(state,who), canResume:true,
  }]));
}
