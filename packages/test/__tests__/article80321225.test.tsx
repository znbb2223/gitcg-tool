import {
  $,
  setup,
  ref,
  State,
  Card,
  Support,
  DeclaredEnd,
  Character,
  Status,
  Equipment,
  Summon,
  CombatStatus,
  Attachment,
} from "#test";
import { Aura } from "@gi-tcg/typings";
import { expect, test } from "vitest";
import {
  Linnea,
  MasterAdventurer,
  CaptureProtocol,
  CountermeasureLumisBattleCry,
  LumiUnleashesAnImpressiveStrike,
  LumiUnleashesASuperduperImpressiveStrike,
  FriendlyCompanion,
  FierceCompanion,
  SilverCapybara,
  LumiStandardPowerForm,
  MemoSurvivalGuideInExtremeConditions,
} from "@gi-tcg/data/internal/characters/geo/linnea.gts";
import {
  Freminet,
  PersTimer,
  PressurizedFloe,
} from "@gi-tcg/data/internal/characters/cryo/freminet.gts";
import {
  Eula,
  IcetideVortex,
} from "@gi-tcg/data/internal/characters/cryo/eula.gts";
import { Guoba } from "@gi-tcg/data/internal/characters/pyro/xiangling.gts";
import {
  Columbina,
  GravityInterference,
  MoondewCascade,
} from "@gi-tcg/data/internal/characters/hydro/columbina.gts";
import {
  Frozen,
  CostReduction,
  LunarSymphony,
} from "@gi-tcg/data/internal/commons.gts";
import {
  Diluc,
  SearingOnslaught,
} from "@gi-tcg/data/internal/characters/pyro/diluc.gts";
import {
  Fischl,
  Nightrider,
} from "@gi-tcg/data/internal/characters/electro/fischl.gts";
import { PledgeOfUnity } from "@gi-tcg/data/internal/cards/event/legend.gts";
import { FrostflakeSekiNoTo } from "@gi-tcg/data/internal/characters/cryo/kamisato_ayaka.gts";
import getData from "@gi-tcg/data";
import {
  TheEyeOfIbnibelum,
  TheMausoleumOfKingDeshret,
  TidesealStone,
} from "@gi-tcg/data/internal/cards/support/place.gts";
import {
  ToTheMoon,
  InTheNameOfTheExtreme,
  ChangingShifts,
  Strategize,
  ForbiddenKnowledge,
} from "@gi-tcg/data/internal/cards/event/other.gts";
import { Paimon, Zeitlind } from "@gi-tcg/data/internal/cards/support/ally.gts";
import {
  FrozenBlessingColdWater,
  FrozenBlessingIceShatter,
} from "@gi-tcg/data/internal/cards/support/blessing.gts";

test("Eula: 3 then 5", async () => {
  const c = setup(
    <State>
      <Character my active def={Eula} />
      <Character opp active health={10} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.skill(IcetideVortex);
  c.expect($.opp.active).toHaveVariable({ health: 7 });
  await c.me.skill(IcetideVortex);
  c.expect($.opp.active).toHaveVariable({ health: 2 });
});
for (const level of [2, 3])
  test("Freminet " + level, async () => {
    const c = setup(
      <State>
        <Character my active def={Freminet}>
          <Status def={PersTimer} v={{ level }} />
        </Character>
        <Character opp active health={10} />
      </State>,
    );
    await c.me.skill(PressurizedFloe);
    c.expect($.opp.active).toHaveVariable({ health: level === 3 ? 5 : 8 });
  });
test("Linnea EE token and end phase", async () => {
  const c = setup(
    <State>
      <Character my active def={Linnea} />
      <Character opp active health={10} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.skill(CountermeasureLumisBattleCry);
  c.expect($.my.hand).toBeDefinition(LumiUnleashesAnImpressiveStrike);
  await c.me.skill(CountermeasureLumisBattleCry);
  c.expect($.my.hand).toBeDefinition(LumiUnleashesASuperduperImpressiveStrike);
  expect(c.state.players[0].dice).toHaveLength(4);
  await c.me.card(LumiUnleashesASuperduperImpressiveStrike);
  c.expect($.opp.active).toHaveVariable({ health: 7 });
  c.expect($.my.summon).toBeDefinition(LumiStandardPowerForm);
  await c.me.end();
  c.expect($.opp.active).toHaveVariable({ health: 5 });
});
test("Linnea Q", async () => {
  const c = setup(
    <State>
      <Character my active def={Linnea} energy={2} health={7} />
      <Character my health={6} />
      <Character my health={5} />
      <Character opp active health={10} />
    </State>,
  );
  await c.me.skill(MemoSurvivalGuideInExtremeConditions);
  c.expect($.opp.active).toHaveVariable({ health: 7 });
  expect(
    c.state.players[0].characters.map((ch) => ch.variables.health),
  ).toEqual([8, 7, 6]);
  c.expect($.my.hand).toBeDefinition(LumiUnleashesAnImpressiveStrike);
});
test("Linnea double talent 6 dice 4 attacks", async () => {
  const who = ref();
  const c = setup(
    <State>
      <Character my active ref={who} def={Linnea} />
      <Card my def={MasterAdventurer} />
      <Card my def={MasterAdventurer} />
      <Character opp active health={10} />
      <DeclaredEnd opp />
    </State>,
  );
  for (let i = 0; i < 2; i++) {
    await c.me.card(MasterAdventurer, who);
    await c.me.skill(CaptureProtocol);
  }
  expect(c.state.players[0].dice).toHaveLength(2);
  c.expect($.opp.active).toHaveVariable({ health: 2 });
  expect(c.state.players[0].hands.map((v) => v.definition.id)).toEqual(
    Array(4).fill(SilverCapybara),
  );
});
for (const usage of [1, 2])
  test("capture at " + usage, async () => {
    const c = setup(
      <State>
        <Character my active def={Linnea}>
          <Equipment def={MasterAdventurer} />
        </Character>
        <Summon opp def={Guoba} v={{ usage }} />
      </State>,
    );
    await c.me.skill(CaptureProtocol);
    c.expect($.my.hand).toBeDefinition(
      usage === 1 ? FierceCompanion : FriendlyCompanion,
    );
  });
test("friendly companion", async () => {
  const target = ref();
  const c = setup(
    <State>
      <Card my def={FriendlyCompanion} />
      <Summon ref={target} my def={Guoba} v={{ usage: 1 }} />
      <Character opp active health={10} />
    </State>,
  );
  await c.me.card(FriendlyCompanion, target);
  c.expect(target).toHaveVariable({ usage: 1 });
  c.expect($.opp.active).toHaveVariable({ health: 8 });
});
test("fierce companion", async () => {
  const c = setup(
    <State>
      <Card my def={FierceCompanion} />
      <Summon my def={Guoba} />
      <Character opp active health={10} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.card(FierceCompanion);
  await c.me.end();
  c.expect($.opp.active).toHaveVariable({ health: 4 });
  c.expect($.my.summon).toBeCount(0);
});
test("ice shatter end 3", async () => {
  const c = setup(
    <State>
      <Support my def={FrozenBlessingIceShatter} />
      <Character opp active health={10}>
        <Status def={Frozen} />
      </Character>
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.end();
  c.expect($.opp.active).toHaveVariable({ health: 7 });
});
test("cold water", async () => {
  const c = setup(
    <State>
      <Character my active def={Eula} health={6} />
      <Character opp active aura={Aura.Hydro} />
      <Support my def={FrozenBlessingColdWater} />
      <Card opp def={Paimon} />
      <Card opp def={ChangingShifts} />
      <Card opp def={Strategize} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.skill(IcetideVortex);
  expect(
    c.state.players[1].hands.map((v) =>
      v.attachments.map((a) => a.definition.id),
    ),
  ).toEqual([[], [201, 207], [201, 207]]);
  await c.me.end();
  c.expect($.my.active).toHaveVariable({ health: 8 });
  c.expect($.opp.active).toHaveVariable({ aura: Aura.Cryo });
});
test("Tideseal lowest card locked immediately", async () => {
  const c = setup(
    <State>
      <Support opp def={TidesealStone} />
      <Card my def={ChangingShifts} />
      <Card my def={Paimon} />
      <Card my def={Strategize} />
    </State>,
  );
  await c.me.card(ChangingShifts);
  expect(
    c.state.players[0].hands.map((v) =>
      v.attachments.map((a) => a.definition.id),
    ),
  ).toEqual([[], [201, 207]]);
});
test("Deshret third card", async () => {
  const c = setup(
    <State>
      <Support opp def={TheMausoleumOfKingDeshret} v={{ drawnCardCount: 2 }} />
      <Card my def={ToTheMoon} />
      <Card my pile def={TheEyeOfIbnibelum} />
      <Card my pile def={Paimon} />
    </State>,
  );
  await c.me.card(ToTheMoon);
  c.expect($.opp.support).toBeCount(0);
  expect(c.state.players[0].pile.map((v) => v.definition.id)).toEqual([
    ForbiddenKnowledge,
    Paimon,
  ]);
});
test("To the Moon, Eye 6 minus 2 plus four discounts", async () => {
  const c = setup(
    <State>
      <Support my def={Paimon} />
      <Support my def={TidesealStone} />
      <Card my def={ToTheMoon} />
      <Card my pile def={TheEyeOfIbnibelum} />
      <Card my def={Strategize} />
      <Card my def={Strategize} />
      <Card my def={Paimon} />
      <Card my def={Paimon} />
    </State>,
  );
  await c.me.card(ToTheMoon);
  await c.me.card(TheEyeOfIbnibelum);
  expect(c.state.players[0].dice).toHaveLength(3);
  expect(
    c.state.players[0].hands.map((v) => v.attachments[0]?.definition.id),
  ).toEqual([202, 202, 202, 202]);
});
test("Zeitlind cost 1", async () => {
  const c = setup(
    <State>
      <Card my def={Zeitlind} />
    </State>,
  );
  await c.me.card(Zeitlind);
  expect(c.state.players[0].dice).toHaveLength(7);
});
for (const count of [5, 6])
  test("Extreme " + count, async () => {
    const c = setup(
      <State>
        {[
          <Card my def={InTheNameOfTheExtreme} />,
          ...Array.from({ length: count }, () => <Card opp def={Paimon} />),
        ]}
      </State>,
    );
    if (count === 5) {
      await expect(async () => {
        await c.me.card(InTheNameOfTheExtreme);
      }).rejects.toThrow("cannot play card");
    } else {
      await c.me.card(InTheNameOfTheExtreme);
      expect(c.state.currentTurn).toBe(1);
      expect(c.state.players[0].hands).toHaveLength(6);
    }
  });
test("Columbina action phase grants status", async () => {
  const c = setup(
    <State>
      <Character my active def={Columbina} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.end();
  c.expect($.my.combatStatus.def(GravityInterference)).toBeCount(1);
});
for (const n of [3, 4])
  test("Columbina lunar count " + n, async () => {
    const src = getData("v7.3.0");
    const extensions = new Map(src.extensions);
    const entry = [...extensions.entries()].find(([, def]) =>
      Object.hasOwn(def.initialState, "reactionCount"),
    )!;
    expect(entry).toBeDefined();
    extensions.set(entry[0], {
      ...entry[1],
      initialState: { reactionCount: [0, n] },
    });
    const c = setup(
      <State data={{ ...src, extensions }}>
        <Character my active def={Columbina} />
        <Character opp active health={10} />
        <Card my def={Paimon}>
          <Attachment def={CostReduction} />
        </Card>
      </State>,
    );
    await c.me.skill(MoondewCascade);
    expect(c.state.players[0].hands.length).toBe(n === 4 ? 0 : 1);
    expect(c.state.players[0].pile.length).toBe(n === 4 ? 1 : 0);
  });
test("Pledge of Unity reaction 4 no further buff or heal", async () => {
  const fire = ref(),
    ice = ref();
  const c = setup(
    <State>
      <Character my active health={3} />
      <Character opp active health={40} maxHealth={40} aura={Aura.Cryo} />
      <CombatStatus my def={PledgeOfUnity} />
      <Summon my ref={fire} def={Guoba} />
      <Summon my ref={ice} def={FrostflakeSekiNoTo} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
      <Card my def={FriendlyCompanion} />
    </State>,
  );
  for (let i = 0; i < 7; i++) {
    await c.me.card(FriendlyCompanion, i % 2 === 0 ? fire : ice);
  }
  c.expect($.my.active).toHaveVariable({ health: 6 });
  c.expect($.opp.active).toHaveVariable({ health: 15 });
});
test("silver capybara heals and converts two hits to damage", async () => {
  const c = setup(
    <State>
      <Character my active health={6} />
      <Character opp active health={10} />
      <Summon my def={Guoba} />
      <Card my def={SilverCapybara} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.card(SilverCapybara);
  await c.me.end();
  c.expect($.my.active).toHaveVariable({ health: 7 });
  await c.opp.end();
  await c.me.end();
  c.expect($.my.active).toHaveVariable({ health: 8 });
  c.expect($.opp.active).toHaveVariable({ health: 4 });
});
test("Eye is returned on declaration, before opponent ends", async () => {
  const c = setup(
    <State>
      <Card my def={TheEyeOfIbnibelum} />
    </State>,
  );
  await c.me.end();
  c.expect($.my.hand).toBeCount(0);
  expect(c.state.players[0].pile.map((v) => v.definition.id)).toEqual([
    TheEyeOfIbnibelum,
  ]);
  expect(c.state.phase).toBe("action");
});
test("Eye discounts four nonfree cards again at end phase", async () => {
  const c = setup(
    <State>
      <Card my def={TheEyeOfIbnibelum} />
      <Card my def={Paimon} />
      <Card my def={Paimon} />
      <Card my def={Paimon} />
      <Card my def={Paimon} />
      <Card my def={ChangingShifts} />
      <DeclaredEnd opp />
    </State>,
  );
  await c.me.card(TheEyeOfIbnibelum);
  await c.me.end();
  expect(
    c.state.players[0].hands.map((v) => v.attachments[0]?.variables.layer ?? 0),
  ).toEqual([2, 2, 2, 2, 0]);
});
for (const carry of [true, false])
  test(
    "Columbina defeated before triggering gravity, starting status: " + carry,
    async () => {
      const next = ref();
      const c = setup(
        <State currentTurn="opp">
          {[
            <Character my active def={Columbina} health={1} />,
            <Character my def={Fischl} ref={next} />,
            <Character opp active def={Diluc} aura={Aura.Hydro} />,
            ...(carry ? [<CombatStatus my def={GravityInterference} />] : []),
          ]}
        </State>,
      );
      await c.opp.skill(SearingOnslaught);
      await c.me.chooseActive(next);
      await c.me.end();
      await c.opp.end();
      expect(c.state.roundNumber).toBe(2);
      c.expect($.my.combatStatus.def(GravityInterference)).toBeCount(
        carry ? 1 : 0,
      );
      await c.me.skill(Nightrider);
      c.expect($.my.combatStatus.def(GravityInterference)).toBeCount(0);
      c.expect($.opp.active).toHaveVariable({ health: carry ? 8 : 9 });
    },
  );
test("Linnea replaces hydro crystallize", async () => {
  const c = setup(
    <State>
      <Character my active def={Linnea} energy={2} />
      <Character opp active aura={Aura.Hydro} />
    </State>,
  );
  await c.me.skill(MemoSurvivalGuideInExtremeConditions);
  c.expect($.my.hand.def(LunarSymphony)).toBeCount(1);
});
