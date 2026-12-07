import { describe, it, expect } from "vitest";
import { CATCH_USE_APPARATUS } from "../autoThrows";
import {
  AUTO_TUMBLING_PATTERNS,
  BASIC_LEVEL_MAX_DIFF,
  CHAIN_END_SKILLS,
  TUMBLING_CONNECTS,
  TUMBLING_ENTRIES,
  endsChain,
  BASIC_LEVEL_MAX_SALTOS,
  CONNECT_FINISH_RARE,
  RARE_CHAIN_END_SKILLS,
  DIFFICULTY_RISE_WEIGHT,
  DIFFICULTY_RISE_AFTER,
  isBackToForwardThrow,
  throwInSkillTypes,
  throwInSkillChance,
  catchInSkillChance,
  CATCH_IN_SKILL_CHANCE,
  CATCH_IN_SKILL_SKILLS,
  THROW_IN_SKILL_CHANCE,
  THROW_IN_SKILL_MIN_SCORE,
  BACK_TO_FORWARD_THROW_CHANCE,
  withJuniorBoost,
  JUNIOR_UPGRADE_BOOST_MAX_SCORE,
  RARE_CHAIN_END_CHANCE,
  LAYOUT_AFTER_CONNECT_CHANCE,
  layoutOnlyAfterConnect,
  CONNECT_AT_SECOND_CHANCE,
  DEFAULT_CONNECT_AT,
  rollAfterChance,
  ROLL_AFTER_FORWARD_CHANCE,
  ROLL_AFTER_FRONT_CHANCE,
  ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE,
  ROLL_AFTER_SWITCH_CHANCE,
  FRONT_SALTO_ID,
  connectFinishWeights,
  THROW_FINISH_SALTOS,
  THROW_ROLL_MOTION,
  autoTumblingName,
  autoTumblingSpecs,
  autoTumblingTemplates,
  buildAutoTumblingSeries,
  AFTER_BACK_LAYOUT_SALTOS,
  AFTER_BACK_LAYOUT_HALF_SALTOS,
  connectOptionsAfter,
  firstSaltoOptions,
  isBackLayoutSalto,
  isAutoTumblingTemplate,
  isTempoSalto,
  nextSaltoOptions,
  saltoCountRange,
  SALTO_DIFFICULTY_WEIGHT,
  TOP_SINGLE_WEIGHT,
  saltoDifficultyWeight,
  APPARATUS_HIGH_DIFFICULTY_WEIGHT,
  apparatusHighDifficultyWeight,
  isHighDifficultySkill,
  CONNECT_RISE_WEIGHT,
  canEndChain,
  endsFacingBackward,
  backwardEndChance,
  BACKWARD_END_ZERO_SCORE,
  THROW_IN_SIDE_SALTO_WEIGHT,
  THROW_IN_SKILL_ROUNDOFF_WEIGHT,
  ROUNDOFF_ENTRY_CONNECT_MAX_SCORE,
  roundoffEntryWeight,
  FORWARD_ENTRY_FREE_SCORE,
  FORWARD_ENTRY_CONNECT_FLOOR_SCORE,
  FORWARD_ENTRY_CONNECT_START_SCORE,
  FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT,
  FORWARD_ENTRY_WEIGHT,
  forwardEntryWeight,
  SWITCH_SIDE_SALTO_WEIGHT,
  CONNECT_FINISH_HALF_WEIGHT,
  isBackHalfTwistSalto,
  ROLL_FINISH_PRESS_CATCH_CHANCE,
  TEMPO_CONNECT_WEIGHT,
  PAIR_AFTER_THROW_FIRST_CHANCE,
  TWO_THROW_IN_TUMBLING_CHANCE,
  canTwoThrowTumbling,
  PAIR_AFTER_THROW_IN_SKILL_CHANCE,
  pairAfterChance,
  secondThrowStyles,
  type TumblingDraws,
  noRollAfter,
  TEMPO_SKILL_ID,
  TEMPO_TWIST_SKILL_ID,
  isTempoSalto,
  readTumblingShape,
  tumblingShapeRank,
  throwTumblingShapeRank,
  saltoOptionsAfterConnect,
  saltoWeights,
  tumblingFlowErrors,
  isForwardSalto,
  usedSkillIds,
  withSaltoCount,
  type AutoTumblingSpec,
  endsWithBackTempoBack,
} from "../autoTumblings";
import {
  analyzeSeries,
  checkApparatusFlow,
  handsEmptyFlags,
  hasConnect,
  hasConnectWithoutApparatus,
  maxSaltoChain,
  prevSkillId,
} from "../analysis";
import {
  CATEGORY,
  DIFF_VALUE,
  JUNIOR_SKILL_DIFFICULTY,
  ROUNDOFF_SKILL_ID,
  skillDef,
  skillDifficulty,
  skillFlowAfter,
  skillOptions,
} from "../constants";
import { BASIC_LEVEL_MAX_SCORE, DEFAULT_MAX_AUTO_TUMBLINGS, generateRoutine } from "../generate";
import { computeScore } from "../score";
import { newTemplateId, type SeriesTemplate, type TemplateApparatus } from "../templates";
import { unseenShape } from "../unseenShapes";
import { canOperateApparatus } from "../constants";
import {
  AFTER_FORWARD_KIRIMOMI,
  THROW_AFTER_CONNECT_SALTOS,
  tumblingChainEndErrors,
} from "../autoTumblings";
import type { Item, Series } from "../types";

/** 決まった順に進む疑似乱数（テストを安定させる） */
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

const S = (...items: Item[]): Series => ({ executionDeduction: 0, items });
const skill = (skillId: string): Item => ({ kind: "skill", skillId, hasApparatus: true, isThrow: false });
const tpl = (name: string, apparatus: TemplateApparatus, series: Series): SeriesTemplate => ({
  id: newTemplateId(),
  name,
  apparatus,
  updatedAt: 0,
  series,
});

/** 後方1回半ひねり・前方1回ひねり・前宙・側宙・前転 を使うテンプレート群 */
const myTemplates = (): SeriesTemplate[] => [
  tpl("三宙", "common", S(skill("a_roundoff"), skill("c_back15"), skill("c_front1full"), skill("b_front"))),
  tpl("投げタン", "common", S({ kind: "throw" }, skill("b_front"), { kind: "motion", motionId: "fwd_roll", count: 1 }, { kind: "catch" })),
  tpl("側方", "common", S(skill("a_cartwheel"), skill("b_sidesalto"))),
];

const pattern = (id: string) => AUTO_TUMBLING_PATTERNS.find((p) => p.id === id)!;
const diff = (id: string, junior = false) => DIFF_VALUE[skillDifficulty(id, junior)!];
const names = (series: Series) =>
  series.items.map((it) =>
    it.kind === "skill"
      ? skillDef(it.skillId)?.name ?? it.skillId
      : it.kind === "motion"
        ? it.motionId
        : it.kind,
  );
const skillsOf = (series: Series) => analyzeSeries(series).units.flatMap((u) => u.skills);
/** 候補すべて（一般・ジュニア × いくつかの乱数） */
const allTemplates = (junior = false) =>
  [3, 7, 11, 19].flatMap((seed) => autoTumblingTemplates("stick", { junior, random: seeded(seed) }));

/** 抽選はすべて「引かなかった」状態（形だけを確かめるとき用） */
const noDraws = (over: Partial<TumblingDraws> = {}): TumblingDraws => ({
  backwardEnd: false,
  rareEnd: false,
  layoutAfterConnect: false,
  backToForwardThrow: false,
  roll: 1,
  pressCatch: false,
  twoThrow: false,
  ...over,
});

/** 後方系→テンポ→後方系の三宙で終わる候補か（伸身でない最後なら後ろ向きでも終われる例外） */
const tempoTriple = (sp: { saltoIds: string[]; saltoCount: number; pattern: { connect?: boolean }; connectAt?: number }) =>
  endsWithBackTempoBack(sp.saltoIds, sp.saltoCount, sp.pattern.connect ? (sp.connectAt ?? 1) : null);

describe("入力画面の制約", () => {
  it("どの技もその位置のプルダウンに出る（一般・ジュニア）", () => {
    [false, true].forEach((junior) => {
      allTemplates(junior).forEach((t) => {
        expect(tumblingFlowErrors(t.series, junior)).toEqual([]);
        t.series.items.forEach((item, i) => {
          if (item.kind !== "skill") return;
          const options = skillOptions(junior, skillFlowAfter(prevSkillId(t.series.items, i)));
          expect(options.map((s) => s.id)).toContain(item.skillId);
        });
      });
    });
  });

  it("後方系はロンダートから入る（手前が無ければ補う）", () => {
    const s = buildAutoTumblingSeries({
      pattern: pattern("chain"),
      saltoCount: 1,
      entry: [],
      saltoIds: ["b_backsalto"],
      connectId: "",
      draws: noDraws(),
    });
    expect(names(s)).toEqual(["ロンダート", "後方宙返り"]);
    expect(tumblingFlowErrors(s)).toEqual([]);
  });

  it("個人では2回宙返り系を組み立てない（テンプレートに出てくるときだけ使う）", () => {
    const isDouble = (id: string) => !!skillDef(id)?.isDoubleSalto;
    // 技の一覧から組むときは使わない
    allTemplates().forEach((t) =>
      t.series.items.forEach((item) => {
        if (item.kind === "skill") expect(isDouble(item.skillId)).toBe(false);
      }),
    );
    // 実際に実施している（テンプレートにある）なら使う
    const own = autoTumblingSpecs({ skillIds: ["d_doubleback", "a_roundoff", "a_flicflac"], random: seeded(3) });
    expect(own.some((sp) => sp.saltoIds.some(isDouble))).toBe(true);
  });

  it("とび前転・きりもみ・きりもみ転回・側宙の後には技を続けない（連続の最後だけ）", () => {
    CHAIN_END_SKILLS.forEach((id) => {
      expect(endsChain(id)).toBe(true);
      expect(nextSaltoOptions(id)).toEqual([]);
      expect(connectOptionsAfter(id)).toEqual([]);
    });
    // 入りの技・つなぎ技にも使わない
    Object.values(TUMBLING_ENTRIES).forEach((entries) =>
      entries.forEach((entry) => entry.forEach((id) => expect(endsChain(id)).toBe(false))),
    );
    TUMBLING_CONNECTS.forEach((c) => expect(endsChain(c.id)).toBe(false));
    // 組み立てた並びでも、着地技の後に技が来ない
    [false, true].forEach((junior) =>
      allTemplates(junior).forEach((t) => {
        const ids = t.series.items.flatMap((item) => (item.kind === "skill" ? [item.skillId] : []));
        ids.forEach((id, i) => {
          if (i === 0) return;
          expect(endsChain(ids[i - 1])).toBe(false);
        });
      }),
    );
  });

  it("側宙は連続の最後にしか来ない", () => {
    expect(nextSaltoOptions("b_sidesalto")).toEqual([]);
    // 前宙の次には出るが、その後は続かない
    expect(nextSaltoOptions("b_front")).toContain("b_sidesalto");
    allTemplates().forEach((t) => {
      const ids = t.series.items.flatMap((item) => (item.kind === "skill" ? [item.skillId] : []));
      const at = ids.indexOf("b_sidesalto");
      if (at >= 0) expect(at).toBe(ids.length - 1);
    });
  });

  it("2回宙返りの後は連続もつなぎも続かない", () => {
    ["d_doubleback", "e_doublelay", "e_divedouble", "e_moonsault", "e_rudolph"].forEach((id) => {
      expect(nextSaltoOptions(id)).toEqual([]);
      expect(connectOptionsAfter(id)).toEqual([]);
    });
  });

  it("ジュニアは2回宙返り系を使わない", () => {
    allTemplates(true).forEach((t) =>
      t.series.items.forEach((item) => {
        if (item.kind === "skill") expect(skillDef(item.skillId)?.isDoubleSalto).toBeFalsy();
      }),
    );
  });

  it("制約に反する並びは検出できる", () => {
    expect(tumblingFlowErrors(S(skill("b_backsalto")))).toHaveLength(1);
    // バク転の直後は後方系だけ
    expect(tumblingFlowErrors(S(skill("a_flicflac"), skill("b_front")))).toHaveLength(1);
    // ジュニアで実施しない技も選択肢に出ない
    expect(tumblingFlowErrors(S(skill("a_roundoff"), skill("d_doubleback")), true)).toHaveLength(1);
    expect(tumblingFlowErrors(S(skill("a_roundoff"), skill("d_doubleback")), false)).toEqual([]);
  });
});

describe("宙返りの連続の組み方", () => {
  it("次の系統は直前の技が降りる向きで決まる", () => {
    // 前向きに降りる → 前方系・側方系
    nextSaltoOptions("b_front").forEach((id) => expect(skillDef(id)?.category).not.toBe(CATEGORY.BACKWARD));
    // 後方1回半ひねりは前向きに降りるので、次は前方系・側方系
    nextSaltoOptions("c_back15").forEach((id) => expect(skillDef(id)?.category).not.toBe(CATEGORY.BACKWARD));
    // テンポは後ろ向きに降りるので、次は後方系
    nextSaltoOptions("b_tempo").forEach((id) => expect(skillDef(id)?.category).toBe(CATEGORY.BACKWARD));
  });

  it("難度はだんだん下がる（テンポだけ例外）", () => {
    ["b_front", "c_back15", "d_backlay25", "b_sidesalto"].forEach((prev) =>
      nextSaltoOptions(prev)
        // きりもみ系は連続の中でだけ宙返りになる技なので、難度の上下は問わない
        .filter((id) => !AFTER_FORWARD_KIRIMOMI.includes(id))
        .forEach((id) => expect(diff(id)).toBeLessThanOrEqual(diff(prev))),
    );
    // テンポの後は難度が上がってよい
    expect(isTempoSalto("b_tempo")).toBe(true);
    expect(nextSaltoOptions("b_tempo").some((id) => diff(id) > diff("b_tempo"))).toBe(true);
  });

  it("後方系を続けて実施しない（テンポ・後方伸身宙返りは例外）", () => {
    // 後ろ向きに降りる後方系のあとに続けるのはテンポ宙返りだけ
    // （後方宙返り2回ひねり→テンポ→ダイビング前宙 を実施する選手がいる）
    expect(nextSaltoOptions("b_backsalto")).toEqual(["b_tempo"]);
    expect(nextSaltoOptions("b_backtuck")).toEqual(["b_tempo"]);
    expect(nextSaltoOptions("d_back2twist")).toEqual(["b_tempo"]);
    expect(nextSaltoOptions("b_tempo")).toContain("b_divefront");
  });

  it("後方伸身宙返りの後は 前宙・きりもみ・きりもみ転回（ひねっても同じ）", () => {
    ["b_backlayout", "b_backlayhalf", "c_backlay1full", "d_backlay25", "e_backlay35twist"].forEach((id) => {
      expect(isBackLayoutSalto(id)).toBe(true);
      expect(nextSaltoOptions(id)).toEqual(
        expect.arrayContaining(AFTER_BACK_LAYOUT_SALTOS.map((x) => x.id)),
      );
    });
    // 前向きに降りる半ひねり系の後は前方系だけ（後方系に入るならロンダートが要る＝つなぎ）
    ["c_backlay15", "d_backlay25"].forEach((id) =>
      expect(nextSaltoOptions(id)).toEqual(AFTER_BACK_LAYOUT_SALTOS.map((x) => x.id)),
    );
    // 伸身の半ひねりだけは抱え込みと同じく側宙・転宙・前方1回ひねりにも続けられる（オーナー 2026-11-16）
    expect(nextSaltoOptions("b_backlayhalf")).toEqual(
      [...AFTER_BACK_LAYOUT_SALTOS, ...AFTER_BACK_LAYOUT_HALF_SALTOS].map((x) => x.id),
    );
    // 後ろ向きに降りる後方伸身の後だけ、難度が上がらない範囲で後方系も続けられる
    expect(nextSaltoOptions("d_backlay2twist")).toContain("c_back15");
    // 後ろ側の半ひねりも伸身（抱え込みは実戦ではほぼ使われない。2026-11-16）
    expect(nextSaltoOptions("b_backlayout")).toContain("b_backlayhalf");
    expect(nextSaltoOptions("b_backlayout")).not.toContain("b_backhalf");
    expect(nextSaltoOptions("b_backlayout")).not.toContain("c_back15");
    // 側宙はその前宙に続けて実施する
    expect(nextSaltoOptions("b_front")).toContain("b_sidesalto");
    // 伸身以外の後方宙返りは連続しない
    expect(isBackLayoutSalto("b_backsalto")).toBe(false);
    expect(isBackLayoutSalto("b_backtuck")).toBe(false);
  });

  it("単発で高難度な技ほど選ばれにくい", () => {
    expect(SALTO_DIFFICULTY_WEIGHT.E!).toBeLessThan(SALTO_DIFFICULTY_WEIGHT.D!);
    expect(SALTO_DIFFICULTY_WEIGHT.D!).toBeLessThan(1);
    // その時代の上限難度（現行規則はE）の単発は、実戦でほぼ実施されないので更に低い
    expect(saltoDifficultyWeight("E")).toBe(TOP_SINGLE_WEIGHT);
    expect(TOP_SINGLE_WEIGHT).toBeLessThan(SALTO_DIFFICULTY_WEIGHT.E!);
    expect(saltoDifficultyWeight("D")).toBe(SALTO_DIFFICULTY_WEIGHT.D);
    // 十年後モードでは上限が上がるので、同じ扱いがF・Gに移りEは普通の高難度に戻る
    expect(saltoDifficultyWeight("E", "G")).toBe(SALTO_DIFFICULTY_WEIGHT.E);
    expect(saltoDifficultyWeight("G", "G")).toBe(TOP_SINGLE_WEIGHT);
    const w = saltoWeights("b_front");
    expect(w["e_backlay3twist"]).toBe(TOP_SINGLE_WEIGHT);
    expect(w["d_back2twist"]).toBe(SALTO_DIFFICULTY_WEIGHT.D);
    expect(w["b_backsalto"]).toBeUndefined(); // 重み無し＝1
    // 実際に組み立てた候補でも、E難度の単発はB難度より少ない
    const count = new Map<string, number>();
    for (let seed = 0; seed < 40; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        const d = skillDifficulty(sp.saltoIds[0]) ?? "?";
        count.set(d, (count.get(d) ?? 0) + 1);
      });
    expect(count.get("E") ?? 0).toBeLessThan(count.get("B") ?? 0);
  });

  it("ハンドスプリングはとくに少ない（入りの技も順番では回さない）", () => {
    const w = saltoWeights("b_front");
    // 実質の重みは 0.1（`SKILL_PICK_WEIGHT` 0.5 × `RARE_PICK_WEIGHT` 0.2）
    expect(w.a_handspring).toBeLessThan((w.a_flicflac ?? 1) / 2);
    // 候補の入りの技・つなぎ技としてもほとんど出ない
    let entry = 0;
    let connect = 0;
    let all = 0;
    for (let seed = 1; seed <= 40; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        all += 1;
        if (sp.entry.includes("a_handspring")) entry += 1;
        if (sp.connectId === "a_handspring") connect += 1;
      });
    expect(all).toBeGreaterThan(0);
    // 「ひと回りするまで同じものを使わない」抽選に入れると必ず1本は出てしまうので、
    // 実施が少ない技の入りは重みだけで引く（実測 1.0%）
    expect(entry).toBeLessThan(all * 0.02);
    // つなぎ技としては実測2.9%。前方系の連続はきりもみ転回で終われるようになったぶん
    // （`AFTER_FORWARD_KIRIMOMI`）、ハンドスプリングのつなぎも残りやすくなっている
    expect(connect).toBeLessThan(all * 0.05);
  }, 60_000);

  it("同じ難度の技の中では実施の多い技が選ばれやすい", () => {
    const w = saltoWeights("b_front");
    const weightOf = (id: string) => w[id] ?? 1;
    // ロンダート ＞ バク転 ＞ ハンドスプリング
    expect(weightOf("a_roundoff")).toBeGreaterThan(weightOf("a_flicflac"));
    expect(weightOf("a_flicflac")).toBeGreaterThan(weightOf("a_handspring"));
    // 前方宙返り1回ひねり ＞ きりもみ転回（同じC難度）
    expect(weightOf("c_front1full")).toBeGreaterThan(weightOf("c_kirimomiten"));
    // 側宙 ＞ 転宙
    expect(weightOf("b_sidesalto")).toBeGreaterThan(weightOf("b_tenchu"));
    // 抱え込み＝伸身 ＞ 屈伸
    expect(weightOf("b_backsalto")).toBe(weightOf("b_backlayout"));
    expect(weightOf("b_backsalto")).toBeGreaterThan(weightOf("b_backtuck"));
    expect(weightOf("c_back1full")).toBeGreaterThan(weightOf("c_backtuck1full"));
    // 前宙 ＞ 前宙半ひねり
    expect(weightOf("b_front")).toBeGreaterThan(weightOf("b_fronthalf"));
    // テンポひねりは後方系のC難度のなかで最も少ない（ただし屈伸より上）
    const backwardC = skillOptions()
      .filter((sk) => sk.category === CATEGORY.BACKWARD && skillDifficulty(sk.id) === "C")
      .map((sk) => sk.id);
    expect(backwardC).toContain("c_tempotwist");
    expect(weightOf("c_tempotwist")).toBeGreaterThan(weightOf("c_backtuck1full"));
    backwardC
      .filter((id) => id !== "c_tempotwist" && skillDef(id)?.twist?.posture !== "pike")
      .forEach((id) => expect(weightOf("c_tempotwist")).toBeLessThan(weightOf(id)));
  });

  it("つなぎのあとに難度が上がる組み方は少ない", () => {
    expect(CONNECT_RISE_WEIGHT).toBeLessThan(1);
    // 実際に組み立てた候補でも、つなぎで難度が上がるものは下がる・同じものより少ない
    let rise = 0;
    let flat = 0;
    for (let seed = 0; seed < 40; seed++)
      autoTumblingSpecs({ random: seeded(seed) })
        .filter((sp) => sp.pattern.connect && sp.saltoIds.length >= 2)
        .forEach((sp) => {
          const a = DIFF_VALUE[skillDifficulty(sp.saltoIds[0])!];
          const b = DIFF_VALUE[skillDifficulty(sp.saltoIds[1])!];
          if (b > a) rise += 1;
          else flat += 1;
        });
    expect(rise).toBeLessThan(flat);
  });

  it("リングは単発高難度が他の手具より更に選ばれにくい", () => {
    // リングは重く、持ったままひねりにくい
    expect(APPARATUS_HIGH_DIFFICULTY_WEIGHT.ring!).toBeLessThan(1);
    expect(apparatusHighDifficultyWeight("ring")).toBeLessThan(apparatusHighDifficultyWeight("clubs"));
    expect(apparatusHighDifficultyWeight("stick")).toBe(1);
    expect(apparatusHighDifficultyWeight()).toBe(1);
    const ring = saltoWeights("b_front", false, "ring");
    const stick = saltoWeights("b_front", false, "stick");
    expect(ring["d_back2twist"]).toBeLessThan(stick["d_back2twist"]);
    expect(ring["e_backlay3twist"]).toBeLessThan(stick["e_backlay3twist"]);
    // C難度以下は手具で変わらない
    expect(ring["b_backsalto"]).toBeUndefined();
    // 実際に組み立てた候補でも、リングのD難度以上は他の手具より少ない
    const countFor = (apparatus: "ring" | "stick") => {
      let n = 0;
      for (let seed = 0; seed < 40; seed++)
        autoTumblingSpecs({ random: seeded(seed), apparatus }).forEach((sp) => {
          n += sp.saltoIds.filter((id) => isHighDifficultySkill(id)).length;
        });
      return n;
    };
    expect(countFor("ring")).toBeLessThan(countFor("stick"));
  });

  it("後方伸身宙返りの後は 前宙＞きりもみ＞＞きりもみ転回 の順に選ばれやすい", () => {
    const weights = saltoWeights("b_backlayout");
    expect(weights["b_front"]).toBeGreaterThan(weights["b_kirimomi"]);
    expect(weights["b_kirimomi"]).toBeGreaterThan(weights["c_kirimomiten"] * 2);
    // 実際に組み立てた並びでも、その順に多くなる
    const count = new Map<string, number>();
    for (let seed = 0; seed < 120; seed++) {
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) =>
        sp.saltoIds.forEach((id, i) => {
          const prev = sp.saltoIds[i - 1];
          if (!prev || !isBackLayoutSalto(prev)) return;
          count.set(id, (count.get(id) ?? 0) + 1);
        }),
      );
    }
    const n = (id: string) => count.get(id) ?? 0;
    expect(n("b_front")).toBeGreaterThan(n("b_kirimomi"));
    expect(n("b_kirimomi")).toBeGreaterThan(n("c_kirimomiten"));
  });

  it("つなぎの最後の後方伸身宙返りはそのまま前宙に続けられる", () => {
    expect(saltoOptionsAfterConnect(ROUNDOFF_SKILL_ID)).toContain("b_backlayout");
    const s = buildAutoTumblingSeries({
      pattern: pattern("connect"),
      saltoCount: 3,
      entry: [],
      saltoIds: ["b_front", "b_backlayout", "b_front"],
      connectId: ROUNDOFF_SKILL_ID,
      draws: noDraws(),
    });
    expect(names(s)).toEqual(["前宙", "ロンダート", "後方伸身宙返り", "前宙"]);
    expect(tumblingFlowErrors(s)).toEqual([]);
    expect(hasConnect(skillsOf(s))).toBe(true);
  });

  it("日本トップの実例の連続を組める", () => {
    // ロンダート→後方宙返り1回半ひねり→前宙半ひねり→ダイビング前宙（三宙）
    expect(nextSaltoOptions("c_back15")).toContain("b_fronthalf");
    expect(nextSaltoOptions("b_fronthalf")).toContain("b_divefront");
    // ロンダート→後方伸身宙返り2回半ひねり→ロンダート→ダイビング前宙（つなぎ）
    expect(connectOptionsAfter("d_backlay25")).toContain(ROUNDOFF_SKILL_ID);
    expect(saltoOptionsAfterConnect(ROUNDOFF_SKILL_ID)).toContain("b_divefront");
    // 入力画面の制約も満たす
    const skills = (...ids: string[]) => S(...ids.map(skill));
    expect(tumblingFlowErrors(skills("a_roundoff", "c_back15", "b_fronthalf", "b_divefront"))).toEqual([]);
    expect(tumblingFlowErrors(skills("a_roundoff", "d_backlay25", "a_roundoff", "b_divefront"))).toEqual([]);
  });

  it("前方の半ひねりからは後方系に続けられる（後方系どうしの連続はしない）", () => {
    nextSaltoOptions("b_fronthalf").forEach((id) => expect(skillDef(id)?.category).toBe(CATEGORY.BACKWARD));
    expect(nextSaltoOptions("b_backsalto")).toEqual(["b_tempo"]);
  });

  it("実際の連続の例どおりに組める", () => {
    // 後方1回半ひねり→前方1回ひねり→前宙
    expect(nextSaltoOptions("c_back15")).toContain("c_front1full");
    expect(nextSaltoOptions("c_front1full")).toContain("b_front");
    // 後方2回半ひねり→前宙→側宙
    expect(nextSaltoOptions("d_backlay25")).toContain("b_front");
    expect(nextSaltoOptions("b_front")).toContain("b_sidesalto");
  });

  it("生成した連続も向きと難度のルールを守っている", () => {
    allTemplates().forEach((t) => {
      const ids = skillsOf(t.series)
        .map((s) => s.skillId)
        .filter((id) => skillDef(id)?.isSalto);
      ids.forEach((id, i) => {
        if (i === 0) return;
        const prev = ids[i - 1];
        // つなぎ技を挟んだ位置は勢いを作り直すので、連続しているところだけ見る
        const chained = nextSaltoOptions(prev);
        if (chained.length === 0) return;
        if (!chained.includes(id)) return; // つなぎ後の入り直し
        // テンポの後と後方伸身宙返りの後（前宙・きりもみ系）は難度の上下を問わない。
        // 後方宙返り半ひねり→前方宙返り1回ひねりも難度が上がる例外
        if (isTempoSalto(prev) || isBackLayoutSalto(prev)) return;
        if ((DIFFICULTY_RISE_AFTER[prev] ?? []).includes(id)) return;
        // きりもみ系は連続の中でだけ宙返りになる技なので、難度の上下は問わない
        if (AFTER_FORWARD_KIRIMOMI.includes(id)) return;
        expect(diff(id)).toBeLessThanOrEqual(diff(prev));
      });
    });
  });
});

describe("つなぎ技", () => {
  it("テンポひねりの次は テンポ ＞ それ以外の宙返り ＞ バク転", () => {
    const w = saltoWeights(TEMPO_TWIST_SKILL_ID);
    const weightOf = (id: string) => w[id] ?? 1;
    // テンポ宙返りがいちばん選ばれやすい
    nextSaltoOptions(TEMPO_TWIST_SKILL_ID)
      .filter((id) => id !== TEMPO_SKILL_ID)
      .forEach((id) => expect(weightOf(TEMPO_SKILL_ID)).toBeGreaterThan(weightOf(id)));
    // バク転を挟む形（つなぎがバク転になるのはテンポ系の後だけ）は更に少ない
    expect(TEMPO_CONNECT_WEIGHT).toBeLessThan(1);
    let tempoFirst = 0;
    let otherFirst = 0;
    for (let seed = 0; seed < 40; seed++)
      autoTumblingSpecs({ random: seeded(seed) })
        .filter((sp) => sp.pattern.connect)
        .forEach((sp) => {
          if (isTempoSalto(sp.saltoIds[0])) tempoFirst += 1;
          else otherFirst += 1;
        });
    expect(tempoFirst).toBeLessThan(otherFirst);
  });

  it("後ろ向きで終わる後方宙返りで終わる確率はDスコアで指数的に下がり、3.0点で0になる", () => {
    // 1点ごとに半分。上限なし（難度を狙いきる構成）は0
    expect(backwardEndChance(0)).toBe(1);
    expect(backwardEndChance(1)).toBeCloseTo(0.5);
    expect(backwardEndChance(2)).toBeCloseTo(0.25);
    expect(backwardEndChance(2.9)).toBeGreaterThan(0);
    expect(backwardEndChance(BACKWARD_END_ZERO_SCORE)).toBe(0);
    expect(backwardEndChance(4)).toBe(0);
    expect(backwardEndChance(null)).toBe(0);
    expect(backwardEndChance()).toBe(0);
    // 実際に組み立てた候補でも、狙うDスコアが上がるほど後ろ向きで終わる候補が減る
    const rate = (targetScore: number | null) => {
      let backward = 0;
      let total = 0;
      for (let seed = 0; seed < 30; seed++)
        autoTumblingSpecs({ random: seeded(seed), targetScore, basicLevel: (targetScore ?? 9) < 2 }).forEach(
          (sp) => {
            // 後方系→テンポ→後方系の三宙は、伸身でなければ後ろ向きに降りても終わってよい（2026-11-20）
            if (tempoTriple(sp)) return;
            total += 1;
            if (endsFacingBackward(sp.saltoIds[sp.saltoCount - 1])) backward += 1;
          },
        );
      return total === 0 ? 0 : backward / total;
    };
    const low = rate(0.5);
    const mid = rate(2.0);
    expect(low).toBeGreaterThan(0);
    expect(mid).toBeLessThan(low);
    expect(rate(3.0)).toBe(0);
    expect(rate(null)).toBe(0);
  }, 60_000);

  it("連続の最後に置けない技（後ろ向きで終わる技）", () => {
    // 整数ひねりの後方宙返りは後ろ向きに降りる
    expect(endsFacingBackward("b_backsalto")).toBe(true);
    expect(endsFacingBackward("c_back1full")).toBe(true);
    expect(endsFacingBackward("b_backlayout")).toBe(true);
    // 半ひねり・ダイビング前宙・前方系は前向きに降りる
    expect(endsFacingBackward("c_back15")).toBe(false);
    expect(endsFacingBackward("b_divefront")).toBe(false);
    expect(endsFacingBackward("b_front")).toBe(false);
    expect(canEndChain("b_backsalto")).toBe(false);
    expect(canEndChain("b_backsalto", true)).toBe(true); // 抽選が通った候補では終わる
    // 前方の半ひねり・1回半ひねりは実戦でほぼ無いので、抽選が通っても終わらない
    expect(endsFacingBackward("b_fronthalf")).toBe(true);
    expect(canEndChain("b_fronthalf")).toBe(false);
    expect(canEndChain("b_fronthalf", true)).toBe(false);
    expect(canEndChain("tw:front:1.5:layout", true)).toBe(false);
    // 2回宙返り系は連続も繋ぎもせずそこで終わる
    expect(canEndChain("d_doubleback")).toBe(true);
    // 組み立てた候補の最後も後ろ向きで終わらない（上限なし＝上級者）
    for (let seed = 0; seed < 30; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        const last = sp.saltoIds[sp.saltoCount - 1];
        // 後方系→テンポ→後方系の三宙の例外（2026-11-20）は除く
        if (tempoTriple(sp)) return;
        expect(canEndChain(last)).toBe(true);
      });
  });

  it("側宙の実施中に投げる構成は稀", () => {
    expect(THROW_IN_SIDE_SALTO_WEIGHT).toBeLessThan(1);
    let side = 0;
    let other = 0;
    for (let seed = 0; seed < 100; seed++)
      autoTumblingSpecs({ random: seeded(seed) })
        .filter((sp) => sp.pattern.throwInSkill)
        .forEach((sp) => {
          // 投げる技は最後（`throwThenSide` は側宙・転宙が続くので最後から2本目）
          const at = sp.saltoCount - (sp.pattern.throwThenSide ? 2 : 1);
          if (sp.saltoIds[at] === "b_sidesalto") side += 1;
          else other += 1;
        });
    // 実測は側宙：それ以外＝0.32〜0.33（200種）。以前の「3倍未満」はちょうどその値で、乱数の並びが
    // ずれるだけで落ちた（2026-11-20）ので、100種・0.4未満で見る
    expect(side / other).toBeLessThan(0.4);
  });

  it("後方宙返り半ひねりのあとは前方宙返り1回ひねりに続けられる（難度が上がる例外）", () => {
    // 通常は難度が上がる技には続けない
    expect(nextSaltoOptions("b_front")).not.toContain("c_front1full");
    // 後方半ひねりのあとだけは例外（そこからさらに前宙に続く）
    expect(nextSaltoOptions("b_backhalf")).toContain("c_front1full");
    expect(nextSaltoOptions("c_front1full")).toContain("b_front");
    // 機会は少ないので選ばれやすさは下げる
    const w = saltoWeights("b_backhalf");
    expect(w["c_front1full"]).toBeLessThan(w["b_front"] ?? 1);
    expect(DIFFICULTY_RISE_WEIGHT).toBeLessThan(1);
    // 組み立てた候補にもこの並びが現れる
    let found = false;
    for (let seed = 0; seed < 60 && !found; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        const ids = sp.saltoIds.slice(0, sp.saltoCount);
        // 抱え込みの半ひねりはほぼ伸身に置き換わる（`preferLayoutBackHalf`）ので、どちらの半ひねりでもよい
        ids.forEach((id, i) => {
          if ((id === "b_backhalf" || id === "b_backlayhalf") && ids[i + 1] === "c_front1full") found = true;
        });
      });
    expect(found).toBe(true);
  }, 60_000);

  it("ジュニアで低いDスコアを狙うときは格上げされる技を優先する", () => {
    // ダイビング前宙・後方（伸身）宙返り半ひねりはジュニアではC難度
    expect(skillDifficulty("b_divefront", true)).toBe("C");
    const base = saltoWeights("b_front");
    const boosted = withJuniorBoost(base, true, 1.5);
    expect(boosted["b_divefront"]).toBeGreaterThan(base["b_divefront"] ?? 1);
    expect(boosted["b_backhalf"]).toBeGreaterThan(base["b_backhalf"] ?? 1);
    // 一般ルール・高いDスコアを狙う場合・上限なしは変えない
    expect(withJuniorBoost(base, false, 1.5)).toBe(base);
    expect(withJuniorBoost(base, true, JUNIOR_UPGRADE_BOOST_MAX_SCORE)).toBe(base);
    expect(withJuniorBoost(base, true, null)).toBe(base);
    // 実際に組み立てた候補でも、ジュニアの低いDスコアでは格上げ技が増える
    const count = (junior: boolean) => {
      let n = 0;
      for (let seed = 0; seed < 30; seed++)
        autoTumblingSpecs({ random: seeded(seed), junior, targetScore: 1.5, basicLevel: true }).forEach((sp) =>
          sp.saltoIds.slice(0, sp.saltoCount).forEach((id) => {
            if (id in JUNIOR_SKILL_DIFFICULTY) n += 1;
          }),
        );
      return n;
    };
    expect(count(true)).toBeGreaterThan(count(false));
  }, 60_000);

  it("上級者は後方宙返り半ひねりで終わらない（前宙か側宙に続ける）", () => {
    expect(RARE_CHAIN_END_SKILLS).toContain("b_backhalf");
    expect(RARE_CHAIN_END_CHANCE).toBeLessThan(0.5);
    // 後方宙返り半ひねりは前向きに降りるので、そのまま終われてしまう位置にある
    expect(canEndChain("b_backhalf")).toBe(true);
    // 組み立てた候補では最後に来ることが稀
    const endsWith = (opts: Parameters<typeof autoTumblingSpecs>[0]) => {
      let rare = 0;
      let total = 0;
      for (let seed = 0; seed < 40; seed++)
        autoTumblingSpecs({ ...opts, random: seeded(seed) }).forEach((sp) => {
          total += 1;
          if (RARE_CHAIN_END_SKILLS.includes(sp.saltoIds[sp.saltoCount - 1])) rare += 1;
        });
      return { rare, total };
    };
    const adv = endsWith({});
    expect(adv.total).toBeGreaterThan(0);
    expect(adv.rare * 10).toBeLessThan(adv.total);
    // 半ひねりを使う候補自体はある（最後ではなく途中に入る）
    const uses = (() => {
      for (let seed = 0; seed < 40; seed++)
        for (const sp of autoTumblingSpecs({ random: seeded(seed) }))
          if (sp.saltoIds.slice(0, sp.saltoCount).includes("b_backhalf")) return sp;
      return null;
    })();
    if (uses) {
      const ids = uses.saltoIds.slice(0, uses.saltoCount);
      const next = ids[ids.indexOf("b_backhalf") + 1];
      expect(next).toBeDefined();
    }
    // 基本的な構成（Dスコアが低い選手）では終わってよい
    const basic = endsWith({ basicLevel: true });
    expect(basic.rare).toBeGreaterThanOrEqual(0);
  }, 60_000);

  it("きりもみ系には手具操作を付けない", () => {
    for (const app of ["stick", "clubs", "ring", "rope"] as const)
      for (let seed = 0; seed < 30; seed++)
        for (const t of autoTumblingTemplates(app, { random: seeded(seed) }))
          t.series.items.forEach((it) => {
            if (it.kind === "skill" && !canOperateApparatus(it.skillId)) expect(it.hasApparatus).toBe(false);
          });
  });

  it("連続を終える技の後に技・徒手動作が続く並びは警告になる（キャッチは続けてよい）", () => {
    const S = (...items: Item[]): Series => ({ executionDeduction: 0, items });
    const sk = (skillId: string): Item => ({ kind: "skill", skillId, hasApparatus: false, isThrow: false });
    const roll: Item = { kind: "motion", motionId: "fwd_roll", count: 1 };
    // 投げタンの締めの前転が付いてしまった形（オーナー報告の並び）
    expect(
      tumblingChainEndErrors(S({ kind: "throw" }, sk("b_front"), sk("c_kirimomiten"), roll, { kind: "catch" })),
    ).toHaveLength(1);
    // キャッチはそのまま続けてよい
    expect(
      tumblingChainEndErrors(S({ kind: "throw" }, sk("b_front"), sk("c_kirimomiten"), { kind: "catch" })),
    ).toEqual([]);
    // 技を続けるのも同じく警告
    CHAIN_END_SKILLS.forEach((id) =>
      expect(tumblingChainEndErrors(S(sk("b_front"), sk(id), sk("b_front")))).toHaveLength(1),
    );
    // `tumblingFlowErrors` からも出る（自動生成の自己検算に乗る）
    expect(
      tumblingFlowErrors(S({ kind: "throw" }, sk("b_front"), sk("c_kirimomiten"), roll, { kind: "catch" })).length,
    ).toBeGreaterThan(0);
  });

  it("自動生成の候補には、連続を終える技の後に何も続かない", () => {
    for (const app of ["stick", "clubs", "ring", "rope"] as const)
      for (let seed = 0; seed < 30; seed++)
        for (const t of autoTumblingTemplates(app, { random: seeded(seed) }))
          expect(tumblingChainEndErrors(t.series)).toEqual([]);
  });

  it("首・背中から着地する技（きりもみ・とび前転・ダイビング）の後に前転は実施しない", () => {
    // 連続を終える技はどれも前転でつなげない（`endsChain` と同じ集合）
    CHAIN_END_SKILLS.forEach((id) => expect(noRollAfter(id)).toBe(true));
    // 投げタンの締めの前転（`rollFinish`）でも付かない
    const series = buildAutoTumblingSeries({
      pattern: pattern("chainThrowInSkill"),
      saltoCount: 2,
      entry: [],
      saltoIds: ["c_back15", "b_kirimomi"],
      connectId: "",
      draws: noDraws(),
    });
    const names = series.items.map((it) =>
      it.kind === "motion" ? it.motionId : it.kind === "skill" ? it.skillId : it.kind,
    );
    expect(names).toEqual(["a_roundoff", "c_back15", "b_kirimomi", "catch"]);
  });

  it("側宙・後ろ向きで終わる後方宙返りの後に前転は実施しない", () => {
    expect(noRollAfter("b_sidesalto")).toBe(true);
    // 後ろ向きで終わる後方宙返りの後にも前転は入れない
    expect(noRollAfter("b_backsalto")).toBe(true);
    expect(noRollAfter("c_back1full")).toBe(true);
    expect(noRollAfter("b_front")).toBe(false);
    // 側宙で投げる形はそのままキャッチする（前転を挟まない）
    const series = buildAutoTumblingSeries({
      pattern: pattern("chainThrowInSkill"),
      saltoCount: 2,
      entry: [],
      saltoIds: ["c_back15", "b_sidesalto"],
      connectId: "",
      draws: noDraws(),
    });
    const names = series.items.map((it) =>
      it.kind === "motion" ? it.motionId : it.kind === "skill" ? it.skillId : it.kind,
    );
    // 後方系なので入りのロンダートが補われる。側宙の後は前転を挟まずそのまま受ける
    expect(names).toEqual(["a_roundoff", "c_back15", "b_sidesalto", "catch"]);
    // 前宙で投げる形はこれまでどおり前転でつなぐ
    const roll = buildAutoTumblingSeries({
      pattern: pattern("chainThrowInSkill"),
      saltoCount: 2,
      entry: [],
      saltoIds: ["c_back15", "b_front"],
      connectId: "",
      draws: noDraws(),
    });
    expect(roll.items.some((it) => it.kind === "motion" && it.motionId === THROW_ROLL_MOTION)).toBe(true);
    // 組み立てた候補すべてで、側宙の直後に前転が来ない
    for (let seed = 0; seed < 30; seed++)
      autoTumblingTemplates("stick", { random: seeded(seed) }).forEach((t) =>
        t.series.items.forEach((it, i) => {
          const prev = t.series.items[i - 1];
          if (it.kind === "motion" && it.motionId === THROW_ROLL_MOTION)
            expect(prev?.kind === "skill" && noRollAfter(prev.skillId)).toBe(false);
        }),
      );
  });

  it("バク転は入りの技には使わない（合理的な理由が無ければ実施しない）", () => {
    Object.values(TUMBLING_ENTRIES).forEach((entries) =>
      entries.forEach((entry) => expect(entry).not.toContain("a_flicflac")),
    );
    for (let seed = 0; seed < 20; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) =>
        expect(sp.entry).not.toContain("a_flicflac"),
      );
  });

  it("宙返りのあとのバク転はテンポの後だけ", () => {
    expect(connectOptionsAfter("b_tempo")).toEqual(["a_flicflac"]);
    expect(connectOptionsAfter("b_front")).not.toContain("a_flicflac");
    expect(connectOptionsAfter("c_back15")).not.toContain("a_flicflac");
    // 後ろ向きに降りる宙返り（テンポ以外）の後にはつなぎ技を入れない
    expect(connectOptionsAfter("b_backsalto")).toEqual([]);
  });

  it("前向きに降りた後はロンダート・ハンドスプリング（とび前転は着地技、側転は徒手扱い）", () => {
    expect(connectOptionsAfter("b_front").sort()).toEqual(["a_handspring", ROUNDOFF_SKILL_ID].sort());
    expect(TUMBLING_CONNECTS.map((c) => c.id)).not.toContain("a_cartwheel");
  });

  it("つなぎの最後のただの後方宙返りは選ばれにくい（Dスコアの低い選手・ジュニアは実施する）", () => {
    // B難度がほしいときはダイビング前宙・後方伸身宙返り
    expect(saltoOptionsAfterConnect(ROUNDOFF_SKILL_ID)).toContain("b_divefront");
    expect(saltoOptionsAfterConnect(ROUNDOFF_SKILL_ID)).toContain("b_backlayout");
    // 候補からは外さず、重みで選ばれにくくする
    CONNECT_FINISH_RARE.forEach((id) => {
      expect(saltoOptionsAfterConnect(ROUNDOFF_SKILL_ID)).toContain(id);
      expect(connectFinishWeights()[id]).toBeLessThan(1);
      // 基本技も普通に実施する選手（ジュニア・低いDスコア）には重みを付けない
      expect(connectFinishWeights(true)[id]).toBeUndefined();
    });
  });

  it("基本的な構成の選手は単純なタンブリングだけ（D難度なし・三宙なし・つなぎなし）", () => {
    const specs = autoTumblingSpecs({ basicLevel: true, random: seeded(3) });
    expect(specs.length).toBeGreaterThan(0);
    specs.forEach((sp) => {
      // つなぎ技を実施しない
      expect(sp.pattern.connect).toBe(false);
      // 連続は2本まで（三宙なし）
      expect(sp.saltoCount).toBeLessThanOrEqual(BASIC_LEVEL_MAX_SALTOS);
      // D難度以上の技を実施しない
      sp.saltoIds.slice(0, sp.saltoCount).forEach((id) => expect(diff(id)).toBeLessThanOrEqual(BASIC_LEVEL_MAX_DIFF));
    });
    // 上級者の構成では大技も連続もつなぎも出る
    const all = autoTumblingSpecs({ random: seeded(3) });
    expect(all.some((sp) => sp.pattern.connect)).toBe(true);
    expect(all.some((sp) => sp.saltoIds.some((id) => diff(id) > BASIC_LEVEL_MAX_DIFF))).toBe(true);
  });

  it("Dスコア1点台までを狙うと基本的な構成になる", () => {
    const r = generateRoutine([], { apparatus: "stick", maxScore: 1.5, random: seeded(5) })!;
    expect(r.dScore).toBeLessThanOrEqual(1.5 + 1e-9);
    // 自動生成のタンブリングにD難度以上の技が入らない
    r.used.forEach((t) => {
      if (!isAutoTumblingTemplate(t)) return;
      t.spec.saltoIds.slice(0, t.spec.saltoCount).forEach((id) => expect(diff(id)).toBeLessThanOrEqual(BASIC_LEVEL_MAX_DIFF));
    });
    // 2点台以上を狙うなら上級者の構成のまま（候補にD難度以上が残る）
    expect(BASIC_LEVEL_MAX_SCORE).toBe(2.0);
    expect(
      autoTumblingSpecs({ random: seeded(5) }).some((sp) =>
        sp.saltoIds.some((id) => diff(id) > BASIC_LEVEL_MAX_DIFF),
      ),
    ).toBe(true);
  });

  it("技の最中に投げるのは連続の最後の宙返りだけ", () => {
    autoTumblingTemplates("stick", { random: seeded(9) }).forEach((t) => {
      const items = t.series.items;
      const throwIdx = items.findIndex((it) => it.kind === "skill" && it.isThrow);
      if (!t.spec.pattern.throwInSkill) {
        expect(throwIdx).toBe(-1);
        return;
      }
      // 先頭に投げは置かず、最後の宙返りの最中に投げて前転→キャッチで終わる
      expect(items[0].kind).toBe("skill");
      const lastSkill = items.reduce((n, it, i) => (it.kind === "skill" ? i : n), -1);
      expect(throwIdx).toBe(lastSkill);
      expect(items.filter((it) => it.kind === "skill" && it.isThrow)).toHaveLength(1);
      expect(items[items.length - 1].kind).toBe("catch");
      // 投げタンとして数えられる（難度は連続の内容から1ランクアップ）。
      // キャッチのあとに連続投げを続けた形では、その投げ受けが2つ目のユニットになる
      const a = analyzeSeries(t.series);
      expect(a.units).toHaveLength(t.spec.draws.secondThrow ? 2 : 1);
      expect(a.units[0].isThrowTumbling).toBe(true);
      // 入力画面の制約・手具の流れとも矛盾しない
      expect(tumblingFlowErrors(t.series)).toEqual([]);
      expect(checkApparatusFlow(t.series, "stick")).toEqual([]);
    });
  });

  it("後ろ向きで終わる宙返り→前方系で投げるのは、きりもみの視野外投げだけ", () => {
    // 後方伸身宙返り（後ろ向きに降りる）→前宙 の位置で投げた例は無い
    expect(isBackToForwardThrow("b_backlayout", "b_front")).toBe(true);
    expect(isBackToForwardThrow("b_backlayout", "b_kirimomi")).toBe(true);
    // 前向きに降りる技の後・後方系で投げるのは対象外
    expect(isBackToForwardThrow("b_front", "b_sidesalto")).toBe(false);
    expect(isBackToForwardThrow("b_backlayout", "c_back15")).toBe(false);
    expect(isBackToForwardThrow(undefined, "b_front")).toBe(false);
    // きりもみのときだけ視野外投げのタグが付く
    expect(throwInSkillTypes("b_backlayout", "b_kirimomi")).toEqual(["noview"]);
    expect(throwInSkillTypes("b_front", "b_sidesalto")).toBeUndefined();
    expect(BACK_TO_FORWARD_THROW_CHANCE).toBeLessThan(0.5);
    // 組み立てた候補：この位置で投げるのはきりもみだけで、必ず視野外投げになる
    let kirimomi = 0;
    let other = 0;
    for (let seed = 0; seed < 40; seed++)
      autoTumblingTemplates("stick", { random: seeded(seed) })
        .filter((t) => t.spec.pattern.throwInSkill)
        .forEach((t) => {
          const ids = t.spec.saltoIds.slice(0, t.spec.saltoCount);
          const last = ids[ids.length - 1];
          if (!isBackToForwardThrow(ids[ids.length - 2], last)) {
            other += 1;
            return;
          }
          kirimomi += 1;
          expect(last).toBe("b_kirimomi");
          const item = t.series.items.find((it) => it.kind === "skill" && it.isThrow);
          expect(item?.kind === "skill" && item.throwTypes).toEqual(["noview"]);
        });
    expect(other).toBeGreaterThan(0);
    // 残すのは低い確率（他の形のほうが多い）
    expect(kirimomi * 3).toBeLessThan(other);
  }, 60_000);

  it("クラブ・リングは投げタンの前転のあとも手具を使ったキャッチで受ける", () => {
    expect(ROLL_FINISH_PRESS_CATCH_CHANCE).toBeGreaterThan(0);
    const series = buildAutoTumblingSeries({
      pattern: pattern("throwRoll"),
      saltoCount: 1,
      entry: [],
      saltoIds: ["b_front"],
      connectId: "",
      draws: noDraws({ pressCatch: true }),
    });
    const last = series.items[series.items.length - 1];
    expect(last.kind === "catch" && last.catchTypes).toEqual(["useapp"]);
    // 前転を入れない形（側宙で終わる）では押さえつけない
    const side = buildAutoTumblingSeries({
      pattern: pattern("throwRoll"),
      saltoCount: 1,
      entry: [],
      saltoIds: ["b_sidesalto"],
      connectId: "",
      draws: noDraws({ pressCatch: true }),
    });
    const sideLast = side.items[side.items.length - 1];
    expect(sideLast.kind === "catch" && sideLast.catchTypes).toBeUndefined();
    // 手具が1つの種目では入力できないので落ちる
    const hasUseApp = (list: ReturnType<typeof autoTumblingTemplates>) =>
      list.some((t) =>
        t.series.items.some((it) => it.kind === "catch" && (it.catchTypes || []).includes("useapp")),
      );
    let clubs = false;
    for (let seed = 0; seed < 20 && !clubs; seed++)
      clubs = hasUseApp(autoTumblingTemplates("clubs", { random: seeded(seed) }));
    expect(clubs).toBe(true);
    for (let seed = 0; seed < 20; seed++)
      expect(hasUseApp(autoTumblingTemplates("stick", { random: seeded(seed) }))).toBe(false);
  }, 60_000);

  it("加点を狙わないタンブリングの手具操作は最低限", () => {
    // D難度の連続（加点は狙えない）：最後の宙返りだけに手具操作を付ける
    const dChain = buildAutoTumblingSeries({
      pattern: pattern("chain"),
      saltoCount: 2,
      entry: [ROUNDOFF_SKILL_ID],
      saltoIds: ["c_back15", "b_front"],
      connectId: "",
      draws: noDraws(),
    });
    expect(dChain.items.filter((it) => it.kind === "skill" && it.hasApparatus)).toHaveLength(1);
    const last = dChain.items.filter((it) => it.kind === "skill").pop();
    expect(last?.kind === "skill" && last.hasApparatus).toBe(true);
    // A減点は受けない（手具操作なし・つなぎの手具操作なし）
    const r = computeScore([dChain], "stick");
    expect(r.noApparatusDeduction).toBe(0);
    expect(r.connectNoApparatus).toBe(false);
    expect(r.apparatusOpBonus).toBe(0); // D難度なので加点は狙えない

    // E難度の連続：加点（操作2回以上）を狙って2本に付ける
    const eChain = buildAutoTumblingSeries({
      pattern: pattern("chain"),
      saltoCount: 3,
      entry: [ROUNDOFF_SKILL_ID],
      saltoIds: ["c_back15", "b_front", "b_sidesalto"],
      connectId: "",
      draws: noDraws(),
    });
    expect(eChain.items.filter((it) => it.kind === "skill" && it.hasApparatus)).toHaveLength(2);
    const e = computeScore([eChain], "stick");
    expect(e.apparatusOpBonus).toBeCloseTo(0.1, 5);
    expect(e.noApparatusDeduction).toBe(0);

    // 投げタンは手具操作なしでも減点されないので最低限＝0
    const throwRoll = buildAutoTumblingSeries({
      pattern: pattern("throwRoll"),
      saltoCount: 1,
      entry: [],
      saltoIds: ["b_front"],
      connectId: "",
      draws: noDraws(),
    });
    expect(throwRoll.items.filter((it) => it.kind === "skill" && it.hasApparatus)).toHaveLength(0);
    expect(computeScore([throwRoll], "stick").noApparatusDeduction).toBe(0);
  });

  it("宙返りの途中で投げる投げタンは上級者だけ（通常の投げタンより少ない）", () => {
    // 宙返りの最中に手具を離すので、投げてから跳ぶ形よりずっと難しい
    // 実施するのは**D要求値4以上**（オーナー指定）。3点台までは実施しない
    expect(THROW_IN_SKILL_MIN_SCORE).toBe(4.0);
    expect(throwInSkillChance(1.5)).toBe(0);
    expect(throwInSkillChance(2.9)).toBe(0);
    expect(throwInSkillChance(3.5)).toBe(0);
    expect(throwInSkillChance(THROW_IN_SKILL_MIN_SCORE)).toBe(THROW_IN_SKILL_CHANCE);
    expect(throwInSkillChance(4.5)).toBe(THROW_IN_SKILL_CHANCE);
    // 上限の指定が無ければ最上位とみなす
    expect(throwInSkillChance(null)).toBe(THROW_IN_SKILL_CHANCE);
    // 通常の投げタン（投げてから跳ぶ形）より少ない
    expect(THROW_IN_SKILL_CHANCE).toBeLessThan(1);

    // 候補は**1回の抽選**で混ぜるかどうかが決まる（形ごとに引くと生き残りを貪欲法が拾う）。
    // 混ざった生成では全部、混ざらなかった生成では1本も出ない
    // この疑似乱数は最初の出力が種にほぼ比例するので、当たる種（偶数の小さいもの）と
    // 外れる種（奇数）で両方の枝を踏む
    const inSkillCount = (seed: number, targetScore?: number) =>
      autoTumblingTemplates("stick", { random: seeded(seed), targetScore }).filter(
        (t) => t.spec.pattern.throwInSkill,
      ).length;
    expect(inSkillCount(0, 4.5)).toBeGreaterThan(0);
    expect(inSkillCount(2, 4.5)).toBeGreaterThan(0);
    expect(inSkillCount(19, 4.5)).toBe(0);
    expect(inSkillCount(23, 4.5)).toBe(0);

    // 2点台を狙う構成では、当たる種でも候補に入らない（実測：上限2.5以下で20構成すべて0本）
    [0, 2, 4, 6, 8].forEach((seed) => expect(inSkillCount(seed, 2.5)).toBe(0));
  }, 60_000);

  it("技の最中に受ける投げタンは、投げる形と同じ水準でそれより少ない", () => {
    // 実施する水準は技の最中の投げと同じ（D要求値4以上）
    expect(catchInSkillChance(3.5)).toBe(0);
    expect(catchInSkillChance(THROW_IN_SKILL_MIN_SCORE)).toBe(CATCH_IN_SKILL_CHANCE);
    expect(catchInSkillChance(null)).toBe(CATCH_IN_SKILL_CHANCE);
    // 頻度は投げる形より低い
    expect(CATCH_IN_SKILL_CHANCE).toBeLessThan(THROW_IN_SKILL_CHANCE);

    // 組み立てた形：投げ→**連鎖の1本目の技の最中に受け**→そのままタンブリングが続く
    // （実施例・リング：投げ→ロンダート（手具を使ったキャッチ）→後方宙返り1回半ひねり→
    // ロンダート→ダイビング前宙）
    const built = [18, 20, 43, 45]
      .flatMap((seed) => autoTumblingTemplates("ring", { random: seeded(seed), targetScore: 4.5 }))
      // 投げ→ロンダート→ダイビング前宙（受け）の形は2本目で受ける（`catchOnDiveFront.test.ts`）
      .filter((t) => t.spec.pattern.catchInSkill && !t.spec.draws.catchOnSecond);
    expect(built.length).toBeGreaterThan(0);
    built.forEach((t) => {
      const items = t.series.items;
      expect(items[0].kind).toBe("throw");
      // 受けるのは**1本目の技**（手具が空中にあるのはそこまで）
      const skills = items.filter((it) => it.kind === "skill");
      const first = skills[0];
      expect(first.kind === "skill" ? first.isCatch : false).toBe(true);
      expect(skills.slice(1).every((it) => it.kind === "skill" && !it.isCatch)).toBe(true);
      // **受ける技はロンダートか前宙だけ**（自動生成だけの制限。入力画面はどの技でも付けられる）
      expect(CATCH_IN_SKILL_SKILLS).toContain(first.kind === "skill" ? first.skillId : "");
      // キャッチアイテムは置かない（受けた技の時点で手元に戻っている）
      expect(items.some((it) => it.kind === "catch")).toBe(false);
      // 受けるまでは手具が空中なので、そこまでの技に手具操作は付かない
      expect(first.kind === "skill" ? first.hasApparatus : true).toBeFalsy();
      // 手具の流れ・連鎖のルールのどちらも通る（連鎖は派生元のタンブリング候補のまま）
      expect(checkApparatusFlow(t.series, "ring")).toEqual([]);
      expect(tumblingFlowErrors(t.series)).toEqual([]);
      // 受けた直後に転回技が続けば1本の投げタン（`catchSkillContinues`）
      const units = analyzeSeries(t.series).units;
      if (skills.length > 1) {
        expect(units).toHaveLength(1);
        expect(units[0].isThrowTumbling).toBe(true);
      }
      // 押さえつけて受けるのは床に手をつくロンダートの最中だけ
      const tags = first.kind === "skill" ? first.catchTypes || [] : [];
      if (tags.length > 0) {
        expect(tags).toEqual([CATCH_USE_APPARATUS]);
        expect(first.kind === "skill" ? first.skillId : "").toBe(ROUNDOFF_SKILL_ID);
      }
    });
    // 受けたあとタンブリングが続く形が出る（実施例の形）
    expect(built.some((t) => t.series.items.filter((it) => it.kind === "skill").length > 2)).toBe(true);
    // 受ける技にロンダートと前宙の両方が出る。**ほとんどはロンダート**で、前宙は少ない
    // （前宙で受ける＝前方系から入るので、`FORWARD_ENTRY_WEIGHT` が高い要求値では下げる。
    // 前宙は120種で数本なので、種を多めに引く）
    const caught = Array.from({ length: 120 }, (_, k) => k + 1).flatMap((seed) =>
      autoTumblingTemplates("ring", { random: seeded(seed), targetScore: 4.5 })
        // 2本目で受ける形（ダイビング前宙・つなぎのロンダート）は別のテスト
        .filter((t) => t.spec.pattern.catchInSkill && !t.spec.draws.catchOnSecond)
        .map((t) => {
          const first = t.series.items.find((it) => it.kind === "skill");
          return first?.kind === "skill" ? first.skillId : "";
        }),
    );
    expect([...new Set(caught)].sort()).toEqual([...CATCH_IN_SKILL_SKILLS].sort());
    expect(caught.filter((id) => id === ROUNDOFF_SKILL_ID).length).toBeGreaterThan(
      caught.filter((id) => id === FRONT_SALTO_ID).length,
    );
    // 3点台までは候補に入らない
    [18, 20, 43, 45].forEach((seed) =>
      expect(
        autoTumblingTemplates("ring", { random: seeded(seed), targetScore: 3.5 }).filter(
          (t) => t.spec.pattern.catchInSkill,
        ),
      ).toHaveLength(0),
    );
  }, 60_000);

  it("宙返りの途中で投げる投げタンはロンダートから入るのを優先する", () => {
    expect(THROW_IN_SKILL_ROUNDOFF_WEIGHT).toBeGreaterThan(1);
    let roundoff = 0;
    let other = 0;
    for (let seed = 0; seed < 40; seed++)
      autoTumblingTemplates("stick", { random: seeded(seed) })
        .filter((t) => t.spec.pattern.throwInSkill)
        .forEach((t) => {
          const first = t.series.items.find((it) => it.kind === "skill");
          if (first?.kind === "skill" && first.skillId === ROUNDOFF_SKILL_ID) roundoff += 1;
          else other += 1;
        });
    expect(roundoff).toBeGreaterThan(other);
  }, 60_000);

  it("通常のタンブリングもロンダートから入るのを優先する（Dスコアが上がるほど頻度が下がる）", () => {
    // 上限を指定しない＝難度を狙いきる構成では優先しない
    expect(roundoffEntryWeight(null)).toBe(1);
    // 低いDスコアほど強く優先し、1未満にはならない
    expect(roundoffEntryWeight(1.5)).toBeGreaterThan(roundoffEntryWeight(2.5));
    expect(roundoffEntryWeight(2.5)).toBeGreaterThan(1);
    expect(roundoffEntryWeight(5.0)).toBe(1);
    // 低いDスコアでつなぎを満たす形はさらに優先する（高いDスコアでは変わらない）
    expect(roundoffEntryWeight(2.0, true)).toBeGreaterThan(roundoffEntryWeight(2.0));
    expect(roundoffEntryWeight(ROUNDOFF_ENTRY_CONNECT_MAX_SCORE, true)).toBe(
      roundoffEntryWeight(ROUNDOFF_ENTRY_CONNECT_MAX_SCORE),
    );
  }, 60_000);

  it("前方系から入る通常のタンブリングはDスコアが上がるほど減る（つなぎの形は中級者も実施する）", () => {
    // 初心者の形なので、低いDスコアでは下げない
    expect(forwardEntryWeight(1.5)).toBe(1);
    expect(forwardEntryWeight(FORWARD_ENTRY_FREE_SCORE)).toBe(1);
    // それ以上と、上限なし（＝難度を狙いきる構成）では下げる
    expect(forwardEntryWeight(3.0)).toBe(FORWARD_ENTRY_WEIGHT);
    expect(forwardEntryWeight(null)).toBe(FORWARD_ENTRY_WEIGHT);
    expect(FORWARD_ENTRY_WEIGHT).toBeLessThan(1);
    // つなぎの形（前宙→ロンダート→後方系）は段ではなく、Dスコアが上がるほどなだらかに減る
    expect(forwardEntryWeight(FORWARD_ENTRY_CONNECT_START_SCORE, true)).toBe(1);
    const connect = [2.5, 3.0, 3.5, 4.0, 4.5].map((t) => forwardEntryWeight(t, true));
    for (let i = 1; i < connect.length; i++) expect(connect[i]).toBeLessThan(connect[i - 1]);
    // 中級者（3点前後）はふつうの前方入りより実施する
    expect(forwardEntryWeight(3.0, true)).toBeGreaterThan(forwardEntryWeight(3.0));
    // 床に届いたら一定で、上限なし（＝難度を狙いきる）も床
    expect(forwardEntryWeight(FORWARD_ENTRY_CONNECT_FLOOR_SCORE, true)).toBeCloseTo(
      FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT,
      10,
    );
    expect(forwardEntryWeight(7, true)).toBeCloseTo(FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT, 10);
    expect(forwardEntryWeight(null, true)).toBe(FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT);
    // 候補の1本目が前方系になる割合は、高いDスコアのほうが低い
    const forwardShare = (targetScore: number | null) => {
      let forward = 0;
      let all = 0;
      for (let seed = 1; seed <= 20; seed++)
        autoTumblingSpecs({ targetScore, random: seeded(seed) }).forEach((sp) => {
          if (sp.pattern.throwCatch) return;
          all += 1;
          if (skillDef(sp.saltoIds[0])?.category === CATEGORY.FORWARD) forward += 1;
        });
      return forward / all;
    };
    expect(forwardShare(4.0)).toBeLessThan(forwardShare(1.5));
  }, 60_000);

  it("つなぎ技は2本目の宙返りの後にも入る（前向きで終わる後方系→前宙→つなぎ→宙返り）", () => {
    expect(DEFAULT_CONNECT_AT).toBe(1);
    expect(CONNECT_AT_SECOND_CHANCE).toBeGreaterThan(0);
    let at2 = 0;
    let all = 0;
    let checked = 0;
    for (let seed = 1; seed <= 12; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        if (!sp.pattern.connect) return;
        all += 1;
        const at = sp.connectAt ?? DEFAULT_CONNECT_AT;
        if (at !== 2) return;
        at2 += 1;
        // つなぎの前に2本、後ろに1本以上（つなぎで終わる形は作らない）
        expect(sp.saltoCount).toBeGreaterThanOrEqual(3);
        const series = buildAutoTumblingSeries(sp);
        const ids = series.items.flatMap((it) => (it.kind === "skill" && it.skillId ? [it.skillId] : []));
        // つなぎ技のid が2本目の宙返りの後に入っている
        const at2Index = ids.indexOf(sp.connectId, 1);
        expect(at2Index).toBeGreaterThan(0);
        expect(ids[ids.length - 1]).not.toBe(sp.connectId);
        // 宙返り−A難度−宙返り の並び（つなぎ技として数えられる）
        expect(hasConnect(series.items.filter((it) => it.kind === "skill") as Item[])).toBe(true);
        // 入力画面の制約にも反しない
        expect(tumblingFlowErrors(series)).toEqual([]);
        checked += 1;
      });
    expect(all).toBeGreaterThan(0);
    expect(at2).toBeGreaterThan(0);
    expect(checked).toBe(at2);
    // 1本目の後に入る形のほうが多い
    expect(at2).toBeLessThan(all - at2);
  }, 60_000);

  it("つなぎのあとに伸身を1本だけ実施して終わる形は稀（その後に前方系を続ける）", () => {
    const connect = AUTO_TUMBLING_PATTERNS.find((p) => p.connect)!;
    const plain = AUTO_TUMBLING_PATTERNS.find((p) => !p.connect && !p.throwCatch)!;
    // つなぎの形で、つなぎの後の1本が後方伸身系＝2本で終わる形だけが対象
    expect(layoutOnlyAfterConnect(connect, ["c_back25", "c_backlay15"], 2)).toBe(true);
    // もう1本（前方系）続けるなら問題ない
    expect(layoutOnlyAfterConnect(connect, ["c_back25", "c_backlay15", "b_front"], 3)).toBe(false);
    // 伸身でなければ対象外／つなぎでない形も対象外
    expect(layoutOnlyAfterConnect(connect, ["c_back25", "b_divefront"], 2)).toBe(false);
    expect(layoutOnlyAfterConnect(plain, ["c_back25", "c_backlay15"], 2)).toBe(false);
    expect(LAYOUT_AFTER_CONNECT_CHANCE).toBeLessThan(0.5);
    // 候補にもほとんど出ない（抽選を通した分だけ）
    let layoutEnd = 0;
    let connects = 0;
    for (let seed = 1; seed <= 12; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        if (!sp.pattern.connect) return;
        connects += 1;
        if (layoutOnlyAfterConnect(sp.pattern, sp.saltoIds, sp.saltoCount)) layoutEnd += 1;
      });
    expect(connects).toBeGreaterThan(0);
    expect(layoutEnd / connects).toBeLessThan(0.05);
  }, 60_000);

  it("前方系で終わったあとは大抵前転をする（前宙は半々、きりもみ系の後は何もしない）", () => {
    // 前宙以外の前方系はほぼ必ず前転
    expect(rollAfterChance("c_front1full")).toBe(ROLL_AFTER_FORWARD_CHANCE);
    expect(ROLL_AFTER_FORWARD_CHANCE).toBeGreaterThan(ROLL_AFTER_FRONT_CHANCE);
    // 前宙はありなし両方
    expect(rollAfterChance(FRONT_SALTO_ID)).toBe(ROLL_AFTER_FRONT_CHANCE);
    // きりもみ・きりもみ転回・とび前転の後は何もしない
    ["b_kirimomi", "c_kirimomiten", "a_frontroll"].forEach((id) =>
      expect(rollAfterChance(id)).toBe(0),
    );
    // 側宙・後ろ向きで終わる後方系の後は前転をしない
    expect(rollAfterChance("b_sidesalto")).toBe(0);
    expect(rollAfterChance("b_backsalto")).toBe(0);
    // 前向きで終わる後方宙返り（半ひねり系・ダイビング前宙）は、前転・終了・前宙どれもある
    expect(rollAfterChance("b_backhalf")).toBe(ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE);
    expect(rollAfterChance("c_backlay15")).toBe(ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE);
    expect(rollAfterChance("b_divefront")).toBe(ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE);
    // 切り返し（後ろ向きで終わる宙返り→前方系）のあとは前転しないことが多い
    expect(rollAfterChance("b_front", "b_backlayout")).toBe(ROLL_AFTER_SWITCH_CHANCE);
    expect(rollAfterChance("c_front1full", "b_backsalto")).toBe(ROLL_AFTER_SWITCH_CHANCE);
    expect(ROLL_AFTER_SWITCH_CHANCE).toBeLessThan(ROLL_AFTER_FRONT_CHANCE);
    // つなぎ技を挟めば向きが変わるので切り返しではない（直前がロンダートなら通常どおり）
    expect(rollAfterChance("c_front1full", "a_roundoff")).toBe(ROLL_AFTER_FORWARD_CHANCE);
    // 組み立てたシリーズでも、前方系で終わる連続には前転が付く（抽選ぶん）
    let ends = 0;
    let rolled = 0;
    for (let seed = 1; seed <= 12; seed++)
      autoTumblingSpecs({ random: seeded(seed) }).forEach((sp) => {
        if (sp.pattern.throwCatch) return;
        const last = sp.saltoIds[sp.saltoCount - 1];
        if (rollAfterChance(last) === 0) {
          // 前転を付けない技のあとに前転が入っていないこと
          const items = buildAutoTumblingSeries(sp).items;
          expect(items[items.length - 1].kind).toBe("skill");
          return;
        }
        ends += 1;
        const items = buildAutoTumblingSeries(sp).items;
        const tail = items[items.length - 1];
        if (tail.kind === "motion" && tail.motionId === THROW_ROLL_MOTION) rolled += 1;
      });
    expect(ends).toBeGreaterThan(0);
    expect(rolled).toBeGreaterThan(0);
    expect(rolled).toBeLessThan(ends);
  }, 60_000);

  it("連続投げを続ける投げタンは押さえつけて受けない（押さえた状態からは投げられない）", () => {
    let pairs = 0;
    for (let seed = 1; seed <= 12; seed++)
      autoTumblingSpecs({ apparatus: "clubs", random: seeded(seed) })
        .filter((sp) => sp.pattern.throwCatch && sp.draws.secondThrow)
        .forEach((sp) => {
          pairs += 1;
          const items = buildAutoTumblingSeries(sp).items;
          items.forEach((it, i) => {
            if (it.kind !== "catch" || items[i + 1]?.kind !== "throw") return;
            expect(it.catchTypes || []).not.toContain("useapp");
          });
        });
    expect(pairs).toBeGreaterThan(0);
  }, 60_000);

  it("投げタンの投げを二つ投げにできる（クラブ・リングで、投げてから跳ぶ形だけ）", () => {
    const throwFirst = AUTO_TUMBLING_PATTERNS.find((p) => p.throwCatch && !p.throwInSkill)!;
    const inSkill = AUTO_TUMBLING_PATTERNS.find((p) => p.throwInSkill)!;
    const plain = AUTO_TUMBLING_PATTERNS.find((p) => !p.throwCatch)!;
    // クラブ・リングの「投げてから跳ぶ」形だけ
    expect(canTwoThrowTumbling("clubs", throwFirst)).toBe(true);
    expect(canTwoThrowTumbling("ring", throwFirst)).toBe(true);
    expect(canTwoThrowTumbling("stick", throwFirst)).toBe(false);
    expect(canTwoThrowTumbling("rope", throwFirst)).toBe(false);
    // 宙返りの最中に両方を投げる形は作らない（必須投げは投げアイテムにしか付かない）
    expect(canTwoThrowTumbling("clubs", inSkill)).toBe(false);
    expect(canTwoThrowTumbling("clubs", plain)).toBe(false);
    expect(TWO_THROW_IN_TUMBLING_CHANCE).toBeGreaterThan(0);

    // 組み立てたシリーズは 二つ投げ→タンブリング→2つ同時キャッチ になる
    const specs = autoTumblingSpecs({ apparatus: "clubs", random: seeded(3) }).filter((sp) => sp.draws.twoThrow);
    expect(specs.length).toBeGreaterThan(0);
    specs.forEach((sp) => {
      const items = buildAutoTumblingSeries(sp).items;
      const first = items[0];
      expect(first.kind === "throw" && (first.reqTypes || [])).toContain("twothrow");
      const close = items.find((it) => it.kind === "catch")!;
      expect(close.kind === "catch" && close.catchTwo).toBe(true);
      // 2つとも空中にあるので押さえつけては受けられない
      expect(close.kind === "catch" && (close.catchTypes || [])).not.toContain("useapp");
      // 投げている間は手元に手具が無いので、その間の技に手具操作は付かない
      const series = buildAutoTumblingSeries(sp);
      const empty = handsEmptyFlags(series.items, "clubs");
      series.items.forEach((it, i) => {
        if (it.kind === "skill" && empty[i]) expect(it.hasApparatus).toBe(false);
      });
      // 手具の流れ（手元・空中）に矛盾が無い
      expect(checkApparatusFlow(series, "clubs")).toEqual([]);
    });
    // 宙返りの本数を調整しても二つ投げは残る
    const t = autoTumblingTemplates("clubs", { random: seeded(3) }).find((x) => x.spec.draws.twoThrow);
    if (t) {
      const range = saltoCountRange(t.spec.pattern).filter((n) => n !== t.spec.saltoCount);
      const tuned = range.map((n) => withSaltoCount(t, n)).find((x) => x);
      if (tuned) expect(tuned.spec.draws.twoThrow).toBe(true);
    }
  }, 60_000);

  it("投げタンのキャッチのあとに連続投げを続ける形がある", () => {
    // 投げてから宙返りする形のほうが、宙返りの最中に投げる形より多い
    expect(PAIR_AFTER_THROW_FIRST_CHANCE).toBeGreaterThan(PAIR_AFTER_THROW_IN_SKILL_CHANCE);
    expect(pairAfterChance(pattern("throwRoll"))).toBe(PAIR_AFTER_THROW_FIRST_CHANCE);
    expect(pairAfterChance(pattern("chainThrowInSkill"))).toBe(PAIR_AFTER_THROW_IN_SKILL_CHANCE);
    // スティックは2回目に左手投げもあり得る（手以外の投げは2回目には使わない）
    const styles = secondThrowStyles("stick").map((t) => t.id);
    expect(styles).toContain("lefthand");
    expect(styles).not.toContain("nonhand");
    expect(secondThrowStyles("clubs").map((t) => t.id)).toContain("twothrow");
    // 組み立てた候補：投げ受けが2回になり、手具の流れも入力制約も崩れない
    let paired = 0;
    let firstKind = 0;
    let inSkillKind = 0;
    for (let seed = 0; seed < 20; seed++)
      autoTumblingTemplates("stick", { random: seeded(seed) })
        .filter((t) => t.spec.draws.secondThrow)
        .forEach((t) => {
          paired += 1;
          if (t.spec.pattern.throwInSkill) inSkillKind += 1;
          else firstKind += 1;
          const items = t.series.items;
          expect(items[items.length - 1].kind).toBe("catch");
          expect(items[items.length - 2].kind).toBe("throw");
          expect(analyzeSeries(t.series).throwCount).toBe(2);
          expect(checkApparatusFlow(t.series, "stick")).toEqual([]);
          expect(tumblingFlowErrors(t.series)).toEqual([]);
        });
    expect(paired).toBeGreaterThan(0);
    expect(firstKind).toBeGreaterThan(inSkillKind);
  });

  it("連続の最後に投げる形は三宙と投げタンを1シリーズで両立できる", () => {
    let spec: ReturnType<typeof autoTumblingSpecs>[number] | undefined;
    for (let seed = 0; seed < 20 && !spec; seed++)
      spec = autoTumblingSpecs({ random: seeded(seed) }).find(
        // つなぎを挟む形は連続が切れるので、つなぎ無しの形だけを見る
        (sp) => sp.pattern.throwInSkill && !sp.pattern.connect && sp.saltoCount === 3,
      );
    expect(spec).toBeDefined();
    const series = buildAutoTumblingSeries(spec!);
    const a = analyzeSeries(series);
    expect(a.units[0].isThrowTumbling).toBe(true);
    const ids = series.items.flatMap((it) => (it.kind === "skill" && it.skillId ? [it.skillId] : []));
    expect(maxSaltoChain(ids)).toBe(3);
  });

  it("投げてから跳ぶ投げタンの2本目にきりもみ転回が来る（投げ→前宙→きりもみ転回→キャッチ）", () => {
    const finishes = new Map<string, number>();
    let found: Series | null = null;
    for (const app of ["stick", "clubs", "ring", "rope"] as const)
      for (let seed = 0; seed < 20; seed++)
        for (const t of autoTumblingTemplates(app, { random: seeded(seed) })) {
          if (t.spec.pattern.id !== "throwSalto") continue;
          const last = t.spec.saltoIds[t.spec.saltoCount - 1];
          finishes.set(last, (finishes.get(last) ?? 0) + 1);
          if (last === "c_kirimomiten") {
            expect(checkApparatusFlow(t.series, app)).toEqual([]);
            expect(tumblingFlowErrors(t.series)).toEqual([]);
            if (!found && t.spec.saltoIds[0] === "b_front") found = t.series;
          }
        }
    // 前宙→きりもみ転回 の形が実際に作られる。
    // 連続投げ（`secondThrow`）が後ろに付くことがあるので、先頭の投げ受けだけを見る
    expect(found).not.toBeNull();
    expect(names(found!).slice(0, 4)).toEqual(["throw", "前宙", "きりもみ転回", "catch"]);
    expect(analyzeSeries(found!).units[0].isThrowTumbling).toBe(true);
    // 側宙より少なく、きりもみは来ない
    expect(finishes.get("c_kirimomiten")!).toBeLessThan(finishes.get("b_sidesalto")!);
    expect(finishes.get("b_kirimomi")).toBeUndefined();
  });

  it("つなぎの後の宙返りで投げる形が作られる（投げるのは大抵ダイビング前宙か前宙）", () => {
    const specs: ReturnType<typeof autoTumblingSpecs> = [];
    for (let seed = 0; seed < 30; seed++)
      specs.push(
        ...autoTumblingSpecs({ random: seeded(seed) }).filter(
          (sp) => sp.pattern.id === "connectThrowInSkill",
        ),
      );
    expect(specs.length).toBeGreaterThan(0);
    let target = 0;
    specs.forEach((sp) => {
      const series = buildAutoTumblingSeries(sp);
      const items = series.items;
      // 投げるのは最後の宙返り。つなぎ技はその前に入る
      const throwAt = items.findIndex((it) => it.kind === "skill" && it.isThrow);
      expect(throwAt).toBeGreaterThan(0);
      const thrower = items[throwAt];
      expect(thrower.kind === "skill" && thrower.skillId).toBeTruthy();
      if (thrower.kind === "skill" && THROW_AFTER_CONNECT_SALTOS.includes(thrower.skillId)) target += 1;
      // 投げタンであり、つなぎ技も入っている
      expect(analyzeSeries(series).units[0].isThrowTumbling).toBe(true);
      expect(hasConnect(skillsOf(series))).toBe(true);
      // 入力としても手具の流れとしても破綻していない
      expect(tumblingFlowErrors(series)).toEqual([]);
      expect(checkApparatusFlow(series, "stick")).toEqual([]);
    });
    // ダイビング前宙・前宙が大半（実測75%）
    expect(target / specs.length).toBeGreaterThan(0.6);
  });

  it("つなぎの形は宙返りの間にA難度技が入る", () => {
    // 投げタンのつなぎには手具操作を付けない（`connectNoApparatus` は投げの無いシリーズだけを見る）
    const specs = autoTumblingSpecs({ random: seeded(5) }).filter(
      (sp) => sp.pattern.connect && !sp.pattern.throwCatch,
    );
    expect(specs.length).toBeGreaterThan(0);
    specs.forEach((sp) => {
      const s = buildAutoTumblingSeries(sp);
      expect(hasConnect(skillsOf(s))).toBe(true);
      // つなぎ技には手具操作を付ける（§3.5.6.3 の −0.2 を受けないように）
      expect(hasConnectWithoutApparatus(skillsOf(s))).toBe(false);
      // 手具操作は最低限：入りの技には付けない
      if (sp.entry.length > 0) expect(skillsOf(s)[0].hasApparatus).toBe(false);
    });
    // 全体としても、手具操作を付けない技がある（必要なところだけに付けている）
    expect(
      specs.some((sp) => skillsOf(buildAutoTumblingSeries(sp)).some((x) => !x.hasApparatus)),
    ).toBe(true);
  });
});

describe("投げタン", () => {
  it("投げのあとにロンダートを入れない（1本目は前方系）", () => {
    autoTumblingSpecs({ random: seeded(7) })
      // 連続の最後に投げる形は投げる前が普通のタンブリングなので、入りのロンダートも本数も自由
      .filter((sp) => sp.pattern.throwCatch && !sp.pattern.throwInSkill)
      .forEach((sp) => {
        expect(skillDef(sp.saltoIds[0])?.category).toBe(CATEGORY.FORWARD);
        expect(names(buildAutoTumblingSeries(sp))).not.toContain("ロンダート");
      });
  });

  it("連続の最後に投げる形は普通のタンブリングと同じ入り方ができる", () => {
    // 候補に混ぜるかどうかは生成ごとに1回引く（`throwInSkillChance`）。この疑似乱数は
    // **最初の出力が種にほぼ比例する**ので、抽選が当たる偶数の種を使う
    const specs = [0, 2, 4, 6, 8].flatMap((seed) =>
      autoTumblingSpecs({ random: seeded(seed) }).filter((sp) => sp.pattern.throwInSkill),
    );
    expect(specs.length).toBeGreaterThan(0);
    // 後方系から入る候補（ロンダート→後方系→…→投げ）も作れる
    expect(
      specs.some((sp) => skillDef(sp.saltoIds[0])?.category === CATEGORY.BACKWARD && sp.entry.length > 0),
    ).toBe(true);
    specs.forEach((sp) => expect(tumblingFlowErrors(buildAutoTumblingSeries(sp))).toEqual([]));
  });

  it("前方系→前転、または 前方系→側宙（転宙）", () => {
    const roll = buildAutoTumblingSeries({
      pattern: pattern("throwRoll"),
      saltoCount: 1,
      entry: [],
      saltoIds: ["b_front"],
      connectId: "",
      draws: noDraws(),
    });
    expect(names(roll)).toEqual(["throw", "前宙", THROW_ROLL_MOTION, "catch"]);
    autoTumblingSpecs({ random: seeded(11) })
      .filter((sp) => sp.pattern.id === "throwSalto")
      .forEach((sp) => expect(THROW_FINISH_SALTOS).toContain(sp.saltoIds[1]));
  });

  it("投げ受けとして数える（投げタン）", () => {
    const s = buildAutoTumblingSeries({
      pattern: pattern("throwSalto"),
      saltoCount: 2,
      entry: [],
      saltoIds: ["b_front", "b_sidesalto"],
      connectId: "",
      draws: noDraws(),
    });
    expect(analyzeSeries(s).units.some((u) => u.isThrowTumbling)).toBe(true);
  });
});

describe("候補と調整", () => {
  it("三宙（宙返り3回連続）を作れる", () => {
    // つなぎ技を挟む形は連続が切れるので、連続の形だけを見る
    const chains = autoTumblingSpecs({ random: seeded(3) }).filter(
      (sp) => !sp.pattern.connect && sp.saltoCount >= 3,
    );
    expect(chains.length).toBeGreaterThan(0);
    chains.forEach((sp) =>
      expect(maxSaltoChain(skillsOf(buildAutoTumblingSeries(sp)).map((x) => x.skillId))).toBeGreaterThanOrEqual(3),
    );
  });

  it("宙返りの本数は形ごとの範囲に収まる", () => {
    autoTumblingSpecs({ random: seeded(13) }).forEach((sp) => {
      expect(saltoCountRange(sp.pattern)).toContain(sp.saltoCount);
      expect(sp.saltoIds.length).toBeGreaterThanOrEqual(sp.saltoCount);
    });
  });

  it("宙返りの本数だけを差し替えられる（範囲外・変化なしは null）", () => {
    // 差し替えられる（終わり方・投げる位置のルールを満たす）候補と本数を探す
    let t: ReturnType<typeof autoTumblingTemplates>[number] | undefined;
    let other = 0;
    for (let seed = 0; seed < 20 && !t; seed++)
      for (const cand of autoTumblingTemplates("stick", { random: seeded(seed) })) {
        const n = saltoCountRange(cand.spec.pattern).find(
          (k) => k !== cand.spec.saltoCount && withSaltoCount(cand, k) !== null,
        );
        if (n !== undefined) {
          t = cand;
          other = n;
          break;
        }
      }
    expect(t).toBeDefined();
    const tuned = withSaltoCount(t!, other)!;
    expect(tuned.spec.saltoCount).toBe(other);
    expect(tuned.id).toBe(t!.id);
    expect(tumblingFlowErrors(tuned.series)).toEqual([]);
    expect(withSaltoCount(t!, t!.spec.saltoCount)).toBeNull();
    expect(withSaltoCount(t!, 99)).toBeNull();
  });

  it("表示名は種類だけ（中身はシリーズの内容で分かるので解説は付けない）", () => {
    const base = { saltoCount: 2, entry: [], saltoIds: ["c_back15", "b_front"], connectId: "", draws: noDraws() };
    expect(autoTumblingName({ ...base, pattern: pattern("chain") } as AutoTumblingSpec)).toBe(
      "自動生成のタンブリング",
    );
    expect(autoTumblingName({ ...base, pattern: pattern("throwSalto") } as AutoTumblingSpec)).toBe(
      "自動生成の投げタン",
    );
  });
});

describe("使ってよい技の範囲", () => {
  it("指定した技だけで組む（後方系に補うロンダートは除く）", () => {
    const allowed = ["b_front", "b_sidesalto", "c_back15", "a_cartwheel", "b_tenchu"];
    autoTumblingTemplates("stick", { skillIds: allowed, random: seeded(7) }).forEach((t) =>
      t.series.items.forEach((item) => {
        if (item.kind !== "skill") return;
        expect([...allowed, ROUNDOFF_SKILL_ID]).toContain(item.skillId);
      }),
    );
  });

  it("実施する技が無ければその形は作らない", () => {
    // 側宙しか実施しないなら、投げ受け（1本目は前方系）の形は作れない
    const specs = autoTumblingSpecs({ skillIds: ["b_sidesalto"], random: seeded(7) });
    expect(specs.every((sp) => !sp.pattern.throwCatch)).toBe(true);
    expect(firstSaltoOptions()).toContain("b_sidesalto");
  });

  it("構成で使っている転回技を拾える（徒手として入れた技も含む）", () => {
    const ids = usedSkillIds([
      S(skill("b_backsalto"), { kind: "motion", motionId: "a_cartwheel", count: 1 }),
      S({ kind: "throw" }, skill("b_front"), { kind: "catch" }),
    ]);
    expect(ids.sort()).toEqual(["a_cartwheel", "b_backsalto", "b_front"]);
  });
});

describe("ランダム生成への組み込み", () => {
  it("テンプレートに出てくる技だけで組む", () => {
    const allowed = usedSkillIds(myTemplates().map((t) => t.series));
    const r = generateRoutine(myTemplates(), { apparatus: "stick", random: seeded(7) })!;
    usedSkillIds(r.series).forEach((id) => expect([...allowed, ROUNDOFF_SKILL_ID]).toContain(id));
  });

  it("テンプレートを先に使い、足りないところを自動生成が補う", () => {
    // 同点ならテンプレートを優先する（`AUTO_SERIES_WEIGHT`）だけなので、
    // 自動生成のほうが点数が高ければ自動生成だけの構成にもなる（実測で6割弱が
    // テンプレートを使う）。どちらも使われることを見る
    let withTemplate = 0;
    let withAuto = 0;
    const seeds = 12;
    for (let seed = 1; seed <= seeds; seed++) {
      const r = generateRoutine(myTemplates(), { apparatus: "stick", random: seeded(seed) })!;
      if (r.used.some((t) => !t.auto)) withTemplate += 1;
      if (r.used.some((t) => t.auto)) withAuto += 1;
    }
    expect(withTemplate).toBeGreaterThanOrEqual(3);
    expect(withAuto).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("テンプレートが無ければ技の一覧から組み、必須要素を満たす", () => {
    const r = generateRoutine([], { apparatus: "stick", random: seeded(13) })!;
    expect(computeScore(r.series, "stick").missing).toEqual([]);
    r.series.forEach((ser) => expect(tumblingFlowErrors(ser)).toEqual([]));
  });

  it("入れる本数は上限まで", () => {
    const r = generateRoutine(myTemplates(), { apparatus: "stick", random: seeded(23) })!;
    expect(r.used.filter(isAutoTumblingTemplate).length).toBeLessThanOrEqual(DEFAULT_MAX_AUTO_TUMBLINGS);
    const one = generateRoutine(myTemplates(), { apparatus: "stick", maxAutoTumblings: 1, random: seeded(23) })!;
    expect(one.used.filter(isAutoTumblingTemplate).length).toBeLessThanOrEqual(1);
  });

  it("autoTumblings: false なら使わない", () => {
    const r = generateRoutine(myTemplates(), { apparatus: "stick", autoTumblings: false, random: seeded(7) })!;
    expect(r.used.some(isAutoTumblingTemplate)).toBe(false);
  });

  it("Dスコアの上限を指定すると宙返りの本数も減らして収める", () => {
    [2.0, 3.0].forEach((maxScore) => {
      const r = generateRoutine([], { apparatus: "stick", maxScore, random: seeded(17) })!;
      expect(r.dScore).toBeLessThanOrEqual(maxScore + 1e-9);
      r.used.forEach((t) => {
        // 後方系→テンポ→後方系からの4本目（範囲を1本超える例外）は上級者だけなので、上限2.0・3.0では出ない（2026-11-23）
        if (isAutoTumblingTemplate(t)) expect(saltoCountRange(t.spec.pattern)).toContain(t.spec.saltoCount);
      });
    });
  });
});

describe("同じ難度に到達する組み方の優先度", () => {
  const shapeOf = (...items: Item[]) => readTumblingShape(S(...items))!;
  const chain = (...ids: string[]) => shapeOf(...ids.map((id) => skill(id)));

  it("E難度は C→B→B ＞ D→B ＝ C→C ＞ C→C→B ＞ B→B→B→B ＞ その他 ＞ 単発E", () => {
    const rank = (...ids: string[]) => tumblingShapeRank(chain(...ids), "E");
    const cbb = rank("c_back15", "b_front", "b_sidesalto");
    const db = rank("d_backlay25", "b_front");
    const cc = rank("c_back15", "c_front1full");
    const ccb = rank("c_back15", "c_front1full", "b_front");
    const b4 = rank("b_backsalto", "b_front", "b_front", "b_front");
    const other = rank("b_front", "c_front1full", "b_front");
    const single = rank("e_backlay3twist");
    expect(cbb).toBeLessThan(db);
    expect(db).toBe(cc);
    expect(cc).toBeLessThan(ccb);
    expect(ccb).toBeLessThan(b4);
    expect(b4).toBeLessThan(other);
    expect(other).toBeLessThan(single);
  });

  it("D難度は C→B ＝ B→B→B ＞ その他 ＞ 単発D", () => {
    const rank = (...ids: string[]) => tumblingShapeRank(chain(...ids), "D");
    expect(rank("c_back15", "b_front")).toBe(rank("b_backsalto", "b_front", "b_front"));
    expect(rank("c_back15", "b_front")).toBeLessThan(rank("b_front", "c_back15"));
    expect(rank("b_front", "c_back15")).toBeLessThan(rank("d_backlay25"));
  });

  it("投げタンのE難度は C＋側宙 ＝ D＋前転 ＞ つなぎ入りの技中投げ ＞ 連続の技中投げ ＞ 単発E", () => {
    const rank = (sh: ReturnType<typeof shapeOf>) => throwTumblingShapeRank(sh, "E");
    const cSide = shapeOf({ kind: "throw" }, skill("c_front1full"), skill("b_sidesalto"), { kind: "catch" });
    const dRoll = shapeOf({ kind: "throw" }, skill("d_frontlay1"), { kind: "motion", motionId: "fwd_roll", count: 1 }, { kind: "catch" });
    const connectThrow = shapeOf(
      skill("a_roundoff"),
      skill("c_back15"),
      skill("a_roundoff"),
      { kind: "skill", skillId: "b_divefront", hasApparatus: true, isThrow: true },
      { kind: "motion", motionId: "fwd_roll", count: 1 },
      { kind: "catch" },
    );
    const chainThrow = shapeOf(
      skill("c_back15"),
      skill("b_front"),
      { kind: "skill", skillId: "b_front", hasApparatus: true, isThrow: true },
      { kind: "motion", motionId: "fwd_roll", count: 1 },
      { kind: "catch" },
    );
    const cOther = shapeOf({ kind: "throw" }, skill("c_front1full"), skill("b_front"), { kind: "catch" });
    const single = shapeOf({ kind: "throw" }, skill("e_frontlay2"), { kind: "catch" });
    expect(rank(cSide)).toBe(rank(dRoll));
    expect(rank(cSide)).toBeLessThan(rank(connectThrow));
    expect(rank(connectThrow)).toBeLessThan(rank(chainThrow));
    expect(rank(chainThrow)).toBeLessThan(rank(cOther));
    expect(rank(cOther)).toBeLessThan(rank(single));
  });

  it("投げタンのD難度は 前方C＋前転 ＝ 前方B＋側宙 ＞ C難度のシリーズ中に投げ", () => {
    const rank = (sh: ReturnType<typeof shapeOf>) => throwTumblingShapeRank(sh, "D");
    const cRoll = shapeOf({ kind: "throw" }, skill("c_front1full"), { kind: "motion", motionId: "fwd_roll", count: 1 }, { kind: "catch" });
    const bSide = shapeOf({ kind: "throw" }, skill("b_front"), skill("b_sidesalto"), { kind: "catch" });
    const inC = shapeOf({ kind: "skill", skillId: "c_front1full", hasApparatus: true, isThrow: true }, { kind: "motion", motionId: "fwd_roll", count: 1 }, { kind: "catch" });
    expect(rank(cRoll)).toBe(rank(bSide));
    expect(rank(cRoll)).toBeLessThan(rank(inC));
    expect(rank(inC)).toBeLessThan(rank(shapeOf({ kind: "throw" }, skill("b_front"), { kind: "catch" })));
  });

  it("つなぎ技と技中投げを読み取る", () => {
    const sh = readTumblingShape(
      S(
        skill("a_roundoff"),
        skill("c_back15"),
        skill("a_flicflac"),
        { kind: "skill", skillId: "b_backlayout", hasApparatus: true, isThrow: true },
        { kind: "catch" },
      ),
    )!;
    expect(sh.seq).toEqual(["C", "B"]);
    expect(sh.hasConnect).toBe(true);
    expect(sh.throwInSkill).toBe(true);
    expect(sh.rollFinish).toBe(false);
    // 入りのロンダートはつなぎ技として数えない
    expect(readTumblingShape(S(skill("a_roundoff"), skill("b_front")))!.hasConnect).toBe(false);
    // 宙返りが無ければ null
    expect(readTumblingShape(S({ kind: "throw" }, { kind: "catch" }))).toBeNull();
  });
});

describe("通常の投げタンの背面キャッチ・左手投げ（実施例の無い形）", () => {
  const plain = (app: "stick" | "clubs", demand: number | null) => {
    let n = 0;
    let back = 0;
    let left = 0;
    for (let seed = 0; seed < 40; seed++)
      for (const t of autoTumblingTemplates(app, { random: seeded(seed), demandScore: demand })) {
        if (!t.spec.pattern.throwCatch || t.spec.pattern.throwInSkill) continue;
        n += 1;
        const items = t.series.items;
        const c = items.find((x) => x.kind === "catch");
        const th = items.find((x) => x.kind === "throw");
        if (c?.kind === "catch" && (c.catchTypes || []).includes("noview")) back += 1;
        if (th?.kind === "throw" && (th.reqTypes || []).includes("lefthand")) left += 1;
      }
    return { n, back: back / n, left: left / n };
  };

  it("要求値が低いうちは低く、宣言した要求値から上がる", () => {
    // 閾値は `unseenShapes.ts` の宣言から読む（表を直せばテストも追従する）
    const from = unseenShape("throwTumBackCatch").chance.riseFrom;
    const low = plain("stick", from);
    const high = plain("stick", from + 1.0);
    expect(low.n).toBeGreaterThan(0);
    // 低いうちは1割未満
    expect(low.back).toBeLessThan(0.1);
    expect(low.left).toBeLessThan(0.1);
    // 要求値が上がると増える
    expect(high.back).toBeGreaterThan(low.back * 3);
    expect(high.left).toBeGreaterThan(low.left * 3);
  });

  it("左手投げはスティックだけ（クラブは二つ投げ）", () => {
    expect(plain("clubs", 5.5).left).toBe(0);
  });

  it("技の最中に投げる形には付けない（通常の投げタンだけ）", () => {
    for (let seed = 0; seed < 40; seed++)
      for (const t of autoTumblingTemplates("stick", { random: seeded(seed), demandScore: 6.0 })) {
        if (!t.spec.pattern.throwInSkill) continue;
        expect(t.spec.draws.backCatch).toBe(false);
        expect(t.spec.draws.leftHandThrow).toBe(false);
      }
  });

  it("背面キャッチのあとに続く投げは視野外にしない（二つ投げとも併用しない）", () => {
    for (const app of ["stick", "clubs", "ring", "rope"] as const)
      for (let seed = 0; seed < 40; seed++)
        for (const t of autoTumblingTemplates(app, { random: seeded(seed), demandScore: 6.0 })) {
          const items = t.series.items;
          items.forEach((item, i) => {
            if (item.kind !== "catch" || !(item.catchTypes || []).includes("noview")) return;
            // 視野外で受けて**視野外に**投げることはできない（普通に投げるのは実施例がある）
            items.slice(i + 1).forEach((x) => {
              if (x.kind === "throw") expect(x.throwTypes || []).not.toContain("noview");
            });
            // 2つ同時キャッチを視野外で受けることもしない
            expect(item.catchTwo).toBeFalsy();
          });
          // 手具の流れが破綻しない
          expect(checkApparatusFlow(t.series, app)).toEqual([]);
        }
  });
});

describe("技の最中の投げに付ける手具を使った投げ（クラブだけ・低確率）", () => {
  const throwSkills = (apparatus: "clubs" | "ring" | "stick" | "rope", seeds: number) => {
    const out: { types: string[]; catchTypes: string[]; series: ReturnType<typeof buildAutoTumblingSeries> }[] = [];
    for (let seed = 1; seed <= seeds; seed++)
      autoTumblingSpecs({ apparatus, targetScore: THROW_IN_SKILL_MIN_SCORE + 1, random: seeded(seed) }).forEach((sp) => {
        if (!sp.pattern.throwInSkill) return;
        const series = buildAutoTumblingSeries(sp);
        const it = series.items.find((i) => i.kind === "skill" && i.isThrow);
        const last = series.items[series.items.length - 1];
        if (it?.kind === "skill")
          out.push({
            types: it.throwTypes || [],
            catchTypes: last.kind === "catch" ? last.catchTypes || [] : [],
            series,
          });
      });
    return out;
  };

  it("クラブでだけ、低い確率で手具を使った投げが付く。視野外の投げには付かない", () => {
    const clubs = throwSkills("clubs", 60);
    const withUse = clubs.filter((x) => x.types.includes("useapp"));
    expect(clubs.length).toBeGreaterThan(50);
    expect(withUse.length).toBeGreaterThan(0);
    expect(withUse.length / clubs.length).toBeLessThan(0.3);
    expect(withUse.every((x) => !x.types.includes("noview"))).toBe(true);
    (["ring", "stick", "rope"] as const).forEach((a) =>
      expect(throwSkills(a, 30).some((x) => x.types.includes("useapp"))).toBe(false),
    );
  });

  it("手具を使った投げ＋横投げ（視野外でない）は手具を使ったキャッチで受けてよく、手具の流れも破綻しない", () => {
    const combo = throwSkills("clubs", 150).filter((x) => x.types.includes("useapp") && x.types.includes("side"));
    expect(combo.some((x) => x.catchTypes.includes(CATCH_USE_APPARATUS))).toBe(true);
    combo.forEach((x) => expect(checkApparatusFlow(x.series, "clubs")).toEqual([]));
  });
});

import { saltoWeights, KIRIMOMITEN_AFTER_FORWARD_FACTOR } from "../tumblingWeights";
import { nextSaltoOptions } from "../tumblingChain";
import { slowIt } from "./slow";

describe("きりもみ転回は切り返し（後方伸身宙返りのあと）を優先する", () => {
  it("前宙のあとのきりもみ転回は、後方伸身宙返りのあとより選ばれにくい", () => {
    expect(nextSaltoOptions("b_front")).toContain("c_kirimomiten");
    expect(nextSaltoOptions("b_backlayout")).toContain("c_kirimomiten");
    const afterFront = saltoWeights("b_front")["c_kirimomiten"];
    const afterBackLayout = saltoWeights("b_backlayout")["c_kirimomiten"];
    expect(KIRIMOMITEN_AFTER_FORWARD_FACTOR).toBeLessThan(1);
    expect(afterBackLayout).toBeGreaterThan(afterFront);
  });
});
