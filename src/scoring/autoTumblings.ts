// =====================================================================
// タンブリングシリーズの自動生成（ランダム生成用）
//
// 投げ（`autoThrows.ts`）と同じく、よくあるタンブリングの形をシステム側で組む。
// 中身は4つに分かれている：
//  - `tumblingPatterns.ts`：組む形（宙返りの本数・つなぎの有無・投げ受けかどうか）
//  - `tumblingChain.ts`：連鎖のルール（何に何が続けられるか／どこで終われるか）
//  - `tumblingWeights.ts`：選ばれやすさと抽選の確率（実際の演技での多さ）
//  - `tumblingTransitions.ts`：その2つから導いた遷移表（直前の技 → 続けて実施できる技）
// このファイルは**候補の組み立て**だけを受け持つ：遷移表を歩いて宙返りの並びを決め、
// 1本ぶんの内容（`AutoTumblingSpec`）にして、シリーズ（`Series`）に起こす。
//
// 1本ぶんの候補で1回だけ引く抽選（終わり方・前転・押さえつけ等）は `AutoTumblingSpec.draws`
// にまとめてある。宙返りの本数を変えても同じ判断を使う（`withSaltoCount`）ため。
// 組み立てたシリーズは `tumblingFlowErrors` で入力画面の制約を検算できる。
// =====================================================================

import {
  LEFT_HAND_THROW_TAG,
  ROUNDOFF_SKILL_ID,
  TWO_THROW_TAG,
  hasLeftHandThrow,
  skillDef,
  SKILL_LIST,
  isBackwardSalto,
  DIVING_FRONT_SALTO_ID,
  skillDifficulty,
  canOperateApparatus,
} from "./constants";
import { calcTumblingDifficulty, needsRoundoffBefore, prevSkillId, stripForApparatus } from "./analysis";
import {
  CATCH_USE_APPARATUS,
  NO_VIEW_TAG,
  NON_HAND_TAG,
  SIDE_THROW_PRESS_CHANCE,
  SIDE_THROW_TWO_THROW_CHANCE,
  canThrowAfterCatch,
  withNonHandKinds,
  type AutoThrowStyle,
} from "./autoThrows";
import { cycler, pickDifferent, rarityChance, rarityExponent, shuffled } from "./pick";
import { unseenShapeChance } from "./unseenShapes";
import { userSkillWeight, type SkillWeightStore } from "./skillWeights";
import {
  AUTO_TUMBLING_PATTERNS,
  DEFAULT_CONNECT_AT,
  basicLevelPattern,
  canTwoThrowTumbling,
  saltoCountRange,
  secondThrowStyles,
  type AutoTumblingPattern,
} from "./tumblingPatterns";
import {
  THROW_ROLL_MOTION,
  TUMBLING_ENTRIES,
  layoutOnlyAfterConnect,
  noRollAfter,
  throwInSkillTypes,
  nextSaltoOptions,
  SIDE_SALTO_ID,
  TENCHU_SKILL_ID,
  isTempoSalto,
  isBackLayoutSalto,
  RARE_CHAIN_END_SKILLS,
  isForwardSalto,
  endsFacingBackward,
  endsChain,
} from "./tumblingChain";
import {
  BACK_TO_FORWARD_THROW_CHANCE,
  FRONT_SALTO_ID,
  THROW_THEN_SIDE_OTHER_CHANCE,
  FRONT_THROW_SIDE_CHANCE,
  CONNECT_THROW_EARLY_CHANCE,
  fourthSaltoAllowed,
  CONNECT_AT_SECOND_CHANCE,
  LAYOUT_AFTER_CONNECT_CHANCE,
  LIMITED_SKILLS,
  RARE_CHAIN_END_CHANCE,
  RARE_PICK_WEIGHT,
  ROLL_FINISH_PRESS_CATCH_CHANCE,
  SKILL_PICK_WEIGHT,
  TWO_THROW_IN_TUMBLING_CHANCE,
  backwardEndChance,
  pairAfterChance,
  rollAfterChance,
  CATCH_IN_SKILL_PRESS_CHANCE,
  THROW_IN_SKILL_USE_APPARATUS_CHANCE,
  CATCH_IN_SKILL_SKILLS,
  DIVE_FRONT_SKILL_ID,
  CATCH_IN_ROUNDOFF_APPARATUS,
  CATCH_ON_CONNECT_APPARATUS,
  CATCH_ON_CONNECT_PRESS_CHANCE,
  CATCH_ON_CONNECT_TWIST_DECAY,
  CATCH_ON_CONNECT_EXTRA_SOURCES,
  catchInSkillChance,
  throwInSkillChance,
  AIR_PAIR_TUM_MIN_DIFF,
  AIR_PAIR_TUM_ROLL_CHANCE,
  airPairTumChance,
  AIR_PAIR_TUM_LAST_CATCH,
  airPairTumExtraChance,
  LAYOUT_BEFORE_BACKWARD_CHANCE,
  LAYOUT_BACK_HALF_CHANCE,
  airThrowInSkillChance,
  saltoWeights,
  AIR_THROW_IN_SKILL_VARIANTS,
  AIR_THROW_IN_SKILL_ALSO,
  AIR_KIRIMOMI_SKILL_ID,
  AIR_KIRIMOMI_FIRST_MIN_DIFF,
  AIR_KIRIMOMI_FIRST_EXCLUDED,
  AIR_KIRIMOMI_VARIANTS,
} from "./tumblingWeights";
import {
  buildTransitions,
  canEndWith,
  canThrowAt,
  edgeIds,
  edgeWeights,
  usableSkills,
} from "./tumblingTransitions";
import { newTemplateId, type SeriesTemplate } from "./templates";
import {
  CATEGORY,
  DIFF_VALUE,
  SIDE_THROW_TAG,
  USE_APPARATUS_TAG,
  canUseSideThrow,
  hasTwoThrow,
} from "./constants";
import type { ApparatusKey, FutureLevel, Item, Series } from "./types";

// 入力画面・生成側から今までどおり `autoTumblings` 1か所で参照できるようにしておく
export * from "./tumblingPatterns";
export * from "./tumblingChain";
export * from "./tumblingWeights";

/**
 * 技の最中に投げたあとに側宙／転宙を続ける形（`throwThenSide`）で、投げてよい技か。
 *  - diving：ダイビング前宙（従来どおり。続きは側宙・転宙）
 *  - front：前宙（続きはその技のあとに続けられるもの）
 *  - otherNoView：前宙以外の前方系（後ろ向きに降りる前宙半ひねり・あとに続かない技を除く）。投げは視野外、前宙より少なく
 */
export const throwThenSideKind = (id: string): "diving" | "front" | "otherNoView" | null => {
  if (id === DIVING_FRONT_SALTO_ID) return "diving";
  if (id === FRONT_SALTO_ID) return "front";
  if (isForwardSalto(id) && skillDef(id)?.isSalto && !endsFacingBackward(id) && !endsChain(id)) return "otherNoView";
  return null;
};
export * from "./tumblingShape";
export * from "./tumblingTransitions";

/**
 * 1本ぶんの候補で**1回だけ引く**抽選の結果。宙返りの本数を変えても同じ判断を使うので、
 * 候補（`AutoTumblingSpec`）に持たせる（`withSaltoCount`）。
 */
/** 投げタンの着地（前転のあと）を手以外のキャッチで受ける確率（リング・ロープ） */
// ロープの手以外のキャッチはほかの手具より少ない（オーナー 2026-11-18）
export const TUMBLING_NON_HAND_CATCH_CHANCE: Partial<Record<ApparatusKey, number>> = { ring: 0.3, rope: 0.15 };
/** 手以外のキャッチで受ける投げタンの投げが横投げになる確率（リングは必ず。ロープは横投げを持たない） */
export const TUMBLING_NON_HAND_SIDE_CHANCE: Partial<Record<ApparatusKey, number>> = { ring: 1 };

export interface TumblingDraws {
  /** 後ろ向きで終わる後方宙返りで終わってよいか（`backwardEndChance`） */
  backwardEnd: boolean;
  /** 後方宙返り半ひねりで終わってよいか（`RARE_CHAIN_END_CHANCE`） */
  rareEnd: boolean;
  /** つなぎのあとに伸身を1本だけ実施して終わってよいか（`LAYOUT_AFTER_CONNECT_CHANCE`） */
  layoutAfterConnect: boolean;
  /** 後ろ向きで終わる宙返り→前方系の位置で投げてよいか（きりもみの視野外投げだけ） */
  backToForwardThrow: boolean;
  /** 最後の前方系のあとに前転を付けるかの抽選値（0〜1。`rollAfterChance` と比べる） */
  roll: number;
  /** 前転でつないだ着地を手具を使ったキャッチ（押さえつけ）で受けるか */
  pressCatch: boolean;
  /**
   * 押さえつけキャッチで受ける投げタンの投げを**横投げ**にするか
   * （`SIDE_THROW_PRESS_CHANCE`。ロープ・スティックは持たない）。未指定は通常の投げ。
   */
  sideThrow?: boolean;
  /**
   * 二つ投げの投げタンの投げを**横投げ**にするか（`SIDE_THROW_TWO_THROW_CHANCE`。リングだけ）。
   * 2つ同時キャッチで受けるので、押さえつけの `sideThrow` とは別の抽選。
   */
  twoThrowSide?: boolean;
  /**
   * 前転でつないだ着地を**手以外のキャッチ**（リング：首・足にはめる／ロープ：足にはめる）で受けるか
   * （`TUMBLING_NON_HAND_CATCH_CHANCE`）。リングは横投げ（`TUMBLING_NON_HAND_SIDE_CHANCE`）。
   */
  nonHandCatch?: boolean;
  /** 手以外のキャッチのとき、投げを横投げにするか（`nonHandCatch` と同時に引く） */
  nonHandSide?: boolean;
  /**
   * 技の最中に受ける形（`catchInSkill`）で、受ける技を**2本目**にするか。
   * 投げ→ロンダート→ダイビング前宙（ここで受け）→… の形（`CATCH_ON_DIVE_FRONT`、オーナー 2026-11-24）。
   */
  catchOnSecond?: boolean;
  /** 技の最中の投げに手具を使った投げを付けるか（`THROW_IN_SKILL_USE_APPARATUS_CHANCE`。クラブだけ） */
  useAppThrow?: boolean;
  /**
   * 前宙・ダイビング前宙の最中の投げを、受け方と関係なく**横投げ**にするか（`FRONT_THROW_SIDE_CHANCE`。スティックだけ。
   * 実施例あり、通常の投げより少なく。オーナー 2026-11-23）
   */
  frontSide?: boolean;
  /** 投げタンの投げを二つ投げにするか（クラブ・リングで、投げてから跳ぶ形だけ） */
  twoThrow: boolean;
  /**
   * 投げタンの投げを**左手投げ**にするか（スティックで、投げてから跳ぶ形だけ）。
   * 実施例が無い形なので `unseenShapes.ts` の `throwTumLeftHandThrow` の低い確率で引く。
   */
  leftHandThrow: boolean;
  /**
   * 投げタンの受けを**背面キャッチ（視野外のキャッチ）**にするか（投げてから跳ぶ形だけ）。
   * こちらも実施例が無い形なので `unseenShapes.ts` の `throwTumBackCatch` で引く。
   */
  backCatch: boolean;
  /** `airPairSide` の最後の受け（未指定＝手具を使ったキャッチ。リングは手以外・視野外のこともある） */
  airLastCatch?: "nonhand" | "noview";
  /** `airPairSide` の延長形（`airPairTumExtraChance`）：`regrab`＝受ける前に背面の連続投げ／`plain`＝通常の投げ・通常キャッチ→背面の連続投げ */
  airExtra?: "regrab" | "plain";
  /** 投げタンのキャッチのあとに続ける投げ受けの投げ方（未指定なら続けない） */
  secondThrow?: AutoThrowStyle;
}

/** 1本ぶんの自動生成の内容 */
export interface AutoTumblingSpec {
  pattern: AutoTumblingPattern;
  /** 実施する宙返りの本数 */
  saltoCount: number;
  /** 入りの技 */
  entry: string[];
  /** 宙返りの並び（`saltoCount` 本ぶんを前から使う） */
  saltoIds: string[];
  /** つなぎ技のid（`pattern.connect` のときだけ） */
  connectId: string;
  /** つなぎ技を何本目の宙返りの後に入れるか（既定1＝1本目の後。2なら2本目の後） */
  connectAt?: number;
  /** 候補を作ったときの抽選の結果 */
  draws: TumblingDraws;
}

type SkillItem = Extract<Item, { kind: "skill" }>;

/** 中身から決まる 0〜1 の値（乱数を使わずに割合で振り分けるとき用。同じ並びなら同じ値） */
const contentFraction = (ids: string[]): number => {
  let h = 2166136261;
  for (const ch of ids.join(">")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (h % 1000) / 1000;
};

const skillItem = (skillId: string, isThrow = false): SkillItem => ({
  kind: "skill",
  skillId,
  // 手具操作はこのあと `applyApparatusOps` が付け直す（きりもみ系には付かない）
  hasApparatus: canOperateApparatus(skillId),
  isThrow,
});

/** 自動生成の内容からシリーズを組み立てる */
/**
 * 手具操作を付ける位置。**加点を狙わないタンブリングでは最低限**にする。
 *  - 減点を避けるのに必要なのは、宙返り1本（`NO_APP_SALTO_DEDUCTION`・
 *    `NO_APP_ALL_DEDUCTION` を避ける＝最後の宙返り）と、つなぎ技のA難度
 *    （`connectNoApparatus` の −0.1 を避ける）だけ
 *  - 手具操作加点（§3.5.5.5(3)）が狙えるのはE難度のときだけなので、そのときだけ
 *    宙返り2本（＝1本目にも付ける）にする
 *  - 投げタンは手具操作なしでも減点されない（A減点は投げの無いシリーズだけを見る）ので
 *    最低限＝0。技の最中に投げる形でE難度になるときだけ、その技に付けて加点を狙う
 */
function applyApparatusOps(items: Item[], pattern: AutoTumblingPattern, junior: boolean): void {
  const allSkills = items.flatMap((it, i) => (it.kind === "skill" && it.skillId ? [{ it, i }] : []));
  allSkills.forEach(({ it }) => {
    if (it.kind === "skill") it.hasApparatus = false;
  });
  // 技の最中に受ける形では、受けるまで手具は空中にあるので、そこまでの技に操作は付けられない
  // （付けても `stripForApparatus` が落とすが、生成する並び自体を正しくしておく）
  const catchIdx = items.findIndex((it) => it.kind === "skill" && it.isCatch);
  const skills = allSkills.filter(({ i }) => i > catchIdx);
  const isA = (id: string) => skillDifficulty(id, junior) === "A";
  // きりもみ系は実施中に手具を操作できないので、操作を付ける位置の候補から外す
  const saltoIdx = skills.filter(
    ({ it }) => it.kind === "skill" && !isA(it.skillId) && canOperateApparatus(it.skillId),
  );
  if (saltoIdx.length === 0) return;
  const setOp = (item: Item | undefined) => {
    if (item?.kind === "skill" && canOperateApparatus(item.skillId)) item.hasApparatus = true;
  };
  const ids = saltoIdx.map(({ it }) => (it.kind === "skill" ? it.skillId : ""));
  const isE = calcTumblingDifficulty(ids, !!pattern.throwCatch, junior) === "E";
  if (pattern.throwCatch) {
    // 技の最中に投げる形は、E難度なら投げだけで加点が付く（操作は要らない）。
    // 投げる技は手具を持って跳ぶので操作を付ける（転回中の操作の割合を下げない）
    if (isE && pattern.throwInSkill) setOp(items.find((it) => it.kind === "skill" && it.isThrow));
    return;
  }
  // 最後の宙返り（手具操作なしの減点を避ける最低限）
  setOp(saltoIdx[saltoIdx.length - 1].it);
  // つなぎ技のA難度（宙返りの間に入ったもの）
  const first = saltoIdx[0].i;
  const last = saltoIdx[saltoIdx.length - 1].i;
  skills
    .filter(({ it, i }) => i > first && i < last && it.kind === "skill" && isA(it.skillId))
    .forEach(({ it }) => setOp(it));
  // E難度なら手具操作加点（操作2回以上）を狙う
  if (isE && saltoIdx.length >= 2) setOp(saltoIdx[0].it);
}

/** 同じひねりの後方伸身宙返り（無ければ undefined）。ひねりの無い技・すでに伸身の技は対象外 */
function layoutCounterpart(id: string): string | undefined {
  const t = skillDef(id)?.twist;
  if (!t || t.base !== "back" || t.posture === "layout") return undefined;
  return SKILL_LIST.find(
    (s) => s.twist && s.twist.base === "back" && s.twist.twist === t.twist && s.twist.posture === "layout",
  )?.id;
}

/**
 * 後方系→後方系で続く宙返りの、**先に実施するほうを伸身に置き換える**（`LAYOUT_BEFORE_BACKWARD_CHANCE`）。
 * つなぎ技を挟んだ境目は別の連続なので対象にしない。置き換えた技が前後とつながる（連鎖のルールを満たす）
 * ときだけ置き換える。
 */
function preferLayoutBeforeBackward(
  ids: string[],
  connectIdx: number | null,
  ctx: { junior: boolean; future: FutureLevel; usable: (ids: string[]) => string[] },
  rand: () => number,
  chance: (p: number) => number,
): string[] {
  const out = [...ids];
  for (let i = 0; i < out.length - 1; i++) {
    if (connectIdx !== null && i === connectIdx - 1) continue;
    if (!isBackwardSalto(out[i]) || !isBackwardSalto(out[i + 1])) continue;
    const layout = layoutCounterpart(out[i]);
    if (!layout || ctx.usable([layout]).length !== 1) continue;
    // 前の技からつながること（先頭・つなぎのあとは前の制約が無い）
    const afterConnect = connectIdx !== null && i === connectIdx;
    if (i > 0 && !afterConnect && !nextSaltoOptions(out[i - 1], ctx.junior, ctx.future).includes(layout)) continue;
    // 次の技へつながること
    if (!nextSaltoOptions(layout, ctx.junior, ctx.future).includes(out[i + 1])) continue;
    if (rand() < chance(LAYOUT_BEFORE_BACKWARD_CHANCE)) out[i] = layout;
  }
  return out;
}

/**
 * 後方宙返り半ひねり（抱え込み）を伸身に置き換える（`LAYOUT_BACK_HALF_CHANCE`）。抱え込みの半ひねりは
 * 実戦ではほぼ使われない。前後とつながるときだけ置き換える（つなぎ技の直後は前の制約が無い）。
 */
function preferLayoutBackHalf(
  ids: string[],
  connectIdx: number | null,
  ctx: { junior: boolean; future: FutureLevel; usable: (ids: string[]) => string[] },
  rand: () => number,
): string[] {
  const out = [...ids];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== BACK_HALF_TUCK_ID) continue;
    // 同じシリーズに同じ技は2本入れない（生成の原則）
    if (out.includes(BACK_HALF_LAYOUT_ID)) continue;
    if (ctx.usable([BACK_HALF_LAYOUT_ID]).length !== 1) continue;
    const afterConnect = connectIdx !== null && i === connectIdx;
    if (i > 0 && !afterConnect && !nextSaltoOptions(out[i - 1], ctx.junior, ctx.future).includes(BACK_HALF_LAYOUT_ID)) continue;
    const beforeConnect = connectIdx !== null && i === connectIdx - 1;
    if (i < out.length - 1 && !beforeConnect && !nextSaltoOptions(BACK_HALF_LAYOUT_ID, ctx.junior, ctx.future).includes(out[i + 1])) continue;
    if (rand() < LAYOUT_BACK_HALF_CHANCE) out[i] = BACK_HALF_LAYOUT_ID;
  }
  return out;
}
const BACK_HALF_TUCK_ID = "b_backhalf";

/**
 * B難度だけで4本以上続く連続（つなぎ技を挟む形も含め、使う `count` 本の宙返り）に、C難度を1つ混ぜる。
 * B だけの連続は何本続けてもD止まり（`B_ONLY_CHAIN_MAX`）なので、4本目以降は難度にならない。
 * 置き換える技は遷移表のとおりに前後とつながり、終わり方の決まり（`endsOk`）も満たすものだけ。
 * 混ぜられなければ、終われるなら3本に縮める。何もしなければ null（乱数も使わない）。
 */
function mixCIntoBOnlyChain(
  ids: string[],
  count: number,
  connectIdx: number | null,
  ctx: {
    junior: boolean;
    future: FutureLevel;
    tr: ReturnType<typeof buildTransitions>;
    rand: () => number;
    endsOk: (ids: string[], n: number) => boolean;
    minCount: number;
  },
): { ids: string[]; count: number } | null {
  const used = ids.slice(0, count);
  if (used.length < 4) return null;
  const diff = (id: string) => skillDifficulty(id, ctx.junior, ctx.future);
  if (!used.every((id) => diff(id) === "B")) return null;
  const options: { i: number; id: string }[] = [];
  for (let i = 0; i < used.length; i++) {
    // つなぎ技の前後は遷移表が別（つなぎ技の選び方に関わる）なので触らない
    if (connectIdx !== null && (i === connectIdx || i === connectIdx - 1)) continue;
    const before = i === 0 ? edgeIds(ctx.tr.first) : edgeIds(ctx.tr.next(ids[i - 1], ids[i - 2]));
    before.forEach((cand) => {
      if (diff(cand) !== "C" || ids.includes(cand)) return;
      if (i + 1 < ids.length && !edgeIds(ctx.tr.next(cand, ids[i - 1])).includes(ids[i + 1])) return;
      const next = [...ids];
      next[i] = cand;
      if (ctx.endsOk(next, count)) options.push({ i, id: cand });
    });
  }
  if (options.length > 0) {
    const pick = options[Math.floor(ctx.rand() * options.length)];
    const next = [...ids];
    next[pick.i] = pick.id;
    return { ids: next, count };
  }
  for (let n = Math.max(3, ctx.minCount); n < count; n++) if (ctx.endsOk(ids, n)) return { ids, count: n };
  return null;
}
const BACK_HALF_LAYOUT_ID = "b_backlayhalf";

export function buildAutoTumblingSeries(spec: AutoTumblingSpec, junior = false): Series {
  const { pattern, draws } = spec;
  const items: Item[] = [];
  // 技の最中に投げる形では、先頭に投げを置かず最後の宙返りに投げを付ける
  if (pattern.throwCatch && !pattern.throwInSkill) {
    // 必須投げ（二つ投げ／左手投げ）はどちらか一方だけ（手具が違うので同時には起きない）
    const reqTypes = draws.twoThrow
      ? [TWO_THROW_TAG]
      : draws.leftHandThrow
        ? [LEFT_HAND_THROW_TAG]
        : [];
    items.push({ kind: "throw", ...(reqTypes.length > 0 ? { reqTypes } : {}) });
    // 2つ目の投げ（横投げ）をすぐに投げる。2つとも空中にあるうちに宙返りをする
    if (pattern.airPairSide)
      items.push(draws.airExtra === "plain" ? { kind: "throw" } : { kind: "throw", throwTypes: [SIDE_THROW_TAG] });
  }
  // 技の最中に受ける形：先頭に投げを置く（受けるのは連鎖の1本目の技。下で `isCatch` を付ける）
  if (pattern.catchInSkill) items.push({ kind: "throw" });
  spec.entry.forEach((id) => items.push(skillItem(id)));
  const saltos = spec.saltoIds.slice(0, spec.saltoCount);
  saltos.forEach((id, i) => {
    if (pattern.connect && i === (spec.connectAt ?? DEFAULT_CONNECT_AT) && spec.connectId)
      items.push(skillItem(spec.connectId));
    // 入力画面と同じで、そのままでは後方系に入れない位置ではロンダートを補う
    // 投げるのは最後の技（`throwThenSide` は側宙が続くので最後から2本目）
    const throwsHere = !!pattern.throwInSkill && i === saltos.length - (pattern.throwThenSide ? 2 : 1);
    // 2つ投げる形：1本目の前宙の最中に、2つ目を視野外で投げる
    const airThrowHere =
      (!!pattern.airThrowInSkill && i === 0) || (!!pattern.airThrowAtKirimomi && i === saltos.length - 1);
    const next = skillItem(id, throwsHere || airThrowHere);
    if (airThrowHere) next.throwTypes = [NO_VIEW_TAG];
    // 後ろ向きで終わる宙返りのあとに前方系で投げるのは、きりもみの視野外投げだけ
    if (throwsHere) {
      // 直前の技は並びから取る（つなぎ技が間に入るとそこで向きが変わる）
      const types = throwInSkillTypes(prevSkillId(items, items.length), id);
      if (types) next.throwTypes = [...types];
      // 前宙以外の前方系で投げて側宙／転宙に続ける形は視野外の投げ（オーナー 2026-11-23）
      if (pattern.throwThenSideNoView && !(next.throwTypes || []).includes(NO_VIEW_TAG))
        next.throwTypes = [...(next.throwTypes || []), NO_VIEW_TAG];
      // 手具を使った投げ（低確率。視野外の投げには付けない）
      // （手具を使った投げと横投げはセットではない。横投げは押さえつけて受けるときの抽選で別に付く）
      if (draws.useAppThrow && !(next.throwTypes || []).includes(NO_VIEW_TAG))
        next.throwTypes = [...(next.throwTypes || []), USE_APPARATUS_TAG];
      // 前宙・ダイビング前宙の最中の横投げ（スティック。視野外の投げとは組まない。
      // 前宙でできる投げはだいたいダイビング前宙でもできる — オーナー 2026-11-23）
      if (draws.frontSide && (id === FRONT_SALTO_ID || id === DIVING_FRONT_SALTO_ID) && !(next.throwTypes || []).some((t) => t === NO_VIEW_TAG || t === SIDE_THROW_TAG))
        next.throwTypes = [...(next.throwTypes || []), SIDE_THROW_TAG];
    }
    if (needsRoundoffBefore([...items, next], items.length)) items.push(skillItem(ROUNDOFF_SKILL_ID));
    items.push(next);
  });
  // 前方系で終わったあとは、大抵そのまま前転をする（前宙・前向きで終わる後方宙返りは半々、
  // 切り返しのあとは少ない）。直前の技はつなぎ技を挟めば向きが変わるので、並びから取る
  const lastSalto = saltos[saltos.length - 1];
  const beforeLast = prevSkillId(items, items.length - 1);
  if (!pattern.throwCatch && draws.roll < rollAfterChance(lastSalto, beforeLast))
    items.push({ kind: "motion", motionId: THROW_ROLL_MOTION, count: 1 });
  // 投げ受けの着地は前転でつなぐ（側宙の後は前転を実施しないので、そのまま受ける）
  const rolled = !!pattern.rollFinish && !noRollAfter(saltos[saltos.length - 1]);
  if (rolled) items.push({ kind: "motion", motionId: THROW_ROLL_MOTION, count: 1 });
  // 転がり・前転のあとは手具を使ったキャッチ（押さえつけ）で受けるのが定番。
  // 背面キャッチ（視野外）を引いたときはそちらで受ける（押さえつけとは同時に実施しない）
  if (pattern.throwCatch && !pattern.catchInSkill) {
    // 背面キャッチ（視野外）は、続く投げが**視野外でなければ**実施できる
    // （視野外で受けて視野外に投げることだけができない＝`canThrowAfterCatch`）。
    // 2つ同時キャッチを視野外で受けることはしない
    // 前転でつないだ着地のあとに背面（視野外）キャッチはしない
    const back =
      draws.backCatch &&
      !rolled &&
      !draws.twoThrow &&
      (!draws.secondThrow || canThrowAfterCatch({ id: NO_VIEW_TAG, name: "", catchTypes: [NO_VIEW_TAG] }, draws.secondThrow));
    // 押さえつけて受ける投げは**横投げ**（`draws.sideThrow`。クラブは必ず）。技の最中の投げが
    // 視野外のときは横投げにできないので、横投げが要る形では押さえつけない
    const throwItem = items.find(
      (it): it is Extract<Item, { kind: "throw" | "skill" }> =>
        pattern.throwInSkill ? it.kind === "skill" && !!it.isThrow : it.kind === "throw",
    );
    const sideOk = !!throwItem && !(throwItem.throwTypes || []).includes(NO_VIEW_TAG);
    // 手以外のキャッチ：リングは横投げが前提（技の最中の投げが視野外なら横投げにできないので受けない）
    const nonHandSide = !!draws.nonHandCatch && !!draws.nonHandSide;
    const nonHand =
      rolled &&
      !!draws.nonHandCatch &&
      // 二つ投げ（2つ同時キャッチ）の手以外のキャッチは、横投げが前提のリングだけ（クラブは受けられない）
      (!draws.twoThrow || nonHandSide) &&
      !draws.secondThrow &&
      !back &&
      (!nonHandSide || sideOk);
    const press =
      rolled &&
      draws.pressCatch &&
      !draws.twoThrow &&
      !draws.secondThrow &&
      !back &&
      !nonHand &&
      !(draws.sideThrow && !sideOk);
    const addSide = (item: NonNullable<typeof throwItem>) => {
      if (!(item.throwTypes || []).includes(SIDE_THROW_TAG))
        item.throwTypes = [...(item.throwTypes || []), SIDE_THROW_TAG];
    };
    if (nonHand && nonHandSide && throwItem) addSide(throwItem);
    if (press && draws.sideThrow && throwItem) addSide(throwItem);
    // 二つ投げの投げタン（2つ同時キャッチ）：リングは横投げにすることがある
    if (draws.twoThrow && draws.twoThrowSide && throwItem && sideOk && !(throwItem.throwTypes || []).includes(SIDE_THROW_TAG))
      throwItem.throwTypes = [...(throwItem.throwTypes || []), SIDE_THROW_TAG];
    const catchTypes = back ? [NO_VIEW_TAG] : nonHand ? [NON_HAND_TAG] : press ? [CATCH_USE_APPARATUS] : [];
    items.push({
      kind: "catch",
      // 二つ投げは2つとも空中にあるので、押さえつけては受けられない（2つ同時キャッチで受ける）。
      // 連続投げを続ける形でも押さえつけない（押さえた状態からは投げられない）
      ...(catchTypes.length > 0 ? { catchTypes } : {}),
      ...(draws.twoThrow ? { catchTwo: true } : {}),
    });
  }
  // 前宙の最中に2つ目を投げた形：通常のキャッチで2つ受ける
  if (pattern.airThrowInSkill || pattern.airThrowAtKirimomi) items.push({ kind: "catch" });
  // 2つ投げた形：1つ目を通常のキャッチで受け、続けて手具を使ったキャッチ（押さえつけ）で受ける
  if (pattern.airPairSide) {
    const lastCatch: Item = {
      kind: "catch",
      catchTypes: [draws.airLastCatch === "nonhand" ? NON_HAND_TAG : draws.airLastCatch === "noview" ? NO_VIEW_TAG : CATCH_USE_APPARATUS],
    };
    if (draws.airExtra === "regrab") {
      // 1つ目を受けたあと、2つ目を受ける前に、1つ目を背面投げ→背面キャッチ
      items.push({ kind: "throw", throwTypes: [NO_VIEW_TAG] }, { kind: "catch", catchTypes: [NO_VIEW_TAG] }, lastCatch);
    } else if (draws.airExtra === "plain") {
      // 2つとも通常のキャッチで受け、そのまま背面投げ→背面キャッチ
      items.push({ kind: "catch" }, { kind: "throw", throwTypes: [NO_VIEW_TAG] }, { kind: "catch", catchTypes: [NO_VIEW_TAG] });
    } else items.push(lastCatch);
  }
  // 投げタンのキャッチのあとに連続投げを続ける形
  if (pattern.throwCatch && !pattern.catchInSkill && draws.secondThrow) {
    const style = draws.secondThrow;
    items.push({
      kind: "throw",
      ...(style.reqTypes ? { reqTypes: [...style.reqTypes] } : {}),
      ...(style.throwTypes ? { throwTypes: [...style.throwTypes] } : {}),
    });
    items.push({ kind: "catch", ...(style.two ? { catchTwo: true } : {}) });
  }
  // 技の最中に受ける形：**連鎖の1本目の技**で受ける（入りの技があればその技）。
  // 手具が空中にあるのはそこまでなので、受ける前に置けるものは無い。
  // クラブ・リングは押さえつけて受けることがあり（`CATCH_IN_SKILL_PRESS_CHANCE`）、
  // 押さえつけて受ける投げは横投げのことが多い（`SIDE_THROW_PRESS_CHANCE` → `draws.sideThrow`）。
  // **付ける受け方は手具を使ったキャッチだけ**（オーナー指定。技の最中に視野外・手以外で
  // 受けるのは現実的でないので自動生成では提案しない）
  if (pattern.catchInSkill) {
    // 投げ→ロンダート→ダイビング前宙（受け）→… は2本目の技で受ける（`catchOnSecond`）
    const first = items.filter((it) => it.kind === "skill")[draws.catchOnSecond ? 1 : 0];
    if (first?.kind === "skill") {
      first.isCatch = true;
      if (draws.pressCatch) {
        first.catchTypes = [CATCH_USE_APPARATUS];
        if (draws.sideThrow) {
          const thrown = items.find((it) => it.kind === "throw");
          if (thrown?.kind === "throw") thrown.throwTypes = [SIDE_THROW_TAG];
        }
      }
    }
  }
  applyApparatusOps(items, pattern, junior);
  return { executionDeduction: 0, items };
}

/** 表示名。中身はシリーズの内容で分かるので、種類だけを出す。 */
export const autoTumblingName = (spec: AutoTumblingSpec): string =>
  spec.pattern.throwCatch ? "自動生成の投げタン" : "自動生成のタンブリング";

/**
 * 連続の終わり方に関わる抽選（候補ごとに1回だけ引く）。
 * Dスコアの低い選手（`basicLevel`）は、稀とされる終わり方をどれも普通に実施する。
 */
function drawChainEnd(
  rand: () => number,
  basicLevel: boolean,
  targetScore?: number | null,
  rarity?: number,
) {
  /** 珍しさを掛けた確率（既定50なら素の確率） */
  const chance = (p: number) => rarityChance(p, rarity);
  // 後ろ向きで終わる後方宙返りで終わるかは、狙うDスコアで決まる確率で抽選する
  const backwardEnd = rand() < chance(backwardEndChance(targetScore));
  // 後方宙返り半ひねりで終わるのは稀（大抵そのあとに前宙か側宙を実施する）
  const rareEnd = basicLevel || rand() < chance(RARE_CHAIN_END_CHANCE);
  // つなぎのあとに伸身を1本だけ実施して終わる形は、上級者ではあまり実施しない
  const layoutAfterConnect = basicLevel || rand() < chance(LAYOUT_AFTER_CONNECT_CHANCE);
  // 最後の前方系のあとに前転を付けるかの抽選（本数を変えても同じ判断を使う）
  const roll = rand();
  // 後ろ向きで終わる宙返り→前方系の位置で投げるのは、きりもみの視野外投げだけ低確率で残す
  const backToForwardThrow = rand() < chance(BACK_TO_FORWARD_THROW_CHANCE);
  return { backwardEnd, rareEnd, layoutAfterConnect, roll, backToForwardThrow };
}

/**
 * `n` 本の宙返りで連続を終えてよいか。候補を作ったときの抽選（`draws`）に従うので、
 * 本数を変える `withSaltoCount` からも同じ判定を使う。
 */
/**
 * 後方系の宙返り→テンポ宙返り→後方系の宙返り の並び（つなぎ技を挟まない三宙）を含むか。
 * この三宙からは4本目の宙返りを実施してよい（`AutoTumblingPattern.saltos.max` を1本だけ超えてよい。オーナー 2026-11-20）。
 * `connectAt` はつなぎ技の位置（`ids[connectAt-1]` と `ids[connectAt]` の間）。つなぎをまたぐ並びは数えない。
 */
export function hasBackTempoBack(ids: string[], connectAt: number | null = null): boolean {
  for (let i = 0; i + 2 < ids.length; i++)
    if (connectAt !== null && i < connectAt && connectAt <= i + 2) continue;
    else if (isBackwardSalto(ids[i]) && !isTempoSalto(ids[i]) && isTempoSalto(ids[i + 1]) && isBackwardSalto(ids[i + 2]) && !isTempoSalto(ids[i + 2]))
      return true;
  return false;
}

/** 最初の n 本が「後方系→テンポ→後方系」の三宙で終わっているか（つなぎ技をまたがない） */
export function endsWithBackTempoBack(ids: string[], n: number, connectAt: number | null = null): boolean {
  if (n < 3) return false;
  const i = n - 3;
  if (connectAt !== null && i < connectAt && connectAt <= i + 2) return false;
  return hasBackTempoBack(ids.slice(i, n));
}

export function chainEndsOk(
  pattern: AutoTumblingPattern,
  saltoIds: string[],
  n: number,
  connectAt: number,
  draws: Pick<TumblingDraws, "backwardEnd" | "rareEnd" | "layoutAfterConnect" | "backToForwardThrow">,
  connectId = "",
): boolean {
  const last = saltoIds[n - 1];
  // 後方系→テンポ→後方系の三宙は、最後が伸身でない宙返りならそのまま終わってよい
  // （後ろ向きに降りる宙返りでも。オーナー 2026-11-20）
  const tempoFinish = !pattern.throwCatch && endsWithBackTempoBack(saltoIds, n, pattern.connect ? connectAt : null);
  const endDraws =
    tempoFinish && !isBackLayoutSalto(last)
      ? { ...draws, backwardEnd: true }
      : pattern.throwCatch && isBackLayoutSalto(last) && !RARE_CHAIN_END_SKILLS.includes(last)
        ? { ...draws, rareEnd: true }
        : draws;
  // 投げる位置の直前の技。つなぎ技が間に入るとそこで向きが変わるので、つなぎを見る
  const beforeLast =
    pattern.connect && connectId && connectAt === n - 1 ? connectId : saltoIds[n - 2];
  return (
    // つなぎの後の宙返りは必ず残す（つなぎで終わる形は作らない）
    (!pattern.connect || n > connectAt) &&
    // 後方の伸身系で終わるのが稀なのは、宙返りで演技のシリーズを終えるタンブリングだけ。
    // 投げタン（最後はキャッチ）は、伸身の宙返りのあとに受けて終わってよい
    canEndWith(last, endDraws) &&
    (draws.layoutAfterConnect || !layoutOnlyAfterConnect(pattern, saltoIds, n, connectAt)) &&
    (!pattern.throwInSkill || canThrowAt(beforeLast, last, draws))
  );
}

/**
 * タンブリングの候補を作る。形ごとに**遷移表を1つ導出**し（`buildTransitions`）、
 * その表を歩いて宙返りの並びを決める。1本目・本数・入りの技はできる限り被らないように配り
 * （`cycler`）、続く技は表の重みで引く（`pickDifferent`）。
 */
export function autoTumblingSpecs(opts: AutoTumblingOptions = {}): AutoTumblingSpec[] {
  const rand = opts.random ?? Math.random;
  const junior = !!opts.junior;
  const basicLevel = !!opts.basicLevel;
  const apparatus = opts.apparatus;
  /** 珍しさ：抽選の重みに掛ける指数と、0〜1の確率に掛ける変換 */
  const exp = rarityExponent(opts.rarity);
  const chance = (p: number) => rarityChance(p, opts.rarity);
  const ctxBase = {
    junior,
    future: opts.future ?? null,
    basicLevel,
    apparatus,
    targetScore: opts.targetScore,
    skillIds: opts.skillIds,
    skillWeights: opts.skillWeights,
  };

  const specs: AutoTumblingSpec[] = [];
  // 連続投げの2回目の投げ方は、できる限り被らないように配る
  const secondThrowCyclers = new Map<string, () => AutoThrowStyle>();
  const nextSecondThrow = (app: ApparatusKey): AutoThrowStyle => {
    let next = secondThrowCyclers.get(app);
    if (!next) {
      next = cycler(secondThrowStyles(app), rand);
      secondThrowCyclers.set(app, next);
    }
    return next();
  };
  // タンブリング中に投げる形は上級者だけ。候補に混ぜるかどうかは1回だけ引く
  // （形ごとに引くと生き残りを貪欲法が拾う。`throwInSkillChance`）
  const keepThrowInSkill = rand() < chance(throwInSkillChance(opts.targetScore));
  // タンブリング中に受ける形も同じ水準で、頻度はそれより低い（`catchInSkillChance`）
  const keepCatchInSkill = rand() < chance(catchInSkillChance(opts.targetScore));
  // `forwardOnly`：投げ→前方系→ロンダート（受け）→後方系の派生元だけを作る追加の回（`connectSources` に入る）
  const connectSources: AutoTumblingSpec[] = [];
  const buildPatternSpecs = (rawPattern: AutoTumblingPattern, forwardOnly = false) => {
    const out = forwardOnly ? connectSources : specs;
    if (rawPattern.throwInSkill && !keepThrowInSkill) return;
    // 基本的な構成ではつなぎ技を実施せず、連続も2本まで
    const pattern = basicLevel ? basicLevelPattern(rawPattern) : rawPattern;
    if (!pattern) return;
    const tr = buildTransitions({ ...ctxBase, pattern });
    if (tr.first.length === 0) return;
    const nextCount = cycler(saltoCountRange(pattern), rand);
    /** 1本目：できるだけ別の技を使いつつ、遷移表の重みで引く */
    const firstEdges = forwardOnly ? tr.first.filter((e) => isForwardSalto(edgeIds([e])[0])) : tr.first;
    if (firstEdges.length === 0) return;
    const firstIds = edgeIds(firstEdges);
    const firstWeights = edgeWeights(firstEdges);
    const firstsUsed: string[] = [];
    const nextFirst = () => {
      const id = pickDifferent(firstIds, firstsUsed, rand, firstWeights, exp);
      if (id) firstsUsed.push(id);
      return id;
    };
    for (let v = 0; v < (forwardOnly ? CATCH_ON_CONNECT_EXTRA_SOURCES : AUTO_TUMBLING_VARIANTS); v++) {
      const count = nextCount();
      let saltoIds: string[] = [];
      let connectId = "";
      // つなぎ技を挟む位置：1本目の後（既定）か、2本目の後
      // （「前向きで終わる後方系→前宙→つなぎ→宙返り」はよくあるシリーズ）。
      // 2本目の後に挟むには宙返りが3本必要なので、その本数を取れる形だけ
      // つなぎの後の宙返りで投げる形は、投げるのが最後の宙返り＝つなぎの直後になるように挟む
      // ただし3本の形では、つなぎを1本目の後に挟み、つなぎの2本あとで投げることもある
      // （後方1回半→つなぎ→ハーフ→前宙(投げ)→前転→キャッチ。`CONNECT_THROW_EARLY_CHANCE`、オーナー 2026-11-23）
      const connectAt = pattern.throwInSkill
        ? pattern.connect && count >= 3 && rand() < chance(CONNECT_THROW_EARLY_CHANCE)
          ? DEFAULT_CONNECT_AT
          : count - 1
        : pattern.connect &&
            pattern.saltos.max >= 3 &&
            count >= 3 &&
            rand() < chance(CONNECT_AT_SECOND_CHANCE)
          ? 2
          : DEFAULT_CONNECT_AT;
      // 目標の本数まで続く1本目が引けるまで何回か引き直す（後ろ向きに降りる技は連続しない）
      for (let attempt = 0; attempt < firstIds.length && saltoIds.length < count; attempt++) {
        const first = nextFirst();
        if (!first) break;
        const ids = [first];
        // つなぎ技も含めた実際の並び。遷移表に「その前の技」を渡すのに使う
        // （切り返しの判定。つなぎ技を挟むとそこで向きが変わる）
        const flow = [first];
        let cid = "";
        /** 遷移表を1つ進める（同じ技の繰り返しは避ける） */
        const step = () => {
          const edges = tr.next(flow[flow.length - 1], flow[flow.length - 2]);
          const id = pickDifferent(edgeIds(edges), ids, rand, edgeWeights(edges), exp);
          if (id) {
            ids.push(id);
            flow.push(id);
          }
          return id;
        };
        // つなぎ技の前に置く宙返り（2本目の後に挟む形では、ここでもう1本積む）
        while (pattern.connect && ids.length < connectAt) {
          if (!step()) break;
        }
        if (pattern.connect && ids.length < connectAt) continue;
        if (pattern.connect) {
          const beforeConnect = ids[ids.length - 1];
          const connects = tr.connects(beforeConnect);
          cid = pickDifferent(edgeIds(connects), [], rand, edgeWeights(connects), exp) ?? "";
          if (!cid) continue;
          const afters = tr.afterConnect(cid, beforeConnect);
          const after = pickDifferent(edgeIds(afters), ids, rand, edgeWeights(afters), exp);
          if (!after) continue;
          ids.push(after);
          flow.push(cid, after);
        }
        // 残りは遷移表のとおりに続ける。後方系→テンポ→後方系の三宙は、そこから4本目を実施してよい
        // （4本目は前方系が多い＝後ろ向きに降りる後方系のあとの遷移表のとおり。オーナー 2026-11-20）
        // （宙返りで終えるタンブリングだけ。投げタンは投げる位置・本数の決まりが別にあるので伸ばさない）
        // 4本目は上級者だけ（要求する上限 `FOURTH_SALTO_MIN_SCORE` 以上、上限なしは可。オーナー 2026-11-23）
        const fourthOk = (list: string[]) =>
          fourthSaltoAllowed(opts.targetScore) && !pattern.throwCatch && hasBackTempoBack(list, pattern.connect ? connectAt : null);
        while (ids.length < pattern.saltos.max + (fourthOk(ids) ? 1 : 0)) {
          if (!step()) break;
        }
        if (ids.length > saltoIds.length) {
          const layoutCtx = { junior, future: opts.future ?? null, usable: usableSkills(ctxBase) };
          const connectIdx = pattern.connect ? connectAt : null;
          saltoIds = preferLayoutBackHalf(
            preferLayoutBeforeBackward(ids, connectIdx, layoutCtx, rand, chance),
            connectIdx,
            layoutCtx,
            rand,
          );
          connectId = cid;
        }
      }
      if (saltoIds.length < pattern.saltos.min) continue;
      // 続かなかったぶんは本数を減らす
      let saltoCount = Math.max(pattern.saltos.min, Math.min(count, saltoIds.length));
      const ends = drawChainEnd(rand, basicLevel, opts.targetScore, opts.rarity);
      const endsOk = (n: number) => chainEndsOk(pattern, saltoIds, n, connectAt, ends, connectId);
      // 終われる本数を探す：まず伸ばして（前宙・側宙に続ける）、だめなら縮める
      let end = saltoCount;
      while (end < saltoIds.length && !endsOk(end)) end += 1;
      if (!endsOk(end)) {
        end = saltoCount;
        while (end > pattern.saltos.min && !endsOk(end)) end -= 1;
      }
      if (!endsOk(end)) continue;
      saltoCount = end;
      // B難度だけの4連続以上はD止まり（`B_ONLY_CHAIN_MAX`）なので、C難度を1つ混ぜる（オーナー 2026-11-23）。
      // 混ぜられなければ3本に縮める（B×3でも同じD）。投げタンはDに投げの+1でEになるので触らない
      const mixed = !pattern.throwCatch && mixCIntoBOnlyChain(saltoIds, saltoCount, pattern.connect ? connectAt : null, {
        junior,
        future: opts.future ?? null,
        tr,
        rand,
        endsOk: (list, n) => chainEndsOk(pattern, list, n, connectAt, ends, connectId),
        minCount: pattern.saltos.min,
      });
      if (mixed) {
        saltoIds = mixed.ids;
        saltoCount = mixed.count;
      }
      // 投げタンのキャッチのあとに連続投げを続けるか（投げてから跳ぶ形のほうが多い）
      const secondThrow =
        pattern.throwCatch && apparatus && rand() < chance(pairAfterChance(pattern))
          ? nextSecondThrow(apparatus)
          : undefined;
      // クラブ・リングは投げタンの投げを二つ投げにすることがある（投げてから跳ぶ形だけ）
      const twoThrow =
        canTwoThrowTumbling(apparatus, pattern) && rand() < chance(TWO_THROW_IN_TUMBLING_CHANCE);
      // 実施例の無い投げ受け（左手投げ・背面キャッチ）は要求値が上がるほど出やすい。
      // どちらも「投げてから跳ぶ」通常の投げタンだけ
      const plainThrowTum = !!pattern.throwCatch && !pattern.throwInSkill;
      const leftHandThrow =
        plainThrowTum &&
        !!apparatus &&
        hasLeftHandThrow(apparatus) &&
        !twoThrow &&
        rand() < chance(unseenShapeChance("throwTumLeftHandThrow", opts.demandScore));
      const backCatch =
        plainThrowTum && rand() < chance(unseenShapeChance("throwTumBackCatch", opts.demandScore));
      const useAppThrowChance =
        pattern.throwInSkill && apparatus ? chance(THROW_IN_SKILL_USE_APPARATUS_CHANCE[apparatus] ?? 0) : 0;
      const frontSideChance =
        pattern.throwInSkill && apparatus ? chance(FRONT_THROW_SIDE_CHANCE[apparatus] ?? 0) : 0;
      out.push({
        pattern,
        saltoCount,
        entry: [],
        saltoIds,
        connectId,
        ...(connectAt !== DEFAULT_CONNECT_AT ? { connectAt } : {}),
        draws: {
          ...ends,
          pressCatch: rand() < chance(ROLL_FINISH_PRESS_CATCH_CHANCE),
          ...(apparatus && TUMBLING_NON_HAND_CATCH_CHANCE[apparatus] && rand() < chance(TUMBLING_NON_HAND_CATCH_CHANCE[apparatus] ?? 0)
            ? { nonHandCatch: true, ...(rand() < chance(TUMBLING_NON_HAND_SIDE_CHANCE[apparatus] ?? 0) ? { nonHandSide: true } : {}) }
            : {}),
          ...(apparatus && rand() < chance(SIDE_THROW_PRESS_CHANCE[apparatus] ?? 0) ? { sideThrow: true } : {}),
          ...(useAppThrowChance > 0 && rand() < useAppThrowChance ? { useAppThrow: true } : {}),
          // 前宙の最中の横投げ（引くのは技の最中に投げる形で、確率を持つ手具だけ。それ以外は乱数を使わない）
          ...(frontSideChance > 0 && rand() < frontSideChance ? { frontSide: true } : {}),
          // 二つ投げの投げタンの横投げ（引くのは二つ投げでリングのときだけ。それ以外は乱数を使わない）
          ...(twoThrow && apparatus && (SIDE_THROW_TWO_THROW_CHANCE[apparatus] ?? 0) > 0 &&
          rand() < chance(SIDE_THROW_TWO_THROW_CHANCE[apparatus] ?? 0)
            ? { twoThrowSide: true }
            : {}),
          twoThrow,
          leftHandThrow,
          backCatch,
          ...(secondThrow ? { secondThrow } : {}),
        },
      });
    }
  };
  AUTO_TUMBLING_PATTERNS.forEach((p) => buildPatternSpecs(p));
  // この形は実施者が少ないので、前方系から入る形の減らし方（`forwardEntryWeight`）を軽くする：
  // 技の最中に受ける形を混ぜる回だけ、1本目を前方系に限った「つなぎ」の候補を別に作って派生元に足す
  // （オーナー 2026-12-07。乱数を引くのはこの回だけ）
  if (keepCatchInSkill && apparatus && CATCH_ON_CONNECT_APPARATUS.includes(apparatus)) {
    const connectPattern = AUTO_TUMBLING_PATTERNS.find((p) => p.id === "connect");
    if (connectPattern) buildPatternSpecs(connectPattern, true);
  }

  // 入りの技は1本目の系統に合わせて配る（投げてから実施する投げタンには付けない）。
  // 入りの技も実施の多さで選ぶ（ロンダート＞バク転＞ハンドスプリング）。
  // 実施が少ない技（ハンドスプリング）は `LIMITED_SKILLS` の重みも掛ける
  const usable = usableSkills(ctxBase);
  const entryUsed = new Map<string, string[]>();
  const entryWeight = (entry: string[]) =>
    entry.reduce(
      (w, id) =>
        w *
        (SKILL_PICK_WEIGHT[id] ?? 1) *
        (LIMITED_SKILLS.includes(id) ? RARE_PICK_WEIGHT : 1) *
        // 入りの技（ロンダート・ハンドスプリング）にもユーザーの倍率を掛ける
        userSkillWeight(opts.skillWeights, id),
      1,
    );
  specs.forEach((spec) => {
    if (spec.pattern.throwCatch && !spec.pattern.throwInSkill) return;
    const category = skillDef(spec.saltoIds[0])?.category ?? CATEGORY.FORWARD;
    const entries = (TUMBLING_ENTRIES[category] ?? [[]]).filter(
      (entry) => entry.length === 0 || usable(entry).length === entry.length,
    );
    const list = entries.length > 0 ? entries : [[]];
    const keys = list.map((_, i) => String(i));
    const weights = Object.fromEntries(list.map((entry, i) => [String(i), entryWeight(entry)]));
    // 実施が少ない技の入りは「ひと回り」の順番では回さない（回すと必ず1本は出てしまう）。
    // 使用済み扱いにしておき、重みだけで引く
    const rare = keys.filter((k) => list[Number(k)].some((id) => LIMITED_SKILLS.includes(id)));
    const used = entryUsed.get(category) ?? [];
    const key = pickDifferent(keys, [...used, ...rare], rand, weights, exp) ?? keys[0];
    used.push(key);
    entryUsed.set(category, used);
    spec.entry = list[Number(key)];
  });

  // **技の最中に受ける形は、ふつうのタンブリングの候補から派生させる。**
  // 受けるのは連鎖の1本目の技（入りのロンダート、または1本目の宙返りが前宙のもの）だけで、
  // 受けたら手具は手元に戻るので**そこから先はそのタンブリングのまま**続く
  // （実施例：投げ→ロンダート（手具を使ったキャッチ）→後方宙返り1回半ひねり→ロンダート→
  // ダイビング前宙）。連鎖のルール・技の重み・前転の付き方は派生元の候補がそのまま持っている
  // ので、この形のために遷移表を書き直す必要はない。
  // **ダイビング前宙(投げ)→側宙／転宙→キャッチ**：技の最中に投げる候補のうち、投げる技がダイビング前宙の
  // ものから、側宙か転宙を1本足して派生させる（ロンダート→テンポ→ダイビング前宙(投げ)→側宙、
  // テンポを使わずつなぎの後半でダイビング前宙(投げ)→側宙、のどちらも元の候補の連鎖のまま。
  // 転宙は実施が少ない技なので `LIMITED_SKILLS` の重みが評価に効く）。
  // **前宙(投げ)→側宙／転宙→キャッチ**も同じ（例：伸身1回半→前宙(投げ)→側宙→キャッチ。オーナー 2026-11-23）。
  // **前宙以外の前方系**（前方宙返り1回ひねりなど）で投げる形は、投げを**視野外**にして、前宙より少なく
  // （候補1本ごとに `THROW_THEN_SIDE_OTHER_CHANCE`）。続ける技はその技のあとに続けられるものだけ（`nextSaltoOptions`）
  const finishers = [SIDE_SALTO_ID, TENCHU_SKILL_ID].filter(
    (id) => usableSkills(ctxBase)([id]).length === 1,
  );
  if (finishers.length > 0) {
    const sideDerived = specs.flatMap((spec) => {
      if (!spec.pattern.throwInSkill || spec.pattern.catchInSkill || spec.pattern.throwThenSide) return [];
      const ids = spec.saltoIds.slice(0, spec.saltoCount);
      const thrower = ids[ids.length - 1];
      const kind = throwThenSideKind(thrower);
      if (!kind) return [];
      const allowed =
        kind === "diving" ? finishers : finishers.filter((id) => nextSaltoOptions(thrower, junior, opts.future ?? null).includes(id));
      if (allowed.length === 0) return [];
      if (kind === "otherNoView" && !(rand() < chance(THROW_THEN_SIDE_OTHER_CHANCE))) return [];
      const n = ids.length + 1;
      return allowed.map((finish) => ({
        ...spec,
        pattern: {
          ...spec.pattern,
          id: `${spec.pattern.id}Then${finish === SIDE_SALTO_ID ? "Side" : "Tenchu"}`,
          throwThenSide: true,
          ...(kind === "otherNoView" ? { throwThenSideNoView: true } : {}),
          rollFinish: false,
          saltos: { min: n, max: n },
        },
        saltoCount: n,
        saltoIds: [...ids, finish],
      }));
    });
    specs.push(...sideDerived);
  }

  /** 投げ→前方系の宙返り→ロンダート（受け）→後方系 に派生できる候補なら、その候補（できなければ null） */
  const catchOnConnectSpec = (spec: AutoTumblingSpec): AutoTumblingSpec | null => {
    // 投げ→前方系の宙返り→ロンダート（ここで受け）→後方系…（オーナー 2026-12-07。クラブ・リング）。
    // つなぎのロンダートは床に手をつくので受けられる。受けたあとは必ず後方系が続く。
    // リングは横投げ→手具を使ったキャッチ（`CATCH_ON_CONNECT_PRESS_CHANCE`）か通常の投げ→通常のキャッチ、
    // クラブは通常の投げ→通常のキャッチだけ
    if (spec.pattern.throwCatch) return null;
    if (!(apparatus && CATCH_ON_CONNECT_APPARATUS.includes(apparatus) && spec.saltoCount >= 2)) return null;
    const built = buildAutoTumblingSeries(spec, junior).items.filter((it): it is SkillItem => it.kind === "skill");
    const [s0, s1, s2] = built;
    if (
      !s0 ||
      !s1 ||
      !s2 ||
      skillDef(s0.skillId)?.category !== CATEGORY.FORWARD ||
      !skillDef(s0.skillId)?.isSalto ||
      s1.skillId !== ROUNDOFF_SKILL_ID ||
      skillDef(s2.skillId)?.category !== CATEGORY.BACKWARD
    )
      return null;
    const ids = built.map((b) => b.skillId);
    // 前方系で1回ひねり以上を実施する意味は薄いので、難度が上がるほど減らす（オーナー 2026-12-07）。
    // 前宙（B）から1段上がるごとに `CATCH_ON_CONNECT_TWIST_DECAY` を掛けた割合だけ残す（乱数は使わない）
    if ((skillDef(s0.skillId)?.twist?.twist ?? 0) >= 1) {
      const steps = DIFF_VALUE[skillDifficulty(s0.skillId, junior, opts.future ?? null) ?? "B"] - DIFF_VALUE.B;
      if (contentFraction([...ids, "twist"]) >= CATCH_ON_CONNECT_TWIST_DECAY ** steps) return null;
    }
    // 乱数を足すとほかの抽選がずれるので、中身（技の並び）から決める
    const press = apparatus === "ring" && contentFraction(ids) < CATCH_ON_CONNECT_PRESS_CHANCE;
    return {
      ...spec,
      pattern: {
        ...spec.pattern,
        id: `${spec.pattern.id}CatchOnConnect`,
        catchInSkill: true,
        // 受けたあとの後方系を残す（本数を減らしてもロンダートで終わらない）
        saltos: { ...spec.pattern.saltos, min: Math.max(2, spec.pattern.saltos.min) },
      },
      draws: {
        ...spec.draws,
        catchOnSecond: true,
        pressCatch: press,
        sideThrow: press,
        twoThrow: false,
        leftHandThrow: false,
        backCatch: false,
        nonHandCatch: false,
        secondThrow: undefined,
      },
    };
  };
  if (keepCatchInSkill) {
    const derived = specs.flatMap((spec) => {
      // 投げタンの候補からは作らない（投げは1本。受けてから投げる形はここでは提案しない）
      if (spec.pattern.throwCatch) return [];
      const firstSkill = spec.entry[0] ?? spec.saltoIds[0];
      // 投げ→ロンダート→ダイビング前宙（ここで受け）→何か（オーナー 2026-11-24。手具を問わない）。
      // ロンダートの最中は空中なので受けず、ダイビング前宙で受けてそのまま続ける（受けたあとに技が1本以上要る）
      const skills = [...spec.entry, ...spec.saltoIds.slice(0, spec.saltoCount)];
      if (skills[0] === ROUNDOFF_SKILL_ID && skills[1] === DIVE_FRONT_SKILL_ID && skills.length >= 3)
        return [
          {
            ...spec,
            pattern: { ...spec.pattern, id: `${spec.pattern.id}CatchOnDiveFront`, catchInSkill: true },
            draws: {
              ...spec.draws,
              catchOnSecond: true,
              pressCatch: false,
              twoThrow: false,
              leftHandThrow: false,
              backCatch: false,
              nonHandCatch: false,
              secondThrow: undefined,
            },
          },
        ];
      const onConnect = catchOnConnectSpec(spec);
      if (onConnect) return [onConnect];
      if (!CATCH_IN_SKILL_SKILLS.includes(firstSkill)) return [];
      // 投げ→ロンダートで受ける形はリングだけ
      if (firstSkill === ROUNDOFF_SKILL_ID && !(apparatus && CATCH_IN_ROUNDOFF_APPARATUS.includes(apparatus))) return [];
      // 押さえつけて受けるのは床に手をつくロンダートの最中だけ（実施例。クラブ・リング）
      const pressCatch =
        firstSkill === ROUNDOFF_SKILL_ID &&
        !!apparatus &&
        hasTwoThrow(apparatus) &&
        rand() < chance(CATCH_IN_SKILL_PRESS_CHANCE);
      return [
        {
          ...spec,
          pattern: { ...spec.pattern, id: `${spec.pattern.id}CatchInSkill`, catchInSkill: true },
          draws: {
            ...spec.draws,
            pressCatch,
            // 二つ投げ（2つとも空中では押さえつけられない）・左手投げ・背面キャッチ・
            // 手以外のキャッチ・連続投げは、どれも投げタンのキャッチアイテム側の抽選なので使わない
            twoThrow: false,
            leftHandThrow: false,
            backCatch: false,
            nonHandCatch: false,
            secondThrow: undefined,
          },
        },
      ];
    });
    specs.push(...derived);
    // 前方系に限って作った派生元（`connectSources`）は、この形になれるものだけを足す
    connectSources.forEach((spec) => {
      const d = catchOnConnectSpec(spec);
      if (d) specs.push(d);
    });
  }

  // **2つ投げてから跳ぶ形は、投げてから前転で着地する投げタンの候補から派生させる**。
  // 投げタンの補正（+1）無しでC難度以上の前方系が1本目の候補だけ（技の重み・連鎖のルールは派生元のまま）
  if (
    apparatus &&
    hasTwoThrow(apparatus) &&
    canUseSideThrow(apparatus) &&
    rand() < chance(airPairTumChance(opts.targetScore))
  ) {
    const minValue = DIFF_VALUE[AIR_PAIR_TUM_MIN_DIFF];
    const derived = specs.flatMap((spec) => {
      if (spec.pattern.id !== "throwRoll" || spec.pattern.catchInSkill) return [];
      const id = spec.saltoIds[0] ?? "";
      if (skillDef(id)?.category !== CATEGORY.FORWARD) return [];
      if (DIFF_VALUE[skillDifficulty(id, junior, opts.future ?? null) ?? "A"] < minValue) return [];
      // 前転でつなぐかは半々（つながないときはそのままキャッチ）
      const roll = rand() < chance(AIR_PAIR_TUM_ROLL_CHANCE);
      // 最後の受け：リングは手以外・視野外もある（引かない手具では乱数を使わない）
      const lastP = AIR_PAIR_TUM_LAST_CATCH[apparatus];
      const lastDraw = lastP ? rand() : 1;
      const airLastCatch =
        lastP && lastDraw < chance(lastP.nonhand)
          ? ("nonhand" as const)
          : lastP && !roll && lastDraw < chance(lastP.nonhand) + chance(lastP.noview)
            ? ("noview" as const)
            : undefined;
      return [
        {
          ...spec,
          pattern: { ...spec.pattern, id: "throwRollAirPair", airPairSide: true, rollFinish: roll },
          draws: {
            ...spec.draws,
            // 受け方はこの形で決まっている（通常のキャッチ→手具を使ったキャッチ）。
            // 二つ投げ・左手投げ・背面・手以外・連続投げは付けない
            pressCatch: false,
            sideThrow: false,
            twoThrow: false,
            twoThrowSide: false,
            leftHandThrow: false,
            backCatch: false,
            nonHandCatch: false,
            nonHandSide: false,
            secondThrow: undefined,
            ...(airLastCatch ? { airLastCatch } : {}),
          },
        },
      ];
    });
    specs.push(...derived);
    // 延長形（上限5.0以上で徐々に）：同じ元の候補から、背面の連続投げを足した別案も候補にする
    if (rand() < chance(airPairTumExtraChance(opts.targetScore))) {
      specs.push(
        ...derived.map((d, i) => ({
          ...d,
          pattern: { ...d.pattern, id: "throwRollAirPairExtra" },
          draws: { ...d.draws, airLastCatch: undefined, airExtra: i % 2 === 0 ? ("regrab" as const) : ("plain" as const) },
        })),
      );
    }
  }

  // **前宙の最中に2つ目を視野外で投げる形**（投げ→前宙（視野外投げ）→B難度の前方系・側方系→
  // キャッチ→キャッチ）。前宙の前には何も入れず、2本目は前宙のあとに続けられるB難度から引く
  if (
    apparatus &&
    hasTwoThrow(apparatus) &&
    rand() < chance(airThrowInSkillChance(opts.targetScore))
  ) {
    const FIRST = "b_front";
    const usableIds = usableSkills(ctxBase);
    const weights = saltoWeights(FIRST, junior, apparatus, opts.future ?? null, opts.skillWeights);
    const seconds = nextSaltoOptions(FIRST, junior, opts.future ?? null).filter(
      (id) =>
        // B難度の前方系・側方系、またはきりもみ転回（オーナー指定）
        (id === AIR_THROW_IN_SKILL_ALSO ||
          (skillDifficulty(id, junior, opts.future ?? null) === "B" &&
            [CATEGORY.FORWARD, CATEGORY.SIDE].includes(skillDef(id)?.category as never))) &&
        usableIds([FIRST, id]).length === 2,
    );
    if (usableIds([FIRST]).length === 1 && seconds.length > 0) {
      const pattern: AutoTumblingPattern = {
        id: "airThrowInSkill",
        saltos: { min: 2, max: 2 },
        connect: false,
        throwCatch: true,
        rollFinish: false,
        airThrowInSkill: true,
      };
      const used: string[] = [];
      for (let v = 0; v < AIR_THROW_IN_SKILL_VARIANTS; v++) {
        const second = pickDifferent(seconds, used, rand, weights, exp);
        if (!second) break;
        used.push(second);
        specs.push({
          pattern,
          saltoCount: 2,
          entry: [],
          saltoIds: [FIRST, second],
          connectId: "",
          draws: {
            backwardEnd: true,
            rareEnd: true,
            layoutAfterConnect: true,
            backToForwardThrow: false,
            roll: 1,
            pressCatch: false,
            twoThrow: false,
            leftHandThrow: false,
            backCatch: false,
          },
        });
      }
    }
    // 投げ→C難度の前方系→きりもみ（視野外投げ）→キャッチ→キャッチ。1本目はきりもみ転回にしない
    const firstWeights = saltoWeights("", junior, apparatus, opts.future ?? null, opts.skillWeights);
    const firsts = SKILL_LIST.filter(
      (sk) =>
        sk.category === CATEGORY.FORWARD &&
        sk.isSalto &&
        !AIR_KIRIMOMI_FIRST_EXCLUDED.includes(sk.id) &&
        DIFF_VALUE[skillDifficulty(sk.id, junior, opts.future ?? null) ?? "A"] ===
          DIFF_VALUE[AIR_KIRIMOMI_FIRST_MIN_DIFF] &&
        usableIds([sk.id, AIR_KIRIMOMI_SKILL_ID]).length === 2,
    ).map((sk) => sk.id);
    if (firsts.length > 0) {
      const pattern: AutoTumblingPattern = {
        id: "airThrowAtKirimomi",
        saltos: { min: 2, max: 2 },
        connect: false,
        throwCatch: true,
        rollFinish: false,
        airThrowAtKirimomi: true,
      };
      const usedFirsts: string[] = [];
      for (let v = 0; v < AIR_KIRIMOMI_VARIANTS; v++) {
        const first = pickDifferent(firsts, usedFirsts, rand, firstWeights, exp);
        if (!first) break;
        usedFirsts.push(first);
        specs.push({
          pattern,
          saltoCount: 2,
          entry: [],
          saltoIds: [first, AIR_KIRIMOMI_SKILL_ID],
          connectId: "",
          draws: {
            backwardEnd: true,
            rareEnd: true,
            layoutAfterConnect: true,
            backToForwardThrow: false,
            roll: 1,
            pressCatch: false,
            twoThrow: false,
            leftHandThrow: false,
            backCatch: false,
          },
        });
      }
    }
  }

  const limit = Math.max(0, opts.limit ?? specs.length);
  return shuffled(specs, rand).slice(0, limit);
}

export interface AutoTumblingOptions {
  junior?: boolean;
  /** 十年後モードの上限難度（"F" / "G"）。F・G難度の技も候補に含める。 */
  future?: FutureLevel;
  /**
   * 組む手具。単発で高難度な技の出やすさが手具で変わる
   * （`APPARATUS_HIGH_DIFFICULTY_WEIGHT`：リングは重く持ったままひねりにくい）。
   */
  apparatus?: ApparatusKey;
  /**
   * 基本的な構成の選手か（低いDスコアを狙う構成）。
   * Dスコアの低い選手は、ルールの要求を満たしきれない単純なタンブリングを実施する：
   * ロンダート→宙返り1本で終わり／三宙なし（2本まで）／つなぎなし／D難度なし。
   * ただの後方宙返りのような基本技も普通に実施するので、稀な技の重み付けもしない。
   */
  basicLevel?: boolean;
  /**
   * 狙うDスコアの上限（`maxScore`）。後ろ向きで終わる後方宙返りで終わる確率に使う
   * （`backwardEndChance`）。未指定＝上限なしは難度を狙いきる構成として扱う。
   */
  targetScore?: number | null;
  /**
   * **要求するDスコアの下限**（`minScore`）。実施例の無い投げ受け（背面キャッチ・左手投げ）は
   * 要求値が上がるほど出やすくする（`unseenShapeChance`）。
   */
  demandScore?: number | null;
  /**
   * 使ってよい転回技のid。登録テンプレートに出てくる技を渡すと、その選手が
   * 実際に実施している技だけで組み立てる（技そのものではなく**組み合わせ**を自動化する）。
   * 未指定・空なら技の一覧すべてを使う。
   */
  skillIds?: string[];
  /**
   * **珍しさ**（0〜100、既定50）。抽選の重みと0〜1の確率にまとめて掛かる
   * （`rarityExponent` / `rarityChance`）。0＝最も遷移しやすい形だけ、
   * 50＝実測どおり、100＝珍しい形を優先。
   */
  rarity?: number;
  /**
   * ユーザーが設定した技ごとの倍率（`skillWeights.ts`）。実測の重みの上に掛かる。
   * 0 にした技は候補に出てこない。
   */
  skillWeights?: SkillWeightStore;
  /** 乱数（テスト用に差し替え可能） */
  random?: () => number;
  /** 作る候補の数の上限（既定＝形 × 宙返りの組み合わせ） */
  limit?: number;
}

/** 1つの形につき作る候補の数（宙返りの種類を変えた別案） */
export const AUTO_TUMBLING_VARIANTS = 5;

/**
 * 構成のなかで実際に使っている転回技のid。
 * 自動生成のタンブリングをこの範囲に絞ると、その選手が実施できる技だけで組める。
 * 徒手として入れた転回技（側転・きりもみ等）も実施している技なので含める。
 */
export function usedSkillIds(list: Series[]): string[] {
  const ids = new Set<string>();
  list.forEach((ser) =>
    ser.items.forEach((item) => {
      if (item.kind === "skill" && item.skillId) ids.add(item.skillId);
      if (item.kind === "motion" && skillDef(item.motionId)) ids.add(item.motionId);
    }),
  );
  return [...ids];
}

/**
 * ランダム生成の候補として渡す自動生成のタンブリング。
 * 組み立てた内容（`spec`）を持たせて、生成側が宙返りの本数を調整できるようにする。
 */
export interface AutoTumblingTemplate extends SeriesTemplate {
  auto: true;
  apparatus: ApparatusKey;
  spec: AutoTumblingSpec;
}

const autoTemplate = (
  apparatus: ApparatusKey,
  spec: AutoTumblingSpec,
  id = newTemplateId(),
): AutoTumblingTemplate => ({
  id,
  name: autoTumblingName(spec),
  apparatus,
  updatedAt: 0,
  auto: true,
  spec,
  // 手具が1つの種目では投げている間に手具操作ができないので、その手具に合わせて落とす
  series: withNonHandKinds(stripForApparatus([buildAutoTumblingSeries(spec)], apparatus)[0], apparatus),
});

/** 自動生成のタンブリングを、ランダム生成の候補（シリーズテンプレート）として返す */
export function autoTumblingTemplates(
  apparatus: ApparatusKey,
  opts: AutoTumblingOptions = {},
): AutoTumblingTemplate[] {
  return autoTumblingSpecs({ apparatus, ...opts }).map((spec) => autoTemplate(apparatus, spec));
}

/** 自動生成のタンブリングの候補か */
export function isAutoTumblingTemplate(t: SeriesTemplate): t is AutoTumblingTemplate {
  return !!t.auto && Array.isArray((t as AutoTumblingTemplate).spec?.saltoIds);
}

/** 宙返りの本数だけを変えた候補。形の範囲外・組み立てた本数より多い・変化なしなら null。 */
export function withSaltoCount(t: AutoTumblingTemplate, saltoCount: number): AutoTumblingTemplate | null {
  if (saltoCount === t.spec.saltoCount) return null;
  if (!saltoCountRange(t.spec.pattern).includes(saltoCount)) return null;
  if (saltoCount > t.spec.saltoIds.length) return null;
  // 連続の終わり方・投げる位置は、候補を作ったときの抽選に従う
  const connectAt = t.spec.connectAt ?? DEFAULT_CONNECT_AT;
  if (!chainEndsOk(t.spec.pattern, t.spec.saltoIds, saltoCount, connectAt, t.spec.draws, t.spec.connectId))
    return null;
  return autoTemplate(t.apparatus, { ...t.spec, saltoCount }, t.id);
}
