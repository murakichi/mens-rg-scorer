// =====================================================================
// タンブリングの選ばれやすさ（重み）と抽選の確率
//
// 「できる／できない」は `tumblingChain.ts`。ここに置くのは**どれくらいの頻度で
// 実施されるか**だけで、実際の演技での多さをそのまま数にしたもの：
//  - 単発で高難度な技ほど実施回数も頻度も少ない（`SALTO_DIFFICULTY_WEIGHT`）
//  - 同じ難度でも技によって実施の多さが違う（`SKILL_PICK_WEIGHT`）
//  - ハンドスプリング・転宙は実施が少なく、演技内で1回まで（`LIMITED_SKILLS`）
//  - Dスコアの低い選手と上級者では終わり方・入り方が変わる（狙うDスコアで減衰させる）
// 値はすべて**実測して決めた**もので、根拠は `app-scoring-spec.md` と work-logs に残す。
// =====================================================================

import {
  ANY_SKILL_FLOW,
  JUNIOR_SKILL_DIFFICULTY,
  CATEGORY,
  DIFF_VALUE,
  ROUNDOFF_SKILL_ID,
  isBackwardSalto,
  maxDiff,
  skillDef,
  skillDifficulty,
  skillOptions,
} from "./constants";
import {
  AFTER_BACK_LAYOUT_BACKWARD_SALTOS,
  AFTER_BACK_LAYOUT_SALTOS,
  AFTER_BACK_LAYOUT_HALF_SALTOS,
  isBackLayoutHalf,
  CHAIN_END_SKILLS,
  DIFFICULTY_RISE_AFTER,
  TEMPO_SKILL_ID,
  TEMPO_SKILLS,
  SIDE_SALTO_ID,
  TEMPO_TWIST_SKILL_ID,
  TENCHU_SKILL_ID,
  endsFacingBackward,
  isBackLayoutSalto,
  isForwardSalto,
  noRollAfter,
} from "./tumblingChain";
import type { AutoTumblingPattern } from "./tumblingPatterns";
import type { ApparatusKey, Difficulty, FutureLevel } from "./types";
import type { SkillWeightStore } from "./skillWeights";

/**
 * 投げタンのキャッチのあとに**連続投げ**を続ける確率。現実にあり得る形で、
 * 投げてから宙返りを実施する形（`throwRoll`・`throwSalto`）のほうが、
 * 宙返りの最中に投げる形（`throwInSkill`）より多い。
 */
export const PAIR_AFTER_THROW_FIRST_CHANCE = 0.5;

export const PAIR_AFTER_THROW_IN_SKILL_CHANCE = 0.2;

/**
 * その形で投げタンのキャッチのあとに連続投げを続ける確率。
 * 技の最中に受ける形（`catchInSkill`）は、受けたあとタンブリングの連鎖がそのまま続いて
 * シリーズが終わるので、さらに投げ受けを足さない。
 */
export const pairAfterChance = (pattern: AutoTumblingPattern): number =>
  pattern.catchInSkill
    ? 0
    : pattern.throwInSkill
      ? PAIR_AFTER_THROW_IN_SKILL_CHANCE
      : PAIR_AFTER_THROW_FIRST_CHANCE;

/**
 * 投げタンの投げを**二つ投げ**にする確率（クラブ・リングだけ）。
 * 立って両方の手具を投げてからタンブリングし、2つ同時キャッチで受ける形。
 * 必須投げ（二つ投げ）と転回系の投げ受けを1シリーズで両方満たせる。
 * 技の最中に投げる形（`throwInSkill`）では使わない：宙返りの最中に両方を投げるのは実施されないし、
 * 必須投げは投げアイテムにしか付かない。
 */
export const TWO_THROW_IN_TUMBLING_CHANCE = 0.3;

/**
 * 投げタンの着地を前転でつないだあと、**手具を使ったキャッチ（押さえつけ）**で受ける確率。
 * クラブ・リングは転がり・前転のあと押さえつけて受けるのが定番
 * （スティック・ロープは手具が1つなので `stripForApparatus` が落とす）。
 */
export const ROLL_FINISH_PRESS_CATCH_CHANCE = 0.5;

/**
 * 後ろ向きで終わる後方宙返りで**終わってよい確率**。狙うDスコアが上がるほど指数的に
 * 下がり（1点ごとに半分）、複数のシリーズで連続技を検討するレベルで0になる。
 * 0になる水準は必須要素をすべて満たしにいくのと同じ3.0点
 * （`generate.ts` の `REQUIRE_ALL_ELEMENTS_MIN_SCORE` と同じ考え方）。
 */
export const BACKWARD_END_ZERO_SCORE = 3.0;

export const BACKWARD_END_DECAY = 0.5;

export function backwardEndChance(targetScore?: number | null): number {
  // 上限を指定しない＝難度を狙いきる構成なので実施しない
  if (targetScore == null) return 0;
  if (targetScore >= BACKWARD_END_ZERO_SCORE) return 0;
  return BACKWARD_END_DECAY ** Math.max(0, targetScore);
}

/** 稀な終わり方をしてよい確率 */
export const RARE_CHAIN_END_CHANCE = 0.1;

/**
 * **つなぎ技のあとに後方伸身宙返り系を1本だけ**実施して終わる形
 * （2回半ひねり→ロンダート→後方伸身1回半ひねり など）は、上級者ではあまり実施されない。
 * あり得ない並びではないので `LAYOUT_AFTER_CONNECT_CHANCE` の確率では許し、
 * それ以外は**もう1本（前方系）続ける**（後方伸身の後は `AFTER_BACK_LAYOUT_SALTOS`）。
 * Dスコアの低い選手（`basicLevel`）はそのまま終わってよい。
 */
export const LAYOUT_AFTER_CONNECT_CHANCE = 0.1;

export const CONNECT_AT_SECOND_CHANCE = 0.4;

/**
 * **前方系の宙返りで終わったあとは、大抵そのまま前転をする**
 * （後方系→前方系の連続でも同じ）。前宙だけは前転のありなし両方あるので半々
 * （`ROLL_AFTER_FRONT_CHANCE`）、それ以外の前方系（前方1回ひねり・伸身前宙など）は
 * ほぼ必ず前転をする（`ROLL_AFTER_FORWARD_CHANCE`）。
 * 首から背中に着地する技（とび前転・きりもみ系＝`CHAIN_END_SKILLS`）と
 * 側宙・後ろ向きで終わる技のあとは前転をしない（`noRollAfter`）。
 */
export const FRONT_SALTO_ID = "b_front";

export const ROLL_AFTER_FORWARD_CHANCE = 0.9;

export const ROLL_AFTER_FRONT_CHANCE = 0.5;

/**
 * **前向きで終わる後方宙返り**（半ひねり系・ダイビング前宙）のあとは、前転・そのまま終了・前宙
 * どれも普通に実施される（つなぎの後半に抱え込みを実施したときもこれ）。
 */
export const ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE = 0.5;

/**
 * **切り返し**（後ろ向きで終わる宙返りから前方系を実施する並び）のあとは前転をしないことが多い。
 */
export const ROLL_AFTER_SWITCH_CHANCE = 0.2;

export function rollAfterChance(id: string, prevId?: string): number {
  const def = skillDef(id);
  if (!def?.isSalto) return 0;
  // 首から背中に着地する技（とび前転・きりもみ系）・側宙・後ろ向きで終わる技のあとは何もしない
  if (noRollAfter(id) || CHAIN_END_SKILLS.includes(id)) return 0;
  // 前向きで終わる後方宙返り（`noRollAfter` を通っているので半ひねり系・ダイビング前宙だけ）
  if (def.category === CATEGORY.BACKWARD) return ROLL_AFTER_BACK_FORWARD_LANDING_CHANCE;
  if (def.category !== CATEGORY.FORWARD) return 0;
  // 切り返し（後ろ向きで終わる宙返り→前方系）のあとは前転をしないことが多い
  if (prevId && endsFacingBackward(prevId)) return ROLL_AFTER_SWITCH_CHANCE;
  return id === FRONT_SALTO_ID ? ROLL_AFTER_FRONT_CHANCE : ROLL_AFTER_FORWARD_CHANCE;
}

/**
 * **タンブリング中に投げる投げタン（`throwInSkill`）は上級者だけが実施する**。
 *
 * 宙返りの最中に手具を離すので、投げてから跳ぶ形（投げ→前方系→前転→キャッチ）より
 * ずっと難しい。候補の数はほぼ半々（投げタン18本中8本）なのに、**生成結果では
 * 上級者側の多数派になっていた**（実測：上限3.0 で 20構成中11本、3.5以上で 12〜14本）。
 * `chainThrowInSkill` が三宙と投げタンを1本のシリーズで両立してシリーズを1本節約するので、
 * 貪欲法が必ず拾ってしまう — 「頻度は2か所で決まる」のいつもの形。
 *
 * なので**候補に混ぜるかどうかを1回の抽選で決める**（形ごとに引くと生き残りを貪欲法が拾う。
 * `verticalThreeChance` と同じ考え方）。要求する上限（`targetScore` ＝ `maxScore`）が
 * `THROW_IN_SKILL_MIN_SCORE`（4.0 ＝ 全日本の上位帯。オーナー指定）未満なら実施しない＝
 * **上級者のみ**。それ以上でも
 * `THROW_IN_SKILL_CHANCE` に抑えて、**投げてから跳ぶ形より少なく**する
 * （上限の指定が無ければ最上位とみなす）。珍しさのつまみも通す。
 */
export const THROW_IN_SKILL_MIN_SCORE = 4.0;

export const THROW_IN_SKILL_CHANCE = 0.4;

export const throwInSkillChance = (targetScore?: number | null): number =>
  targetScore != null && targetScore < THROW_IN_SKILL_MIN_SCORE ? 0 : THROW_IN_SKILL_CHANCE;

/**
 * **2つ投げてから跳ぶ投げタン（`airPairSide`）**：投げ→横投げ→前方系→（前転）→キャッチ→
 * 手具を使ったキャッチ。クラブ・リングだけ。**宙返りは投げタンの補正（+1）無しでC難度以上の
 * 前方系**（`AIR_PAIR_TUM_MIN_DIFF`）で、上級者の形なので要求する上限が
 * `AIR_PAIR_TUM_MIN_SCORE`（4.0。オーナー指定）未満では出さない。候補に混ぜるかは生成ごとに1回
 * 引く（形ごとに引くと生き残りを貪欲法が拾う）。2つ目の投げのあとは前転を入れる／入れないが半々。
 */
export const AIR_PAIR_TUM_MIN_SCORE = 4.0;
export const AIR_PAIR_TUM_CHANCE = 0.6;
export const AIR_PAIR_TUM_MIN_DIFF = "C" as const;
export const AIR_PAIR_TUM_ROLL_CHANCE = 0.5;
/**
 * 最後の受けを手具を使ったキャッチ以外にする確率（リングだけ）。手具を使ったキャッチ・手以外のキャッチ・
 * 視野外のキャッチは同時に実施できない組（手具を使った×手以外は排他）か実施しない組なので、
 * 3つのうち1つを選ぶ。視野外は前転の直後には受けない（`noViewCatchAfterRoll`）ので前転なしのときだけ。
 */
export const AIR_PAIR_TUM_LAST_CATCH: Partial<Record<ApparatusKey, { nonhand: number; noview: number }>> = {
  ring: { nonhand: 0.25, noview: 0.25 },
};
/**
 * 上限が高く、基本の形では上限を満たせないときの**延長形**（5.0以上で徐々に。オーナー指定）：
 *  - `regrab`：1つ目を受けたあと、2つ目を受ける前に、1つ目を背面投げ→背面キャッチ（連続投げ）してから
 *    手具を使ったキャッチ。投げ→横投げ→前方系→（前転）→キャッチ→背面投げ→背面キャッチ→手具を使ったキャッチ
 *  - `plain`：2つ目を横投げでなく通常の投げにして、通常のキャッチで2つとも受け、
 *    そのまま背面投げ→背面キャッチ
 * 次々に投げる加点と連続投げの加点は同じ「難易度の高い連続した投げ受け」（最大0.10点）なので
 * 重ならない（`seriesBonus` は演技全体で1回）。確率は `AIR_PAIR_TUM_EXTRA_MIN_SCORE` から
 * `AIR_PAIR_TUM_EXTRA_FULL_SCORE` にかけて 0 → `AIR_PAIR_TUM_EXTRA_CHANCE` に上げる（上限なしは満額）。
 */
export const AIR_PAIR_TUM_EXTRA_MIN_SCORE = 5.0;
export const AIR_PAIR_TUM_EXTRA_FULL_SCORE = 7.0;
export const AIR_PAIR_TUM_EXTRA_CHANCE = 0.5;
export const airPairTumExtraChance = (targetScore?: number | null): number => {
  if (targetScore == null) return AIR_PAIR_TUM_EXTRA_CHANCE;
  if (targetScore < AIR_PAIR_TUM_EXTRA_MIN_SCORE) return 0;
  const t = Math.min(1, (targetScore - AIR_PAIR_TUM_EXTRA_MIN_SCORE) / (AIR_PAIR_TUM_EXTRA_FULL_SCORE - AIR_PAIR_TUM_EXTRA_MIN_SCORE));
  return AIR_PAIR_TUM_EXTRA_CHANCE * Math.max(0.2, t);
};
/**
 * **前宙の最中に2つ目を視野外で投げる形**（`airThrowInSkill`）：投げ→前宙（視野外投げ）→
 * B難度の前方系・側方系→キャッチ→キャッチ。クラブ・リングだけ、要求する上限が
 * `AIR_THROW_IN_SKILL_MIN_SCORE`（4.0。オーナー指定）以上のとき、生成ごとに1回
 * `AIR_THROW_IN_SKILL_CHANCE` で候補に混ぜる。前宙の前には何も入れない。
 */
export const AIR_THROW_IN_SKILL_MIN_SCORE = 4.0;
export const AIR_THROW_IN_SKILL_CHANCE = 1;
/** 前宙の最中の視野外投げの候補の数（B難度の2本目は技ごとに別案） */
export const AIR_THROW_IN_SKILL_VARIANTS = 4;
/** 2本目はB難度の前方系・側方系のほか、きりもみ転回でもよい（オーナー指定） */
export const AIR_THROW_IN_SKILL_ALSO = "c_kirimomiten";
/**
 * **きりもみの最中に2つ目を視野外で投げる形**（`airThrowAtKirimomi`）：投げ→C難度の前方系
 * （補正無し）→きりもみ（視野外投げ）→キャッチ→キャッチ。条件と抽選は `airThrowInSkill` と同じ
 * （クラブ・リング、要求する上限4.0以上）。1本目は**きりもみ転回にしない**（オーナー指定）。
 */
export const AIR_KIRIMOMI_SKILL_ID = "b_kirimomi";
export const AIR_KIRIMOMI_FIRST_MIN_DIFF = "C" as const;
export const AIR_KIRIMOMI_FIRST_EXCLUDED = ["c_kirimomiten"];
export const AIR_KIRIMOMI_VARIANTS = 3;
export const airThrowInSkillChance = (targetScore?: number | null): number =>
  targetScore != null && targetScore < AIR_THROW_IN_SKILL_MIN_SCORE ? 0 : AIR_THROW_IN_SKILL_CHANCE;

export const airPairTumChance = (targetScore?: number | null): number =>
  targetScore != null && targetScore < AIR_PAIR_TUM_MIN_SCORE ? 0 : AIR_PAIR_TUM_CHANCE;

/**
 * **タンブリング中に受ける投げタン（`catchInSkill`）**。実施する水準はタンブリング中の投げと
 * 同じ（`THROW_IN_SKILL_MIN_SCORE` 以上）で、**頻度はそれより低い**（オーナー指定）。
 * 抽選の形も同じ — 候補に混ぜるかどうかを生成ごとに1回だけ引く。
 */
export const CATCH_IN_SKILL_CHANCE = 0.2;

export const catchInSkillChance = (targetScore?: number | null): number =>
  targetScore != null && targetScore < THROW_IN_SKILL_MIN_SCORE ? 0 : CATCH_IN_SKILL_CHANCE;

/**
 * **自動生成で「技の最中に受け」を付ける技**（オーナー指定）。ロンダートと前宙だけ。
 * 入力画面はどの技にも付けられる（規則が禁じていないので制限しない）——
 * ここは「実際に実施される形だけを提案する」という生成側の住み分け。
 *
 * 受けるのは**連鎖の1本目**（手具が空中にあるのはそこまでなので、受ける前に置けるものは無い）。
 * 受けたら手具は手元に戻るので、**そこから先はただのタンブリングの連鎖**として続く
 * （実施例：投げ→ロンダート（手具を使ったキャッチ）→後方宙返り1回半ひねり→ロンダート→
 * ダイビング前宙）。採点側も受けた直後に転回技が続くなら1本の投げタンとして扱う
 * （`catchSkillContinues`）。
 */
export const CATCH_IN_SKILL_SKILLS = [ROUNDOFF_SKILL_ID, FRONT_SALTO_ID];
/**
 * **ロンダートの最中に受ける**形を生成する手具（実施例はリング。オーナー 2026-11-18：リングでのみ生成）。
 * 前宙の最中に受ける形は手具を問わない。
 */
export const CATCH_IN_ROUNDOFF_APPARATUS: ApparatusKey[] = ["ring"];

/**
 * **投げ→前方系の宙返り→ロンダート（ここで受け）→後方系…**を生成する手具（オーナー 2026-12-07）。
 * つなぎのロンダートの最中に受け、そのまま後方系に続ける。上級者だけ（`catchInSkillChance` と同じ抽選）。
 * リングは横投げ→手具を使ったキャッチか通常の投げ→通常のキャッチ、クラブは通常の投げ→通常のキャッチだけ。
 */
export const CATCH_ON_CONNECT_APPARATUS: ApparatusKey[] = ["ring", "clubs"];
/** リングでこの形を横投げ→手具を使ったキャッチにする確率（残りは通常の投げ→通常のキャッチ） */
export const CATCH_ON_CONNECT_PRESS_CHANCE = 0.5;
/**
 * この形は実施者が少ないので、前方系から入る形の減らし方（`forwardEntryWeight`）を軽くする（オーナー 2026-12-07）：
 * 技の最中に受ける形を混ぜる回だけ、1本目を前方系に限ったつなぎの候補をこの本数だけ別に作り、派生元に足す。
 */
export const CATCH_ON_CONNECT_EXTRA_SOURCES = 2;
/**
 * この形の1本目を1回ひねり以上の前方系にする割合（オーナー 2026-12-07：実施する意味が薄い）。
 * 前宙（B）から難度が1段上がるごとにこの値を掛ける（前方宙返り1回ひねりC 0.5／伸身前宙1回ひねりD 0.25／2回ひねりE 0.125）。
 */
export const CATCH_ON_CONNECT_TWIST_DECAY = 0.5;

/**
 * 技の最中の受けを**手具を使ったキャッチ（押さえつけ）**にする確率（クラブ・リングだけ）。
 * 実施例（リング）は床に手をつくロンダートの最中に押さえつけて受ける形なので、
 * **ロンダートで受けるときだけ**引く（前宙の最中には提案しない）。
 * 押さえつけて受ける投げは横投げのことが多いので、横投げを付けるかは
 * 既存の `SIDE_THROW_PRESS_CHANCE` の抽選（`draws.sideThrow`）をそのまま使う。
 *
 * 0.2 はオーナー指定（候補の5本に1本。残りはタグなしでふつうに受ける）。
 *
 * **技の最中の受けに付ける受け方はこれだけ**（オーナー指定）— 視野外のキャッチ・
 * 手以外のキャッチは現実的でないので自動生成では付けない（入力画面では付けられる）。
 */
export const CATCH_IN_SKILL_PRESS_CHANCE = 0.2;

/**
 * 宙返りの途中で投げる投げタン（`throwInSkill`）の投げに**手具を使った投げ**を付ける確率（クラブだけ）。
 * 実施は少ないので低くする。視野外の投げ（きりもみ）には付けない。
 * 手具を使った投げ＋横投げ（視野外でない）は手具を使ったキャッチ（押さえつけ）で受けてよい
 * （受けは通常の抽選 `ROLL_FINISH_PRESS_CATCH_CHANCE` / `draws.sideThrow` に従う）。
 */
export const THROW_IN_SKILL_USE_APPARATUS_CHANCE: Partial<Record<ApparatusKey, number>> = { clubs: 0.25 };

/**
 * 宙返りの途中で投げる投げタン（`throwInSkill`）で、**ロンダートから入る**
 * （＝後方系の宙返りから始める）ことを優先する重み。
 */
export const THROW_IN_SKILL_ROUNDOFF_WEIGHT = 3;

/**
 * ロンダートから入る（＝後方系の宙返りから始める）ことを優先する重み。投げタンに限らず
 * 通常のタンブリングもロンダート入りがいちばん多い。**上乗せの優先**は目標Dスコアで減衰させる
 * （1点ごとに `ROUNDOFF_ENTRY_DECAY` 倍、1未満にはしない）：低いDスコアでは組み方の幅が狭く、
 * ロンダート→宙返り1本がほぼ唯一の形になるため。
 * 高いDスコアで前方系入りが増えないようにするのはこの減衰ではなく `forwardEntryWeight` の役割。
 * 低いDスコアでつなぎ技を満たす形（ロンダート→宙返り→つなぎ→宙返り）はとくに多いので、
 * `ROUNDOFF_ENTRY_CONNECT_MAX_SCORE` 未満のつなぎの形ではさらに優先する。
 * 上限を指定しない＝難度を狙いきる構成では優先しない。
 */
export const ROUNDOFF_ENTRY_WEIGHT = 3;

export const ROUNDOFF_ENTRY_DECAY = 0.7;

export const ROUNDOFF_ENTRY_CONNECT_BOOST = 2;

export const ROUNDOFF_ENTRY_CONNECT_MAX_SCORE = 3.0;

export function roundoffEntryWeight(targetScore?: number | null, connect = false): number {
  if (targetScore == null) return 1;
  const lowConnect = connect && targetScore < ROUNDOFF_ENTRY_CONNECT_MAX_SCORE;
  const base = ROUNDOFF_ENTRY_WEIGHT * (lowConnect ? ROUNDOFF_ENTRY_CONNECT_BOOST : 1);
  return Math.max(1, base * ROUNDOFF_ENTRY_DECAY ** Math.max(0, targetScore));
}

/**
 * **前方系から入る通常のタンブリング**（ロンダートを使わず、助走から前方系の宙返り、または
 * ハンドスプリングから入る形）は、Dスコア0〜1点台の初心者でしか見かけない。
 * 目標Dスコアが `FORWARD_ENTRY_FREE_SCORE` を超えたら一段下げる（`FORWARD_ENTRY_WEIGHT`）。
 *
 * **つなぎの形**（前宙→ロンダート→後方系）は中級者が実施するが、Dスコアが上がるほど
 * 実施しなくなる。段で切らず、`FORWARD_ENTRY_CONNECT_START_SCORE` から `FORWARD_ENTRY_CONNECT_FLOOR_SCORE`
 * まで**なだらかに**下げる（指数補間。床は `FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT`）。
 * 上限を指定しない（難度を狙いきる）ときは床の重み。禁止はしない（重みだけ）。
 * 投げタン（`pattern.throwCatch`）は対象外：投げてから跳ぶ形は手具の滞空時間の都合で
 * 前方系しか実施できず、ここで下げる意味がない。
 */
export const FORWARD_ENTRY_FREE_SCORE = 2.0;

/** つなぎの形の重みを下げ始めるDスコア（前方入りの下げ始めより早い） */
export const FORWARD_ENTRY_CONNECT_START_SCORE = 1.5;

/** つなぎの形が床の重みに届くDスコア（これ以上は一定） */
export const FORWARD_ENTRY_CONNECT_FLOOR_SCORE = 5.0;

/** つなぎの形の、Dスコアが高いときの重み */
export const FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT = 0.1;

export const FORWARD_ENTRY_WEIGHT = 0.2;

export function forwardEntryWeight(targetScore?: number | null, connect = false): number {
  if (connect) {
    if (targetScore == null) return FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT;
    const t = Math.min(
      1,
      Math.max(
        0,
        (targetScore - FORWARD_ENTRY_CONNECT_START_SCORE) /
          (FORWARD_ENTRY_CONNECT_FLOOR_SCORE - FORWARD_ENTRY_CONNECT_START_SCORE),
      ),
    );
    return FORWARD_ENTRY_CONNECT_FLOOR_WEIGHT ** t;
  }
  // 上限を指定しない＝難度を狙いきる構成なので、初心者の形は下げる
  if (targetScore != null && targetScore <= FORWARD_ENTRY_FREE_SCORE) return 1;
  return FORWARD_ENTRY_WEIGHT;
}

/** ダイビング前宙（後方系だが前向きに降りる） */
export const DIVE_FRONT_SKILL_ID = "b_divefront";

/**
 * **後ろ向きに降りる宙返りから、ロンダートを挟まずに後方系を続ける**のは、
 * テンポ系の後を除いて珍しい寄り。禁止はしない。
 *
 * 同じ1つの話だが、効かせる場所は2つに分かれる：
 *  - **後方伸身→後方系**（`AFTER_BACK_LAYOUT_BACKWARD_SALTOS`）は、その位置に前方系
 *    （前宙・きりもみ）も並ぶので、**その位置の辺**を下げれば選ばれにくくなる
 *  - **前方系の半ひねり→後方系**は、その位置に後方系しか並ばない（`skillFlowAfter`）ので
 *    辺を下げても選択は変わらない。後ろ向きに降りる技は連続の最後に置けない
 *    （`canEndChain`）＝その技を選ぶこと自体がこの形を確定させるので、
 *    **技そのものの重み**を下げる（`backLandingForwardWeight`）
 */
export const BACK_TO_BACK_WEIGHT = 0.3;

export function backToBackWeight(prevId: string, id: string): number {
  // テンポの後だけは後方系を続けるのが普通
  if (TEMPO_SKILLS.includes(prevId)) return 1;
  if (!endsFacingBackward(prevId)) return 1;
  return isBackwardSalto(id) ? BACK_TO_BACK_WEIGHT : 1;
}

/** 後ろ向きに降りる**前方系**の宙返り（前宙半ひねりなど）の重み。上の説明を参照 */
export const BACK_LANDING_FORWARD_WEIGHT = 0.3;

export const backLandingForwardWeight = (id: string): number =>
  isForwardSalto(id) && endsFacingBackward(id) ? BACK_LANDING_FORWARD_WEIGHT : 1;

/**
 * 直前の技との**組み合わせ**で少し珍しくなる並び（どの位置・どの形でも効く）。
 * ダイビング前宙は前向きに降りるので前転・そのまま終了・前宙のどれも実施できるが、
 * そのうち**前宙を続ける**のは少ない。
 */
export const RARE_SALTO_PAIRS: { prev: string; next: string; weight: number }[] = [
  { prev: DIVE_FRONT_SKILL_ID, next: FRONT_SALTO_ID, weight: 0.3 },
];

export const saltoPairWeight = (prevId: string, id: string): number =>
  RARE_SALTO_PAIRS.find((x) => x.prev === prevId && x.next === id)?.weight ?? 1;

/**
 * **切り返し**（後ろ向きで終わる宙返り→前方系）**からの側宙**は少し珍しい寄りの並び。
 * 禁止はせず、その位置の側宙だけ下げる（`ROLL_AFTER_SWITCH_CHANCE` と同じ「切り返し」の定義）。
 */
export const SWITCH_SIDE_SALTO_WEIGHT = 0.3;

/**
 * つなぎ技のあとの宙返りに**後方のハーフ（半ひねり）**を使うことは、つなぎの**前**の
 * 宙返りで使うことに比べて少ない。禁止はしない。
 * 技を並べず `twist` で判定するのは、1つ下げると隣が繰り上がるのを防ぐため
 * （`THROW_IN_TWIST_SALTO_WEIGHT` と同じ理由）。
 */
export const CONNECT_FINISH_HALF_WEIGHT = 0.3;

/** 後方の半ひねり（ハーフ）か */
export const isBackHalfTwistSalto = (id: string): boolean => {
  const twist = skillDef(id)?.twist;
  return !!twist && twist.base === "back" && twist.twist === 0.5;
};

/**
 * 側宙の実施中に投げる構成の重み。クラブでの練習動画はあるが、実戦で使われた記録は
 * 無いので稀。連続の最後で投げる形（`throwInSkill`）で側宙を引く確率を下げる。
 */
export const THROW_IN_SIDE_SALTO_WEIGHT = 0.1;

/**
 * **その技の実施中に投げるのが稀**な宙返りの重み（連続の最後で投げる形だけに効く）。
 * きりもみ転回は側宙と同じ扱い：首から背中にかけて着地する技なので、その最中に投げた例は無い。
 * ここを下げないと、側宙を下げたぶんきりもみ転回が繰り上がってしまう
 * （実測：`chainThrowInSkill` の最後が きりもみ転回21% ＞ 側宙8% になっていた）。
 */
export const THROW_IN_SALTO_WEIGHT: Record<string, number> = {
  [SIDE_SALTO_ID]: THROW_IN_SIDE_SALTO_WEIGHT,
  c_kirimomiten: THROW_IN_SIDE_SALTO_WEIGHT,
};

/**
 * **ひねりのある前方系の宙返りの最中に投げる**のはかなり難しい。実施例が無いとまでは
 * 言えないので上の 0.1 より上に置く。日本トップの実例は**ひねりの無い前宙**で投げる形
 * （ロンダート→後方伸身2回半ひねり→前宙(投げ)→前転→キャッチ）。
 * 技を1つずつ並べるのではなく**ひねりの有無で判定する**のは、1つ下げると隣が繰り上がる
 * （前方宙返り1回ひねりを下げると伸身前宙1回ひねりが出てくる）のを防ぐため。
 */
export const THROW_IN_TWIST_SALTO_WEIGHT = 0.3;

/** その技の実施中に投げる形の重み（1＝下げない） */
export const throwInSaltoWeight = (id: string): number => {
  const fixed = THROW_IN_SALTO_WEIGHT[id];
  if (fixed != null) return fixed;
  const twist = skillDef(id)?.twist;
  if (twist?.base === "front" && twist.twist > 0) return THROW_IN_TWIST_SALTO_WEIGHT;
  return 1;
};

/**
 * つなぎ技のあとの宙返りで投げる形（`connectThrowInSkill`）で、その宙返りに選ばれやすい技。
 * 実施されるのは**大抵ダイビング前宙か前宙**なので、つなぎのあとの抽選でこの2つを強く引く。
 */
export const THROW_AFTER_CONNECT_SALTOS: string[] = ["b_divefront", "b_front"];
export const THROW_AFTER_CONNECT_WEIGHT = 5;

/** その形を残す確率 */
export const BACK_TO_FORWARD_THROW_CHANCE = 0.15;

export const DIFFICULTY_RISE_WEIGHT = 0.3;

/**
 * 前方系の宙返りのあと（前宙→きりもみ転回）にきりもみ転回を選ぶ重みの倍率。
 * きりもみ転回は**切り返しからの実施のほうが簡単**（オーナー指定）なので、使うときは
 * 後方伸身宙返りのあと（`AFTER_BACK_LAYOUT_SALTOS`）を優先する。
 */
export const KIRIMOMITEN_AFTER_FORWARD_FACTOR = 0.7;
const KIRIMOMITEN_ID = "c_kirimomiten";
/** 後ろ向きに降りる後方系のあとにテンポ宙返りを選ぶ重みの倍率（実施する選手がいるが少数） */
export const TEMPO_AFTER_BACK_FACTOR = 0.3;
/**
 * 前方系の宙返りのあとにきりもみを選ぶ重みの倍率。きりもみは首から背中に着地するので
 * あとに技は続かないが、何のあとでも実施できる。主流は後方伸身宙返りのあと（切り返し）なので、
 * 前方系のあとは控えめにする。
 */
export const KIRIMOMI_AFTER_FORWARD_FACTOR = 0.5;
const KIRIMOMI_ID = "b_kirimomi";

/** 実施する技の選ばれやすさ（直前の技で変わる。表に無い技は1） */
export function saltoWeights(
  prevId: string,
  junior = false,
  apparatus?: ApparatusKey,
  future: FutureLevel = null,
  userWeights?: SkillWeightStore,
): Record<string, number> {
  const weights = baseSkillWeights(junior, apparatus, future, userWeights);
  // 難度が上がる例外（後方半ひねり→前方1回ひねり など）は機会が少ない
  (DIFFICULTY_RISE_AFTER[prevId] ?? []).forEach((id) => {
    weights[id] = (weights[id] ?? 1) * DIFFICULTY_RISE_WEIGHT;
  });
  // テンポひねりの次はテンポ宙返り＞それ以外の宙返り（難度の重みより優先する）
  if (prevId === TEMPO_TWIST_SKILL_ID)
    return withHarderThanRated({ ...weights, [TEMPO_SKILL_ID]: AFTER_TEMPO_TWIST_WEIGHT }, userWeights, [
      TEMPO_SKILL_ID,
    ]);
  // きりもみ転回は切り返し（後方伸身宙返り→きりもみ転回）のほうが前宙のあとより簡単なので、
  // 使うときは切り返しを優先する（前宙→きりもみ転回は選ばれにくくする）
  if (!isBackLayoutSalto(prevId)) {
    // 後ろ向きに降りる後方系のあとのテンポ宙返りは控えめ（後方系を続けるのは稀）
    if (weights[TEMPO_SKILL_ID] !== undefined && !TEMPO_SKILLS.includes(prevId))
      weights[TEMPO_SKILL_ID] *= TEMPO_AFTER_BACK_FACTOR;
    if (weights[KIRIMOMITEN_ID] !== undefined)
      weights[KIRIMOMITEN_ID] *= KIRIMOMITEN_AFTER_FORWARD_FACTOR;
    if (weights[KIRIMOMI_ID] !== undefined) weights[KIRIMOMI_ID] *= KIRIMOMI_AFTER_FORWARD_FACTOR;
    return withHarderThanRated(weights);
  }
  // 後方伸身宙返りの後は 前宙＞きりもみ＞＞きりもみ転回（難度の重みより優先する）。
  // 後方系を続ける形（抱え込みの半ひねり系）はさらに少ない
  const listed = [
    ...AFTER_BACK_LAYOUT_SALTOS,
    ...AFTER_BACK_LAYOUT_BACKWARD_SALTOS,
    ...(isBackLayoutHalf(prevId) ? AFTER_BACK_LAYOUT_HALF_SALTOS : []),
  ];
  return withHarderThanRated(
    { ...weights, ...Object.fromEntries(listed.map((x) => [x.id, x.weight])) },
    userWeights,
    listed.map((x) => x.id),
  );
}

/**
 * 位置ごとの重み（`AFTER_BACK_LAYOUT_SALTOS` など）を上書きしたあとに掛け直すもの。
 *  - 表記より難しい技の難度1段ぶんの倍率（`HARDER_THAN_RATED_WEIGHT`）
 *  - ユーザーが設定した技ごとの倍率（上書きで消えないように、ここでも掛ける）
 */
function withHarderThanRated(
  weights: Record<string, number>,
  userWeights?: SkillWeightStore,
  overridden: string[] = [],
): Record<string, number> {
  const out = { ...weights };
  HARDER_THAN_RATED.forEach((id) => {
    out[id] = (out[id] ?? 1) * HARDER_THAN_RATED_WEIGHT;
  });
  if (userWeights)
    overridden.forEach((id) => {
      const w = userWeights[id];
      if (w !== undefined) out[id] = (out[id] ?? 1) * w;
    });
  return out;
}

/**
 * つなぎ技のあとに実施することが稀な技。
 * 上級者はつなぎの最後にただの後方宙返りを実施せず、B難度がほしいときは
 * ダイビング前宙・後方伸身宙返りを実施する。ただしDスコアの低い選手・ジュニアは
 * 実施することが十分あるので、候補からは外さず**選ばれにくく**しておく。
 * 高いDを狙う構成では難度で負けるので、そもそも使われない。
 */
export const CONNECT_FINISH_RARE: string[] = ["b_backsalto"];

/** 稀な技の選ばれやすさ（既定の1に対する重み） */
export const RARE_PICK_WEIGHT = 0.2;

/**
 * つなぎ技のあとに**直前より高い難度**の宙返りを実施するときの重み。
 * 連続は難度がだんだん下がるのが普通で（`nextSaltoOptions` の上限）、つなぎで勢いを
 * 作り直しても上げることは少ない（E難度は C→B→B ＞ B→C→B）。禁止はしない。
 */
export const CONNECT_RISE_WEIGHT = 0.3;

/**
 * 実施が少ない技。選ばれにくくし、**演技内で1回まで**にする（`LIMITED_SKILL_MAX`）。
 * ハンドスプリング・転宙は、実施されることはあっても繰り返し使う技ではない。
 */
export const LIMITED_SKILLS: string[] = ["a_handspring", TENCHU_SKILL_ID];

/** 実施が少ない技を演技内で実施してよい回数 */
export const LIMITED_SKILL_MAX = 1;

const limitedWeights = (): Record<string, number> =>
  Object.fromEntries(LIMITED_SKILLS.map((id) => [id, RARE_PICK_WEIGHT]));

/**
 * 同じ位置に入れられる技のなかでの、実際の演技での多さ（既定1に対する重み）。
 * 難度が同じでも実施の頻度は違うので、難度の重みとは別に掛ける。
 *  - ロンダート ＞ バク転 ＞ ハンドスプリング（入りの技・つなぎ技）
 *  - 前方宙返り1回ひねり ＞ 伸身前宙 ＞ きりもみ転回（C難度の前方系）
 *  - 側宙 ＞ 転宙
 *  - 抱え込み＝伸身 ＞ 屈伸（姿勢）
 *  - 前宙 ＞ 前宙半ひねり
 *  - テンポひねりは後方系のC難度のなかで最も少ない（ただし屈伸より上）
 */
export const SKILL_PICK_WEIGHT: Record<string, number> = {
  // ロンダート（重み無し＝1）＞ バク転 ＞ ハンドスプリング
  a_flicflac: 0.5,
  // ハンドスプリングは実施がとくに少ないので、`LIMITED_SKILLS` の 0.2 にさらに掛けて
  // 実質 0.1（ロンダート 1 ＞ バク転 0.5 ＞ ハンドスプリング 0.1）にする
  a_handspring: 0.5,
  // 前方宙返り1回ひねり（1）＞ 伸身前宙 ＞ きりもみ転回
  c_kirimomiten: 0.3,
  // 側宙（1）＞ 転宙（`LIMITED_SKILLS` で 0.2）
  // 屈伸は抱え込み・伸身より少ない
  b_backtuck: 0.3,
  c_backtuck1full: 0.3,
  // 前宙（1）＞ 前宙半ひねり
  b_fronthalf: 0.5,
  // テンポひねりは後方系のC難度のなかで最も少ない。ただし屈伸より上
  c_tempotwist: 0.5,
};

/**
 * 難度ごとの選ばれやすさ。**単発で高難度な技ほど、演技内での実施回数も頻度も少ない**。
 * 表に無い難度（A〜C）は1（そのまま）。
 */
export const SALTO_DIFFICULTY_WEIGHT: Partial<Record<Difficulty, number>> = {
  D: 0.6,
  E: 0.3,
  // 十年後モードのF・G難度。Eからさらに半分ずつ（単発の高難度ほど実施は少ない）
  F: 0.15,
  G: 0.08,
};

/**
 * **その時代の上限難度の単発**の選ばれやすさ。現行規則ではE難度がそれで、
 * 全国大会の最大Dスコアが5.0〜5.1という水準でも**単発のE難度は実戦でほぼ実施されない**
 * （実施例自体はある）。E難度のユニットは単発ではなく C→B→B のような連続で作る。
 * 単発と連続で点数は同じ0.7なので貪欲法はどちらでもよく、頻度は抽選が決められる
 * （実測・E難度の単発／構成：上限4.0〜5.0で 0.20〜0.42本 → **0.11〜0.18本**。
 *  実Dは 4.40／4.81、上限なしで 4.96 と変わらない）。
 * 十年後モードでは上限が上がるので、**その上限（F・G）に同じ扱いが移り**、
 * Eは普通の高難度（`SALTO_DIFFICULTY_WEIGHT`）に戻る。
 */
export const TOP_SINGLE_WEIGHT = 0.05;

/**
 * **難度の表記より実際の難しさが一段上**の技。首や背中から着地する技・軸のずれる技は、
 * 規則上の難度は低くても実施の難しさが頭ひとつ抜けている（転宙・きりもみ・きりもみ転回）。
 * **難度点は規則どおりのまま**で、頻度の計算だけ1段上の難度として扱う：
 *  - 単発の選ばれやすさ（`SALTO_DIFFICULTY_WEIGHT` / `TOP_SINGLE_WEIGHT`）
 *  - 狙うDスコアごとの難度の上限（`SKILL_MAX_DIFF_STEPS`。C止まりの構成にきりもみ転回は出ない）
 * 後方伸身宙返りの後だけは位置ごとの実測（`AFTER_BACK_LAYOUT_SALTOS`：前宙5＞きりもみ3＞
 * きりもみ転回1）が重みを上書きするので、そこはこの補正の対象外。
 */
export const HARDER_THAN_RATED: string[] = [TENCHU_SKILL_ID, "b_kirimomi", "c_kirimomiten"];

/** 頻度の計算で使う難度の値（表記より難しい技は1段上として数える） */
export function frequencyDiffValue(
  id: string,
  junior = false,
  future: FutureLevel = null,
): number {
  const d = skillDifficulty(id, junior, future);
  const base = d ? DIFF_VALUE[d] : 0;
  return HARDER_THAN_RATED.includes(id) ? base + 1 : base;
}

/**
 * 表記より難しい技の選ばれやすさに掛ける倍率＝**難度1段ぶん**
 * （`SALTO_DIFFICULTY_WEIGHT` の C→D の比と同じ 0.6）。
 * 難度の表（`SALTO_DIFFICULTY_WEIGHT`）はD難度以上しか区別しないので、B→Cの技
 * （転宙・きりもみ）は表の引き直しでは変わらない。位置ごとの重み
 * （`AFTER_BACK_LAYOUT_SALTOS`：きりもみが実際に出てくるのはこの位置）にも効かせたいので、
 * 難度を引き直すのではなく**倍率として最後に掛ける**。
 */
export const HARDER_THAN_RATED_WEIGHT = 0.6;

/** その技が「表記より難しい」なら難度1段ぶんの倍率、そうでなければ1 */
export const harderThanRatedWeight = (id: string): number =>
  HARDER_THAN_RATED.includes(id) ? HARDER_THAN_RATED_WEIGHT : 1;

/** 単発の技の難度ごとの選ばれやすさ（その時代の上限難度だけ `TOP_SINGLE_WEIGHT` に抑える） */
export function saltoDifficultyWeight(d: Difficulty, future: FutureLevel = null): number {
  const base = SALTO_DIFFICULTY_WEIGHT[d];
  if (base === undefined) return 1;
  return DIFF_VALUE[d] >= maxDiff(future) ? Math.min(base, TOP_SINGLE_WEIGHT) : base;
}

/**
 * 手具ごとの、単発で高難度な技の出やすさの倍率（`SALTO_DIFFICULTY_WEIGHT` に掛ける）。
 * リングは重く、持ったままひねるのが難しいので、他の手具より更に頻度が低い。
 * 表に無い手具は1（倍率なし）。
 */
export const APPARATUS_HIGH_DIFFICULTY_WEIGHT: Partial<Record<ApparatusKey, number>> = { ring: 0.4 };

/** 手具ごとの単発高難度の出やすさの倍率（既定1） */
export const apparatusHighDifficultyWeight = (apparatus?: ApparatusKey): number =>
  (apparatus && APPARATUS_HIGH_DIFFICULTY_WEIGHT[apparatus]) ?? 1;

/** 単発で高難度とみなす難度（この値以上） */
export const HIGH_DIFFICULTY_MIN: Difficulty = "D";

/** 単発で高難度（D難度以上）な技か */
export function isHighDifficultySkill(id: string, junior = false, future: FutureLevel = null): boolean {
  const d = skillDifficulty(id, junior, future);
  return !!d && DIFF_VALUE[d] >= DIFF_VALUE[HIGH_DIFFICULTY_MIN];
}

/**
 * ジュニアで難度が格上げされる技（`JUNIOR_SKILL_DIFFICULTY`：ダイビング前宙・
 * 後方宙返り半ひねり・後方伸身宙返り半ひねり）を優先する構成の、狙うDスコアの上限。
 * ジュニアで低いDスコアを狙うなら、格上げされたこれらの技から難度を取るのが自然。
 */
export const JUNIOR_UPGRADE_BOOST_MAX_SCORE = 3.0;

/** そのときの選ばれやすさの倍率 */
export const JUNIOR_UPGRADE_BOOST = 2;

/** ジュニアで格上げされる技の重みを上げた選ばれやすさ（条件を満たさなければそのまま） */
export function withJuniorBoost(
  weights: Record<string, number>,
  junior: boolean,
  targetScore?: number | null,
): Record<string, number> {
  if (!junior || targetScore == null || targetScore >= JUNIOR_UPGRADE_BOOST_MAX_SCORE) return weights;
  const boosted = { ...weights };
  Object.keys(JUNIOR_SKILL_DIFFICULTY).forEach((id) => {
    boosted[id] = (boosted[id] ?? 1) * JUNIOR_UPGRADE_BOOST;
  });
  return boosted;
}

/** 技の選ばれやすさの土台（高難度の単発・実施が少ない技を下げる） */
export function baseSkillWeights(
  junior: boolean,
  apparatus?: ApparatusKey,
  future: FutureLevel = null,
  userWeights?: SkillWeightStore,
): Record<string, number> {
  const weights = limitedWeights();
  const factor = apparatusHighDifficultyWeight(apparatus);
  skillOptions(junior, ANY_SKILL_FLOW, future).forEach((sk) => {
    const d = skillDifficulty(sk.id, junior, future);
    const w = d ? saltoDifficultyWeight(d, future) : undefined;
    if (w !== undefined && w !== 1) weights[sk.id] = Math.min(weights[sk.id] ?? 1, w * factor);
  });
  // 実施の多さ（難度が同じ技どうしの優先度）を掛ける
  Object.entries(SKILL_PICK_WEIGHT).forEach(([id, w]) => {
    weights[id] = (weights[id] ?? 1) * w;
  });
  // ユーザーが設定した技ごとの倍率（既定1。オプション画面で変えた分だけ入っている）
  if (userWeights)
    Object.entries(userWeights).forEach(([id, w]) => {
      weights[id] = (weights[id] ?? 1) * w;
    });
  return weights;
}

/**
 * つなぎ技のあとの技の選ばれやすさ。
 * 基本技も普通に実施する選手（ジュニア・基本的な構成）には重みを付けない。
 */
export function connectFinishWeights(
  basicLevel = false,
  junior = false,
  apparatus?: ApparatusKey,
  future: FutureLevel = null,
  userWeights?: SkillWeightStore,
): Record<string, number> {
  const weights = baseSkillWeights(junior, apparatus, future, userWeights);
  if (basicLevel) return weights;
  return withHarderThanRated(
    { ...weights, ...Object.fromEntries(CONNECT_FINISH_RARE.map((id) => [id, RARE_PICK_WEIGHT])) },
    userWeights,
    CONNECT_FINISH_RARE,
  );
}

/**
 * テンポひねりの次の技の優先度は テンポ宙返り ＞ それ以外の宙返り ＞ バク転。
 * テンポ宙返りだけ重みを上げ、バク転（テンポの後だけ挟めるつなぎ技）は
 * `TEMPO_CONNECT_WEIGHT` で下げる。
 */
export const AFTER_TEMPO_TWIST_WEIGHT = 3;

/**
 * つなぎ技にバク転を使う形（テンポ系の後だけ）の重み。
 * そのまま宙返りを続けるほうが多く、バク転は合理的な理由（つなぎ技の要求）が
 * なければ実施しない。
 */
export const TEMPO_CONNECT_WEIGHT = 0.3;

/**
 * 後方系の宙返りに後方系の宙返りを続けるとき（後方→後方）、**先に実施するほうは伸身を優先する**
 * （オーナー指定）。連鎖を組んだあとに、先のほうを同じひねりの伸身に置き換える確率。
 * 置き換えても連鎖のルールを満たす（前後の技がつながる）ときだけ。
 */
export const LAYOUT_BEFORE_BACKWARD_CHANCE = 0.85;

/**
 * **後方宙返り半ひねり（抱え込み）は実戦ではほぼ使われない**（オーナー 2026-11-16）。位置を問わず、
 * 伸身（後方伸身宙返り半ひねり）に置き換えてもつながるときは、この確率で置き換える。
 * 伸身がつながらない位置（後方伸身2回ひねり→抱え込みの半ひねり→前方系 など）は抱え込みのまま残る。
 */
export const LAYOUT_BACK_HALF_CHANCE = 0.9;

/**
 * 前宙以外の前方系（前方宙返り1回ひねりなど）で投げて側宙／転宙を続ける形（視野外の投げ）を、
 * 派生元の候補1本ごとに作る確率。前宙(投げ)→側宙より少なくする（オーナー 2026-11-23）
 */
export const THROW_THEN_SIDE_OTHER_CHANCE = 0.4;

/**
 * 前宙・ダイビング前宙の最中の投げを、受け方と関係なく**横投げ**にする確率（手具ごと）。
 * スティックで実施例がある（オーナー 2026-11-23）。通常の投げより少なくする。
 * クラブ・リングは押さえつけ・手以外の受けのときに横投げを付ける抽選（`SIDE_THROW_PRESS_CHANCE` など）があるので持たない。
 */
export const FRONT_THROW_SIDE_CHANCE: Partial<Record<ApparatusKey, number>> = { stick: 0.3 };

/**
 * つなぎを挟んで技の最中に投げる形（`connectThrowInSkill`）で、宙返り3本のとき、つなぎを1本目の後に挟み
 * **つなぎの2本あと**で投げる確率（後方1回半→つなぎ→ハーフ→前宙(投げ)→前転→キャッチ。オーナー 2026-11-23）。
 * 残りは従来どおり、つなぎの直後の宙返りで投げる。
 */
export const CONNECT_THROW_EARLY_CHANCE = 0.4;

/**
 * 後方系→テンポ→後方系の三宙からの**4本目**は上級者だけ（オーナー 2026-11-23）。
 * 要求する上限がこれ未満では伸ばさない（上限なしは可）。ほかの上級者の形（`THROW_IN_SKILL_MIN_SCORE` など）と同じ 4.0。
 */
export const FOURTH_SALTO_MIN_SCORE = 4.0;
export const fourthSaltoAllowed = (targetScore?: number | null): boolean =>
  targetScore == null || targetScore >= FOURTH_SALTO_MIN_SCORE;

/**
 * **上級者（Dスコア4.4〜）の三宙でいちばん多い並び**：後方伸身宙返り1回半ひねり→前宙→側宙（オーナー 2026-11-20）。
 * この並びの3本目（前宙のあとの側宙）を選ばれやすくする。要求の上限が `FAVORED_TRIPLE_MIN_SCORE` 未満の構成には効かせない
 * （上限なしは効かせる）。
 */
export const FAVORED_TRIPLES: { ids: [string, string, string]; weight: number }[] = [
  { ids: ["c_backlay15", "b_front", "b_sidesalto"], weight: 3 },
];
export const FAVORED_TRIPLE_MIN_SCORE = 4.4;
export function favoredTripleWeight(
  beforePrevId: string | undefined,
  prevId: string,
  id: string,
  targetScore?: number | null,
): number {
  if (targetScore != null && targetScore < FAVORED_TRIPLE_MIN_SCORE) return 1;
  const hit = FAVORED_TRIPLES.find((t) => t.ids[0] === beforePrevId && t.ids[1] === prevId && t.ids[2] === id);
  return hit ? hit.weight : 1;
}
