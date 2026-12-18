import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Trash2, X, Copy } from "lucide-react";
import {
  THROW_OPTIONS_COMMON,
  THROW_OPTIONS_APPARATUS,
  THROW_OPTIONS_SIDE,
  THROW_OPTIONS_NO_ROTATION,
  canUseNoRotation,
  NON_HAND_CATCH_KINDS,
  NON_HAND_THROW_KINDS,
  NO_VIEW_TAG,
  nonHandKindForcesNoView,
  canUseSideThrow,
  SKILL_THROW_OPTIONS_COMMON,
  CATCH_OPTIONS_COMMON,
  catchOptionBlocked,
  CATCH_OPTIONS_APPARATUS,
  REQUIRED_THROW_OPTIONS,
  TWO_THROW_TAG,
  USE_APPARATUS_TAG,
  APPARATUS_USE,
  skillDef,
  skillBlockedReason,
  skillOptionGroups,
  skillDifficulty,
  canOperateApparatus,
  hasTwoThrow,
  motionOptionsFor,
  motionOptionGroupsFor,
  legacyMotionDef,
  HANDS_TYPES,
  DEFAULT_HANDS_TYPE,
  POSTURE_OPTIONS,
  TWIST_BASES,
  twistOptions,
  TWIST_ID_PREFIX,
  buildTwistSkillId,
  parseTwistSkillId,
  twistLabel,
  skillFlowAfter,
  techOptionKind,
  canUseTwoHandNoRotation,
  LEFT_HAND_THROW_TAG,
  NO_ROTATION_TAG,
  BETWEEN_LEGS_TAG,
  NO_VIEW_DIRECTIONS,
  noViewDirectionOf,
  withNoViewDirection,
} from "../scoring/constants";
import {
  checkApparatusFlow,
  handsEmptyFlags,
  catchTwoFlags,
  useAppThrowBlockedFlags,
  sideThrowCatchFlags,
  maxSaltoChain,
  needsRoundoffBefore,
  prevSkillId,
  SERIES_TAGS,
  seriesTags,
  twoThrowMotionTotals,
  skillAfterMotionErrors,
  canAppendSkill,
  appendMakesSkillAfterMotion,
  moveMakesSkillAfterMotion,
} from "../scoring/analysis";
import { tumblingChainEndErrors } from "../scoring/tumblingChain";
import { seriesNickname } from "../scoring/nickname";
import { describeSeries, itemLabel } from "../scoring/templates";
import type { AutoInputSuggestion } from "../scoring/autoInput";
import type { SkillFlow } from "../scoring/constants";
import type { ApparatusKey, FutureLevel, Item, Series, SeriesAnalysis, TwistParams } from "../scoring/types";
import type { DiffRow, SeriesBreakdown, TechStatus } from "../scoring/score";
import type { SeriesTemplateOption } from "./SeriesListEditor";

type ItemKind = Item["kind"];

/** ひねり指定に切り替えたときの初期値（後方宙返り・抱え込み・ひねりなし＝後方宙返り） */
const DEFAULT_TWIST: TwistParams = { base: "back", twist: 0, posture: "tuck" };
/** 前方系も選べる位置での初期値（前宙）。ロンダートが勝手に補われないようにこちらを使う。 */
const DEFAULT_TWIST_FORWARD: TwistParams = { base: "front", twist: 0, posture: "tuck" };

/**
 * 技ブロックの既定の入力パターン。既定は一覧で、ブロックごとに中身から決める。
 * 一覧に無いひねりの組み合わせ（合成id）だけは一覧から編集できないので手動入力にする。
 * ボタンで切り替えたブロックだけがそのブロック限りで手動入力になる。
 */
const defaultTwistMode = (item: Item): boolean =>
  item.kind === "skill" && item.skillId.startsWith(TWIST_ID_PREFIX);

interface Props {
  series: Series;
  sIdx: number;
  apparatus: ApparatusKey;
  /** ジュニア適用規則で採点中か（技の難度表示に反映） */
  junior: boolean;
  /** 十年後モードの上限難度（null＝OFF）。技の選択肢・難度表示・ひねりの選択肢に反映する。 */
  future?: FutureLevel;
  analysis: SeriesAnalysis;
  /**
   * 演技全体で必須投げ（左手投げ・二つ投げ）を実施した回数（`requiredThrowCounts`）。
   * ほかの投げですでに満たしていれば、その投げのチェックは「必須投げ」から外して「加点なし」に出す。
   */
  reqThrowCounts?: Record<string, number>;
  /** analysis.units と同じ並びで、そのユニットが難度点に採用されたか */
  unitAdopted: boolean[];
  breakdown: SeriesBreakdown;
  /** 採点上の重複扱いか（「重複ではない」チェックで解除された場合 false） */
  isDup: boolean;
  /** 構成が既出のシリーズと一致したか（解除チェックの表示条件） */
  isDupSignature: boolean;
  canRemove: boolean;
  /** 実施減点の行を出すか（テンプレート編集では出さない） */
  showExec?: boolean;
  /** 共通テンプレートの編集か（手具固有の入力を出さない） */
  common?: boolean;
  /** 手具無しの入力か（投げ・キャッチ・手具操作を出さない。レーティング用） */
  noApparatus?: boolean;
  /** テンプレート読み込みプルダウンの選択肢（省略時はプルダウンを出さない） */
  templateOptions?: SeriesTemplateOption[];
  onLoadTemplate?: (templateId: string) => void;
  onSaveTemplate?: () => void;
  onUpdateField: (patch: Partial<Series>) => void;
  onAddItem: (kind: ItemKind) => void;
  /** 自動入力の候補（先頭が既定。空なら出さない） */
  autoInput?: AutoInputSuggestion[];
  /** 自動入力を確定する（アイテムをシリーズ末尾に足す） */
  onAddItems?: (items: Item[]) => void;
  onUpdateItem: (iIdx: number, patch: Partial<Item>) => void;
  onRemoveItem: (iIdx: number) => void;
  /** 技を隣の技と入れ替える（dir: -1 で前、+1 で後ろ） */
  onMoveItem: (iIdx: number, dir: -1 | 1) => void;
  onRemoveSeries: () => void;
  /** このシリーズをコピーして直後に挿す。省略時は複製ボタンを出さない。 */
  onDuplicateSeries?: () => void;
}

/** 難度点の内訳1行。採用されなかった行は斜線＋理由バッジで表示する。 */
function DiffRowLine({ label, row }: { label: string; row: DiffRow }) {
  const counted = row.adopted && row.inTop;
  return (
    <div className={counted ? "breakdown-row" : "breakdown-row is-excluded"}>
      <span>
        {label}（{row.label}・{row.diff}難度）
        {!counted && <span className="excluded-note">{row.adopted ? "上位3つ外" : "難度不採用"}</span>}
      </span>
      <span>{row.score.toFixed(1)}</span>
    </div>
  );
}

/** iIdx より前にある直近の徒手動作アイテムで選ばれていた動作id */
function prevMotionId(items: Item[], iIdx: number): string | undefined {
  for (let i = iIdx - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "motion") return it.motionId || undefined;
  }
  return undefined;
}

/** 配列トグル用ヘルパ：id を含めば除去、なければ追加 */
function toggle(list: string[] | undefined, id: string, checked: boolean): string[] {
  const cur = list || [];
  return checked ? [...cur, id] : cur.filter((x) => x !== id);
}

/**
 * 投げ方・受け方のチェックを「技術加点」「加点なし」「必須投げ」の小見出しでまとめる（§3.5.5.5(2)）。
 * 分類は `techOptionKind`（採点の `bonusThrowTypes` と同じ）。空のまとまりは見出しごと出さない。
 */
function OptGroup({ kind, children }: { kind: "bonus" | "kind" | "req"; children: React.ReactNode[] }) {
  const items = children.filter(Boolean);
  if (items.length === 0) return null;
  const head = {
    bonus: { label: "技術加点", title: "1つにつき +0.1。全く同じ投げ方・受け方は演技全体で1回だけ" },
    kind: { label: "加点なし", title: "技術加点にはならない。横投げ・無回転は投げ方の種類として別に数える（2つ同時キャッチは数えない）" },
    req: { label: "必須投げ", title: "手具別の必須投げの判定に使う。技術加点にはならず、投げ方の種類も変えない" },
  }[kind];
  return (
    <div className={`opt-group is-${kind}`}>
      <div className="opt-group-head" title={head.title}>
        {head.label}
      </div>
      {items}
    </div>
  );
}

/** 投げ（投げアイテム・技の最中の投げ）のチェック。技術加点／加点なし／必須投げに分けて出す */
function ThrowChecks({
  item,
  apparatus,
  common,
  inSkill,
  reqThrowCounts = {},
  useAppBlocked = false,
  onUpdate,
}: {
  item: { throwTypes?: string[]; reqTypes?: string[]; nonHandThrowKind?: string };
  apparatus: ApparatusKey;
  common?: boolean;
  /** 技の最中の投げか（必須投げは二つ投げだけ出す） */
  inSkill?: boolean;
  /** 演技全体で必須投げを実施した回数（ほかの投げで満たしていれば「必須投げ」から外す） */
  reqThrowCounts?: Record<string, number>;
  /** もう1つの手具が空中にある投げ（次々に投げる2つ目）か。手具を使った投げは押す手具が無いので非活性 */
  useAppBlocked?: boolean;
  onUpdate: (patch: { throwTypes?: string[]; reqTypes?: string[]; nonHandThrowKind?: string }) => void;
}) {
  // 二つ投げ（両方を投げる）と手具を使った投げ（もう一方で押さえる）は排他
  const twoThrow = (item.reqTypes || []).includes(TWO_THROW_TAG);
  const useApparatusThrow = (item.throwTypes || []).includes(USE_APPARATUS_TAG);
  const noView = (item.throwTypes || []).includes(NO_VIEW_TAG);
  const sideDirection = !common && canUseSideThrow(apparatus);
  // スティックの視野外の投げの無回転は「両手持ち無回転」（視野外の投げ方）として選ぶので、無回転のチェックは出さない
  const twoHand = !common && canUseTwoHandNoRotation(apparatus);
  const twoHandOn = twoHand && noView && (item.throwTypes || []).includes(NO_ROTATION_TAG);
  const options = [
    ...(inSkill ? SKILL_THROW_OPTIONS_COMMON : THROW_OPTIONS_COMMON),
    ...(sideDirection && !noView ? THROW_OPTIONS_SIDE : []),
    ...(!common && canUseNoRotation(apparatus) && !(twoHand && noView) ? THROW_OPTIONS_NO_ROTATION : []),
    ...(!common && APPARATUS_USE[apparatus] ? THROW_OPTIONS_APPARATUS : []),
  ];
  const check = (opt: { id: string; name: string }) => {
    const on = (item.throwTypes || []).includes(opt.id);
    // 二つ投げと手具を使った投げは同時に実施できない（押さえる手具が手元に無い）
    // 1つ目が空中にあるうちに2つ目を投げるときも、もう1つの手具が手元に無いので手具を使った投げはできない
    // （すでに付いていれば外せるように残す）
    const blocked = opt.id === USE_APPARATUS_TAG && !on && (twoThrow || useAppBlocked);
    return (
      <label key={opt.id} className={blocked ? "check is-disabled" : "check"}>
        <input
          type="checkbox"
          checked={on}
          disabled={blocked}
          onChange={(e) => {
            const next = toggle(item.throwTypes, opt.id, e.target.checked);
            // 視野外を外したら、視野外の投げ方（股下・スティックの両手持ち無回転）も外す
            // 手以外の投げを外したら、その投げ方も外す
            onUpdate({
              throwTypes:
                opt.id === NO_VIEW_TAG && !e.target.checked
                  ? next.filter((t) => t !== BETWEEN_LEGS_TAG && !(twoHand && t === NO_ROTATION_TAG))
                  : next,
              ...(opt.id === "nonhand" && !e.target.checked ? { nonHandThrowKind: undefined } : {}),
            });
          }}
        />
        {opt.name}
      </label>
    );
  };
  const reqOptions = common
    ? []
    : REQUIRED_THROW_OPTIONS[apparatus].filter(
        (opt) =>
          (!inSkill || opt.id === TWO_THROW_TAG) &&
          // 両手持ち無回転は両手で持つので左手投げとは組まない（すでに付いていれば外せるように残す）
          !(twoHandOn && opt.id === LEFT_HAND_THROW_TAG && !(item.reqTypes || []).includes(opt.id)),
      );
  // この投げ以外ですでに実施していれば必須は満たしている → 「必須投げ」ではなく「加点なし」に出す
  const doneElsewhere = (id: string) =>
    (reqThrowCounts[id] ?? 0) - ((item.reqTypes || []).includes(id) ? 1 : 0) > 0;
  const reqCheck = (opt: { id: string; name: string }) => {
    const on = (item.reqTypes || []).includes(opt.id);
    const blocked = opt.id === TWO_THROW_TAG && !on && useApparatusThrow;
    return (
      <label key={opt.id} className={blocked ? "check-req is-disabled" : "check-req"}>
        <input
          type="checkbox"
          checked={on}
          disabled={blocked}
          onChange={(e) => onUpdate({ reqTypes: toggle(item.reqTypes, opt.id, e.target.checked) })}
        />
        {opt.name}
      </label>
    );
  };
  return (
    <>
      <OptGroup kind="bonus">
        {options
          .filter((o) => techOptionKind(o.id) === "bonus")
          .flatMap((o) => [
            check(o),
            // 視野外の投げ方は視野外の投げの中身なので、視野外のすぐ下に出す
            o.id === NO_VIEW_TAG && noView ? (
              <NoViewDirection
                key="dir"
                types={item.throwTypes}
                allowSide={sideDirection}
                allowTwoHand={twoHand}
                onChange={(throwTypes) => onUpdate({ throwTypes })}
              />
            ) : null,
            // 手以外の投げの投げ方（スティックの肩に引っ掛けて投げ）。手以外の投げのすぐ下に出す
            o.id === "nonhand" && !inSkill && !common ? (
              <NonHandThrowKindSelect
                key="nhk"
                apparatus={apparatus}
                types={item.throwTypes}
                value={item.nonHandThrowKind}
                onChange={(nonHandThrowKind) => onUpdate({ nonHandThrowKind })}
              />
            ) : null,
          ])}
      </OptGroup>
      <OptGroup kind="kind">
        {[
          ...options.filter((o) => techOptionKind(o.id) === "kind").map(check),
          ...reqOptions.filter((o) => doneElsewhere(o.id)).map(reqCheck),
        ]}
      </OptGroup>
      <OptGroup kind="req">{reqOptions.filter((o) => !doneElsewhere(o.id)).map(reqCheck)}</OptGroup>
    </>
  );
}

/** 受け（キャッチアイテム・技の最中の受け）のチェック。技術加点／加点なしに分けて出す */
function CatchChecks({
  item,
  apparatus,
  common,
  catchTwoAllowed,
  sideThrown,
  onUpdate,
}: {
  item: { catchTypes?: string[]; nonHandKind?: string; catchTwo?: boolean };
  apparatus: ApparatusKey;
  common?: boolean;
  catchTwoAllowed?: boolean;
  /** 受ける手具が横投げで投げられているか（横投げが前提の受け方を出すか） */
  sideThrown?: boolean;
  onUpdate: (patch: { catchTypes?: string[]; nonHandKind?: string; catchTwo?: boolean }) => void;
}) {
  const options = [...CATCH_OPTIONS_COMMON, ...(!common && APPARATUS_USE[apparatus] ? CATCH_OPTIONS_APPARATUS : [])];
  return (
    <>
      <OptGroup kind="bonus">
        {options.flatMap((opt) => {
          // 手具を使ったキャッチと手以外のキャッチは同時に実施できない
          const blocked = catchOptionBlocked(opt.id, item.catchTypes);
          // 首と肩に挟む受け方は視野外のキャッチでもあるので、視野外はチェックしたまま変えられない
          const forced = opt.id === NO_VIEW_TAG && nonHandKindForcesNoView(item.nonHandKind);
          return [
            <label key={opt.id} className={blocked || forced ? "check is-disabled" : "check"}>
              <input
                type="checkbox"
                checked={forced || (item.catchTypes || []).includes(opt.id)}
                disabled={blocked || forced}
                onChange={(e) =>
                  onUpdate({
                    catchTypes: toggle(item.catchTypes, opt.id, e.target.checked),
                    // 手以外のキャッチを外したら受け方も消す
                    ...(opt.id === "nonhand" && !e.target.checked ? { nonHandKind: undefined } : {}),
                  })
                }
              />
              {opt.name}
            </label>,
            // 手以外のキャッチの受け方は手以外のキャッチの中身なので、そのすぐ下に出す
            opt.id === "nonhand" && !common && (item.catchTypes || []).includes("nonhand") ? (
              <NonHandKindSelect
                key="nonhand-kind"
                apparatus={apparatus}
                types={item.catchTypes}
                value={item.nonHandKind}
                sideThrown={sideThrown}
                onChange={(nonHandKind) =>
                  onUpdate(
                    nonHandKindForcesNoView(nonHandKind)
                      ? { nonHandKind, catchTypes: toggle(item.catchTypes, NO_VIEW_TAG, true) }
                      : { nonHandKind },
                  )
                }
              />
            ) : null,
          ];
        })}
      </OptGroup>
      <OptGroup kind="kind">
        {[
          // 2つ同時キャッチは二つ投げで2つとも空中にあるときだけ（すでに付いていれば外せるように残す）
          !common && APPARATUS_USE[apparatus] && (catchTwoAllowed || item.catchTwo) ? (
            <label key="two" className="check-req">
              <input
                type="checkbox"
                checked={item.catchTwo || false}
                onChange={(e) => onUpdate({ catchTwo: e.target.checked })}
              />
              2つ同時キャッチ
            </label>
          ) : null,
        ]}
      </OptGroup>
    </>
  );
}

/** その投げ・受けが実際に技術加点になったか（同じ投げ方・受け方の2回目以降は0） */
function TechStatusLine({ tech, what }: { tech?: TechStatus | null; what: "投げ" | "受け" }) {
  // 加点になるチェックが無い投げ・受けは技術加点の対象外なので、何も出さない
  if (!tech || tech.bonusTags <= 0) return null;
  const text: Record<Exclude<TechStatus["status"], "none">, string> = {
    earned: `技術加点 +${tech.points.toFixed(1)}`,
    duplicate: `技術加点なし：全く同じ${what === "投げ" ? "投げ方" : "受け方"}は加点済み`,
    dupSeries: "技術加点なし：重複シリーズ",
    over: "技術加点なし：投げ回数の上限超過",
  };
  if (tech.status === "none") return null;
  return <div className={tech.status === "earned" ? "tech-status is-earned" : "tech-status is-lost"}>{text[tech.status]}</div>;
}

/**
 * 視野外の投げの方向（真後ろ／横／股下）のプルダウン。横は既存の横投げタグ（`side`）、股下は `BETWEEN_LEGS_TAG`。
 * どれも技術加点にはならず（加点は視野外の 0.1 だけ）、投げ方の種類としては別に数える。
 * 視野外のときは通常の「横投げ」チェックの代わりにこの選択を出す。横を選べない手具（ロープ・共通）では横を出さない。
 */
function NoViewDirection({
  types,
  allowSide,
  allowTwoHand,
  onChange,
}: {
  types: string[] | undefined;
  allowSide: boolean;
  /** 「両手持ち無回転」を出すか（スティック） */
  allowTwoHand: boolean;
  onChange: (next: string[]) => void;
}) {
  const cur = noViewDirectionOf(types, allowTwoHand);
  const shown = (id: string) =>
    id === cur || (id === "side" ? allowSide : id === "twohand" ? allowTwoHand : true);
  return (
    <label className="check-req opt-sub">
      視野外の投げ方
      <select value={cur} onChange={(e) => onChange(withNoViewDirection(types, e.target.value, allowTwoHand))}>
        {NO_VIEW_DIRECTIONS.filter((d) => shown(d.id)).map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * 手以外のキャッチの受け方（手具ごと）。手以外のキャッチにチェックが入っているときだけ出す。
 * 横投げ前提の受け方（リング）には注記が付く。採点には影響しない。
 */
function NonHandKindSelect({
  apparatus,
  types,
  value,
  sideThrown,
  onChange,
}: {
  apparatus: ApparatusKey;
  types: string[] | undefined;
  value: string | undefined;
  /** 受ける手具が横投げで投げられているか。横投げが前提の受け方（リング）はそのときだけ出す */
  sideThrown?: boolean;
  onChange: (id: string | undefined) => void;
}) {
  if (!(types || []).includes("nonhand")) return null;
  return (
    <label className="check-req opt-sub" title="受け方の違いは技術加点を変えないが、受け方の種類として別に数える（同じ受け方の2回目は加点なし）">
      受け方
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">（未選択）</option>
        {/* 横投げが前提の受け方は横投げのときだけ（選択済みなら外せるように残す） */}
        {NON_HAND_CATCH_KINDS[apparatus].filter((k) => !k.needsSide || sideThrown || k.id === value).map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
        {/* 他の手具の入力が残っていても消さずに見える */}
        {value && !NON_HAND_CATCH_KINDS[apparatus].some((k) => k.id === value) && (
          <option value={value}>{value}（この手具にない）</option>
        )}
      </select>
    </label>
  );
}

/**
 * 手以外の投げの投げ方（手具ごと。いまはスティックの「肩に引っ掛けて投げ」だけ）。
 * 手以外の投げにチェックが入っていて、その手具に投げ方があるときだけ出す。技術加点は変わらない。
 */
function NonHandThrowKindSelect({
  apparatus,
  types,
  value,
  onChange,
}: {
  apparatus: ApparatusKey;
  types: string[] | undefined;
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const kinds = NON_HAND_THROW_KINDS[apparatus];
  if (!(types || []).includes("nonhand") || (kinds.length === 0 && !value)) return null;
  return (
    <label className="check-req opt-sub" title="投げ方の違いは技術加点を変えないが、投げ方の種類として別に数える（同じ投げ方の2回目は加点なし）">
      投げ方
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">（未選択）</option>
        {kinds.map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
        {value && !kinds.some((k) => k.id === value) && <option value={value}>{value}（この手具にない）</option>}
      </select>
    </label>
  );
}

function ItemEditor({
  item,
  apparatus,
  junior,
  future,
  common,
  noApparatus,
  twistMode,
  onTwistModeChange,
  flow,
  prevMotionId,
  handsEmpty,
  catchTwoAllowed,
  sideThrown,
  useAppThrowBlocked,
  tech,
  reqThrowCounts = {},
  twoThrowMotionTotal = null,
  onUpdate,
}: {
  item: Item;
  apparatus: ApparatusKey;
  junior: boolean;
  /** 十年後モードの上限難度（null＝OFF） */
  future: FutureLevel;
  /** 共通テンプレートの編集か（手具固有の入力を出さない） */
  common?: boolean;
  /** 手具無しの入力か（手具操作・技の最中の投げ／受けを出さない） */
  noApparatus?: boolean;
  /** このブロックをひねり・姿勢で指定するモードか */
  twistMode: boolean;
  onTwistModeChange: (on: boolean) => void;
  /** この位置で選べる系統（ロンダート前は後方の宙返り、ロンダート後は前方系を出さない） */
  flow: SkillFlow;
  /** 直前の徒手動作アイテムで選ばれていた動作（選択肢の並べ替えに使う） */
  prevMotionId?: string;
  /** 投げている間（手元に手具が無い）か。手具操作は付けられない */
  handsEmpty?: boolean;
  /** このキャッチで2つ同時キャッチを入力できるか（2つとも空中にあるときだけ） */
  catchTwoAllowed?: boolean;
  /** 受ける手具が横投げで投げられているか（横投げが前提の受け方を出すか） */
  sideThrown?: boolean;
  /** もう1つの手具が空中にある投げか（手具を使った投げを非活性にする） */
  useAppThrowBlocked?: boolean;
  /** この投げ・受けの技術加点の状況（投げ・受けでなければ null） */
  tech?: TechStatus | null;
  /** 演技全体で必須投げを実施した回数 */
  reqThrowCounts?: Record<string, number>;
  /** 二つ投げの間の徒手なら、その間の動作数の合計（それ以外は null） */
  twoThrowMotionTotal?: number | null;
  onUpdate: (patch: Partial<Item>) => void;
}) {
  if (item.kind === "throw") {
    return (
      <>
        <div className="throw-tag">投げ</div>
        <TechStatusLine tech={tech} what="投げ" />
        <ThrowChecks
          item={item}
          apparatus={apparatus}
          common={common}
          reqThrowCounts={reqThrowCounts}
          useAppBlocked={useAppThrowBlocked}
          onUpdate={onUpdate}
        />
      </>
    );
  }
  if (item.kind === "catch") {
    return (
      <>
        <div className="catch-tag">キャッチ</div>
        <TechStatusLine tech={tech} what="受け" />
        <CatchChecks
          item={item}
          apparatus={apparatus}
          common={common}
          catchTwoAllowed={catchTwoAllowed}
          sideThrown={sideThrown}
          onUpdate={onUpdate}
        />
      </>
    );
  }
  if (item.kind === "skill") {
    const params = parseTwistSkillId(item.skillId);
    // 後ろ向きで終わった後は後方系しか出さない（初期値もそれに合わせる）
    const fallbackTwist = flow.forward ? DEFAULT_TWIST_FORWARD : DEFAULT_TWIST;
    const cur = params ?? fallbackTwist;
    const setTwist = (patch: Partial<TwistParams>) =>
      onUpdate({ skillId: buildTwistSkillId({ ...cur, ...patch }) });
    const groups = skillOptionGroups(junior, flow, future);
    // 選択中の技が選択肢に無いとき（ジュニア禁止・その位置で実施しない系統・
    // 一覧に無いひねりの組み合わせ）は、消さずに選択値として残す
    const listed = groups.some((g) => g.skills.some((sk) => sk.id === item.skillId));
    // 選択肢に無い技を残すときの但し書き（ジュニア禁止・十年後モード専用・団体のみ）
    const blockedReason = skillBlockedReason(item.skillId, junior, future);
    // すでに選ばれている向きは、その位置で実施しない系統でも残す
    const bases = TWIST_BASES.filter((b) =>
      b.id === cur.base ? true : b.id === "back" ? flow.backward : flow.forward,
    );
    return (
      <>
        <div className="sel-wrap">
          <button
            type="button"
            className="twist-mode-btn"
            title={twistMode ? "一覧から技を選ぶ" : "ひねり回数と姿勢を指定して技を組み立てる"}
            onClick={() => {
              // ひねり指定に切り替えるとき、ひねりで表せない技（ロンダート等）だけ既定値に置き換える。
              // このブロックだけが切り替わり、他の技はそのまま。
              if (!twistMode && !params) onUpdate({ skillId: buildTwistSkillId(fallbackTwist) });
              onTwistModeChange(!twistMode);
            }}
          >
            {twistMode ? "一覧入力に切り替え" : "手動入力に切り替え"}
          </button>
        </div>
        {twistMode ? (
          <div className="twist-row">
            <select
              className="select twist-select"
              value={cur.base}
              onChange={(e) => setTwist({ base: e.target.value as TwistParams["base"] })}
            >
              {bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              className="select twist-select"
              value={cur.posture}
              onChange={(e) => setTwist({ posture: e.target.value as TwistParams["posture"] })}
            >
              {POSTURE_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              className="select twist-select"
              value={cur.twist}
              onChange={(e) => setTwist({ twist: Number(e.target.value) })}
            >
              {twistOptions(future, { base: cur.base, posture: cur.posture }).map((t) => (
                <option key={t} value={t}>
                  {twistLabel(t)}
                </option>
              ))}
            </select>
            <span className="twist-name">
              {skillDef(item.skillId)?.name}（{skillDifficulty(item.skillId, junior, future)}）
            </span>
          </div>
        ) : (
          <div className="sel-wrap">
            <select
              className="select"
              value={item.skillId}
              onChange={(e) => onUpdate({ skillId: e.target.value })}
            >
              <option value="">タンブリング技</option>
              {/* 選択肢に無い技が入っている場合は、消さずに選択値として残す */}
              {item.skillId && !listed && (
                <option value={item.skillId}>
                  {skillDef(item.skillId)?.name}（{skillDifficulty(item.skillId, junior, future)}
                  {blockedReason && `・${blockedReason}`}）
                </option>
              )}
              {/* 前方系・側方系・後方系に分けて表示 */}
              {groups.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}（{skillDifficulty(s.id, junior, future)}）
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}
        {/* 投げている間は手元に手具が無いので操作できない。
            きりもみ系は首から背中にかけて着地するので、実施中に操作できない */}
        {!noApparatus && !handsEmpty && canOperateApparatus(item.skillId) && (
          <label className="check">
            <input
              type="checkbox"
              checked={item.hasApparatus || false}
              onChange={(e) => onUpdate({ hasApparatus: e.target.checked })}
            />
            手具操作
          </label>
        )}
        {!noApparatus && (
          <>
        {/* 投げと受けは同じ技では実施できない。入っているほうは外せるように残す */}
        <label className={!item.isThrow && item.isCatch ? "check is-disabled" : "check"}>
          <input
            type="checkbox"
            checked={item.isThrow || false}
            disabled={!item.isThrow && !!item.isCatch}
            onChange={(e) =>
              onUpdate(
                e.target.checked
                  ? { isThrow: true }
                  : { isThrow: false, throwTypes: [], reqTypes: [] },
              )
            }
          />
          この技の最中に投げ
        </label>
        <label className={!item.isCatch && item.isThrow ? "check is-disabled" : "check"}>
          <input
            type="checkbox"
            checked={item.isCatch || false}
            disabled={!item.isCatch && !!item.isThrow}
            onChange={(e) =>
              onUpdate(
                e.target.checked
                  ? { isCatch: true }
                  : { isCatch: false, catchTypes: [], catchTwo: false },
              )
            }
          />
          この技の最中に受け
        </label>
        {/* 受け方・投げ方の種類はキャッチアイテム・投げアイテムと同じ（点数の扱いも同じ） */}
        {item.isCatch && (
          <CatchChecks
            item={item}
            apparatus={apparatus}
            common={common}
            catchTwoAllowed={catchTwoAllowed}
            sideThrown={sideThrown}
            onUpdate={onUpdate}
          />
        )}
        {item.isThrow && (
          <ThrowChecks
            item={item}
            apparatus={apparatus}
            common={common}
            inSkill
            reqThrowCounts={reqThrowCounts}
            useAppBlocked={useAppThrowBlocked}
            onUpdate={onUpdate}
          />
        )}
        {(item.isThrow || item.isCatch) && <TechStatusLine tech={tech} what={item.isThrow ? "投げ" : "受け"} />}
          </>
        )}
      </>
    );
  }
  // ロープ跳びは徒手・構成タブの跳びリストで入力する（旧データは読み込み時にそちらへ移す）
  if (item.kind === "ropeJump") return null;
  // motion
  const options = motionOptionsFor(prevMotionId);
  const motionOpt = options.find((m) => m.id === item.motionId);
  // 選択肢から外した旧項目（n動作）でも、読み込んだ構成では選択値として表示する
  const legacy = !motionOpt ? legacyMotionDef(item.motionId) : undefined;
  return (
    <>
      <select
        className="select"
        value={item.motionId}
        onChange={(e) => onUpdate({ motionId: e.target.value, hands: false })}
      >
        <option value="">徒手動作</option>
        {legacy && <option value={legacy.id}>{legacy.name}（旧）</option>}
        {/* 縦回転・横回転に分けて表示 */}
        {motionOptionGroupsFor(prevMotionId).map((g) => (
          <optgroup key={g.name} label={g.name}>
            {g.options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {item.motionId && (
        <label className="motion-count">
          ×
          <input
            className="count-input"
            type="number"
            min="0"
            step="1"
            // 0回は空欄で表示する（バックスペースで消してそのまま入力し直せる）
            value={item.count === 0 ? "" : item.count ?? 1}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              onUpdate({ count: Number.isNaN(n) ? 0 : Math.max(0, n) });
            }}
          />
          回
        </label>
      )}
      {motionOpt?.hasHandsOption && (
        <label className="check">
          <input
            type="checkbox"
            checked={item.hands || false}
            onChange={(e) =>
              onUpdate(
                e.target.checked
                  ? { hands: true, handsType: item.handsType || DEFAULT_HANDS_TYPE }
                  : { hands: false, handsType: undefined },
              )
            }
          />
          手あり
        </label>
      )}
      {motionOpt?.hasHandsOption && item.hands && (
        <select
          className="select"
          value={item.handsType || DEFAULT_HANDS_TYPE}
          onChange={(e) => onUpdate({ handsType: e.target.value })}
        >
          {HANDS_TYPES.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      )}
      {/* 二つ投げの間の徒手：4動作以上で二つ投げ4動作加点（§3.5.5.5(2)⑦） */}
      {/* すでに4動作以上なら満たしているので出さない */}
      {twoThrowMotionTotal !== null && twoThrowMotionTotal < 4 && (
        <div
          className="tech-status"
          title="二つ投げで投げてから受けるまでに徒手を4動作以上すると +0.1（同じ内容は演技全体で1回だけ）"
        >
          4動作以上で加点（二つ投げの間 {twoThrowMotionTotal}動作）
        </div>
      )}
    </>
  );
}

/** シリーズの内容から自動で付くタグ（投げ／投げタン／三宙／つなぎ） */
export function SeriesTags({ series, junior }: { series: Series; junior: boolean }) {
  const tags = seriesTags(series, junior);
  if (tags.length === 0) return null;
  return (
    <span className="tag-row">
      {SERIES_TAGS.filter((t) => tags.includes(t.id)).map((t) => (
        <span key={t.id} className="tag" title={t.title}>
          {t.name}
        </span>
      ))}
    </span>
  );
}

export function SeriesCard({
  series: ser,
  sIdx,
  apparatus,
  junior,
  future = null,
  analysis: a,
  reqThrowCounts = {},
  unitAdopted,
  breakdown: b,
  isDup,
  isDupSignature,
  canRemove,
  showExec = true,
  common = false,
  noApparatus = false,
  templateOptions,
  onLoadTemplate,
  onSaveTemplate,
  onUpdateField,
  onAddItem,
  autoInput,
  onAddItems,
  onUpdateItem,
  onRemoveItem,
  onMoveItem,
  onRemoveSeries,
  onDuplicateSeries,
}: Props) {
  // シリーズを畳む（見出しだけ残す）。表示だけの状態で、採点や保存には関わらない
  const nickname = seriesNickname(ser);
  const [collapsed, setCollapsed] = useState(false);
  const seriesQualifies = a.throwCount >= 2 && a.units.some((u) => u.type === "throw" && u.hasDPlus);
  // 手具の流れ（投げてから受けるまで）と、連続を終える技の後に何か続いていないか。
  // どちらも警告だけで採点には影響しない
  const flowErrors = [
    ...checkApparatusFlow(ser, apparatus),
    ...tumblingChainEndErrors(ser),
    ...skillAfterMotionErrors(ser),
  ];
  // 規則上1シリーズ＝1ユニットなので、徒手動作のあとにはタンブリング技を足せない
  const skillAddable = canAppendSkill(ser.items);
  // 投げてからキャッチするまでは手元に手具が無いので、その間の技に手具操作は付けられない
  const handsEmpty = handsEmptyFlags(ser.items, apparatus);
  // 2つ同時キャッチは「2つとも空中にある（＝二つ投げの間）」ときだけ入力できる
  const catchTwoAllowed = catchTwoFlags(ser.items, apparatus);
  // 横投げが前提の手以外の受け方（リング）は、横投げで投げた手具を受けるときだけ出す
  const sideThrown = sideThrowCatchFlags(ser.items);
  // もう1つの手具が空中にある投げ（クラブ・リングで次々に投げる2つ目）は手具を使った投げにできない
  const useAppBlocked = useAppThrowBlockedFlags(ser.items, apparatus);
  // 二つ投げで投げてから受けるまでの徒手には「4動作以上で加点」と、その間の動作数を出す
  const twoThrowMotions = twoThrowMotionTotals(ser.items, junior, future);
  // タンブリング技の入力パターン（一覧／手動入力）。既定は一覧で、
  // ボタンで切り替えたブロックだけを覚えておく（キーはアイテムの位置）。
  const [twistModes, setTwistModes] = useState<Record<number, boolean>>({});
  const twistModeOf = (iIdx: number, item: Item) => twistModes[iIdx] ?? defaultTwistMode(item);
  const setTwistModeOf = (iIdx: number, on: boolean) => setTwistModes((m) => ({ ...m, [iIdx]: on }));
  // アイテムが増減すると位置がずれるので、覚えている入力パターンも合わせてずらす
  const shiftTwistModes = (from: number, by: number) =>
    setTwistModes((m) => {
      const next: Record<number, boolean> = {};
      Object.entries(m).forEach(([k, v]) => {
        const i = Number(k);
        if (i < from) next[i] = v;
        else if (by > 0 || i > from) next[i + by] = v;
      });
      return next;
    });
  const removeItemAt = (iIdx: number) => {
    shiftTwistModes(iIdx, -1);
    onRemoveItem(iIdx);
  };
  // 技を入れ替えたら、位置で覚えている入力パターンも一緒に入れ替える
  const moveItemAt = (iIdx: number, dir: -1 | 1) => {
    const j = iIdx + dir;
    setTwistModes((m) => {
      const next = { ...m };
      if (m[j] === undefined) delete next[iIdx];
      else next[iIdx] = m[j];
      if (m[iIdx] === undefined) delete next[j];
      else next[j] = m[iIdx];
      return next;
    });
    onMoveItem(iIdx, dir);
  };
  // 手前にロンダートが補われる更新か（補われるとこのブロックは1つ後ろにずれる）
  const updateItemAt = (iIdx: number, patch: Partial<Item>) => {
    const next = [...ser.items];
    next[iIdx] = { ...next[iIdx], ...patch } as Item;
    if (needsRoundoffBefore(next, iIdx)) shiftTwistModes(iIdx, 1);
    onUpdateItem(iIdx, patch);
  };

  // ---- 自動入力：末尾から予測した続きを半透明で見せる ----
  // 候補が出るのは「その候補が新しく当てはまった編集」の直後だけ。次に何か手で入力したら
  // （同じ候補が当てはまり続けていても）取り消す。却下・確定でも消える。
  const itemsKey = JSON.stringify(ser.items);
  const sugKey = autoInput?.[0]?.id ?? "";
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [altIdx, setAltIdx] = useState(0);
  const prevSug = useRef<string | null>(null);
  useEffect(() => {
    const first = prevSug.current === null;
    if (!first && sugKey && prevSug.current !== sugKey) {
      setShownFor(itemsKey);
      setAltIdx(0);
    } else {
      setShownFor(null);
    }
    prevSug.current = sugKey;
  }, [itemsKey, sugKey]);
  const candidates = (shownFor === itemsKey && autoInput ? autoInput : []).filter(
    (c) => !appendMakesSkillAfterMotion(ser.items, c.items),
  );
  const ghost = candidates[altIdx % Math.max(candidates.length, 1)];
  const confirmGhost = () => {
    if (!ghost || !onAddItems) return;
    setShownFor(null);
    onAddItems(ghost.items);
  };
  const onCardKeyDown = (e: React.KeyboardEvent) => {
    if (!ghost || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== "Enter" && e.key !== "Tab") return;
    // ボタン上の Enter は本来のクリックを優先。テキスト入力の中も邪魔しない
    const t = e.target as HTMLElement;
    if (t.tagName === "BUTTON" || t.tagName === "TEXTAREA" || t.tagName === "A") return;
    e.preventDefault();
    confirmGhost();
  };

  return (
    // id は改善提案（SuggestModal）からのジャンプ先
    <section className="card" id={`series-${sIdx}`} onKeyDown={onCardKeyDown}>
      <div className="line-head">
        <span>
          <button
            className={`collapse-btn${collapsed ? " is-collapsed" : ""}`}
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "シリーズを開く" : "シリーズを畳む"}
            title={collapsed ? "開く" : "畳む"}
          >
            <ChevronDown size={15} />
          </button>
          シリーズ {sIdx + 1}
          {nickname && <span className="series-nickname">{nickname}</span>}
          {isDup ? "（重複：D・本数・投げ回数に不算入）" : isDupSignature ? "（重複扱いを解除中）" : ""}
          <SeriesTags series={ser} junior={junior} />
          {collapsed && <span className="collapsed-summary">{describeSeries(ser)}｜D寄与 {b.dPart.toFixed(1)} 点</span>}
        </span>
        <span className="line-head-right">
          {onDuplicateSeries && (
            <button className="dup-btn-sm" onClick={onDuplicateSeries} title="このシリーズをコピーして下に挿す">
              <Copy size={13} /> 複製
            </button>
          )}
          {canRemove && (
            <button className="remove-btn-sm" onClick={onRemoveSeries}>
              <Trash2 size={13} /> 削除
            </button>
          )}
        </span>
      </div>
      {!collapsed && (
        <>
      {showExec && (
      <div className="exec-row">
        <label className="exec-label">
          実施減点(E)：
          <input
            className="exec-input"
            type="number"
            step="0.1"
            min="0"
            value={ser.executionDeduction || 0}
            onChange={(e) => onUpdateField({ executionDeduction: parseFloat(e.target.value) || 0 })}
          />
          点
        </label>
        {onLoadTemplate && (
          <select
            className="select tpl-select"
            value=""
            onChange={(e) => {
              if (e.target.value) onLoadTemplate(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">テンプレートから読込</option>
            {templateOptions?.some((t) => !t.otherApparatus) && (
              <optgroup label="この手具">
                {templateOptions
                  .filter((t) => !t.otherApparatus)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            )}
            {templateOptions?.some((t) => t.otherApparatus) && (
              <optgroup label="他の手具">
                {templateOptions
                  .filter((t) => t.otherApparatus)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（{t.otherApparatus}）
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        )}
        {onSaveTemplate && (
          <button className="io-btn" onClick={onSaveTemplate}>
            テンプレートに保存
          </button>
        )}
      </div>
      )}
      {isDupSignature && (
        <div className="dup-override">
          <label className="check-req">
            <input
              type="checkbox"
              checked={ser.notDuplicate || false}
              onChange={(e) => onUpdateField({ notDuplicate: e.target.checked })}
            />
            前のシリーズと同じ構成だが、実際は別の内容（重複として扱わない）
          </label>
          <p className="hint">
            シェネで腕の使い方を変える、動作の内訳を変える（4シェネ→3シェネ＋前転 など）といった、
            入力項目に現れない違いがある場合にチェックします。チェックすると難度点・加点・本数・投げ回数に算入されます。
          </p>
        </div>
      )}
      <div className="skill-row">
        {ser.items.map((item, iIdx) => (
          <div key={iIdx} className="skill-block">
            <ItemEditor
              item={item}
              apparatus={apparatus}
              junior={junior}
              future={future}
              common={common}
              noApparatus={noApparatus}
              twistMode={twistModeOf(iIdx, item)}
              onTwistModeChange={(on) => setTwistModeOf(iIdx, on)}
              flow={skillFlowAfter(prevSkillId(ser.items, iIdx))}
              prevMotionId={prevMotionId(ser.items, iIdx)}
              handsEmpty={handsEmpty[iIdx]}
              catchTwoAllowed={catchTwoAllowed[iIdx]}
              sideThrown={sideThrown[iIdx]}
              useAppThrowBlocked={useAppBlocked[iIdx]}
              tech={b.techItems[iIdx]}
              reqThrowCounts={reqThrowCounts}
              twoThrowMotionTotal={twoThrowMotions[iIdx]}
              onUpdate={(patch) => updateItemAt(iIdx, patch)}
            />
            {/* 技の両端：隣の技と入れ替える矢印（中央は削除） */}
            <div className="item-actions">
              <button
                className="move-btn"
                onClick={() => moveItemAt(iIdx, -1)}
                disabled={iIdx === 0 || moveMakesSkillAfterMotion(ser.items, iIdx, -1)}
                aria-label="前の技と入れ替え"
                title="前の技と入れ替え"
              >
                <ChevronLeft size={15} />
              </button>
              <button className="remove-btn-xs" onClick={() => removeItemAt(iIdx)} aria-label="削除">
                <X size={12} />
              </button>
              <button
                className="move-btn"
                onClick={() => moveItemAt(iIdx, 1)}
                disabled={iIdx === ser.items.length - 1 || moveMakesSkillAfterMotion(ser.items, iIdx, 1)}
                aria-label="次の技と入れ替え"
                title="次の技と入れ替え"
              >
                <ChevronRight size={15} />
              </button>
            </div>
            {iIdx < ser.items.length - 1 && <div className="arrow">→</div>}
          </div>
        ))}
        {ghost &&
          ghost.items.map((gi, k) => (
            <div key={`ghost-${k}`} className="skill-block is-ghost" aria-label="自動入力の候補">
              {k === 0 && <div className="arrow">→</div>}
              <span className="ghost-label">{itemLabel(gi)}</span>
            </div>
          ))}
      </div>
      {ghost && (
        <div className="auto-input-bar" role="status">
          <span className="auto-input-text">
            自動入力：<b>{ghost.label}</b>
            <span className="hint-inline">（Enter / Tab で確定）</span>
          </span>
          <button className="io-btn" onClick={confirmGhost}>
            確定
          </button>
          {candidates.length > 1 && (
            <button className="io-btn" onClick={() => setAltIdx((i) => (i + 1) % candidates.length)}>
              別案 {(altIdx % candidates.length) + 1}/{candidates.length}
            </button>
          )}
          <button className="io-btn" onClick={() => setShownFor(null)}>
            却下
          </button>
        </div>
      )}
      <div className="add-row">
        {!noApparatus && (
          <button className="add-btn-sm" onClick={() => onAddItem("throw")}>
            ＋ 投げ
          </button>
        )}
        <button
          className="add-btn-sm"
          onClick={() => onAddItem("skill")}
          disabled={!skillAddable}
          title={skillAddable ? undefined : "徒手動作のあとにはタンブリング技を入力できません（規則上1シリーズ＝1ユニット）。シリーズを分けてください"}
        >
          ＋ タンブリング技
        </button>
        <button className="add-btn-sm" onClick={() => onAddItem("motion")}>
          ＋ 徒手動作
        </button>
        {!noApparatus && (
          <button className="add-btn-sm" onClick={() => onAddItem("catch")}>
            ＋ キャッチ
          </button>
        )}
      </div>
      {a.units.map((u, ui) => (
        <div key={ui} className="unit-result">
          {u.type === "tumbling"
            ? `タンブリング塊：難度 ${u.finalDiff}`
            : u.isThrow
              ? `投げ：難度 ${u.finalDiff}（${
                  u.isThrowTumbling ? "転回系としてカウント・投げタン" : "徒手系としてカウント"
                }｜難度は${u.diffFromHand ? "徒手系" : "転回系"}由来｜徒手${u.handDiff}/転回${
                  u.tumblingDiff ?? "—"
                }）`
              : `徒手：難度 ${u.finalDiff}（徒手系としてカウント）`}
          {`　／ 最大連続宙返り ${maxSaltoChain(u.skills.map((s) => s.skillId))} 回`}
          {!unitAdopted[ui] && <span className="unit-unadopted">難度不採用</span>}
        </div>
      ))}
      {a.units.some((_, ui) => !unitAdopted[ui]) && (
        <p className="hint">
          ※「難度不採用」は同じ内容の難度を既に数えているため難度点に算入しないという意味で、
          実施しなかった扱いにはなりません（技術加点・連続投げ加点・本数・投げ回数には算入されます）。
        </p>
      )}
      {seriesQualifies && <div className="bonus-note">連続投げ加点の対象（投げ2回以上＋D難度以上）</div>}
      {flowErrors.map((err, ei) => (
        <div key={ei} className="flow-error">
          ⚠ {err}
        </div>
      ))}
      <div className="series-breakdown">
        <div className="breakdown-title">シリーズの加点・減点</div>
        {b.tumRows.length === 0 ? (
          <div className="breakdown-row">
            <span>D：タンブリング難度点</span>
            <span>0.0</span>
          </div>
        ) : (
          b.tumRows.map((row, ri) => <DiffRowLine key={`t${ri}`} label="D：タンブリング難度点" row={row} />)
        )}
        {b.handRows.length === 0 ? (
          <div className="breakdown-row">
            <span>D：徒手難度点</span>
            <span>0.0</span>
          </div>
        ) : (
          b.handRows.map((row, ri) => <DiffRowLine key={`h${ri}`} label="D：徒手難度点" row={row} />)
        )}
        <div className="breakdown-row">
          <span>D：連続投げ加点</span>
          <span>{b.sBonus.toFixed(1)}</span>
        </div>
        <div className="breakdown-row">
          <span>D：技術加点</span>
          <span>{b.tech.toFixed(1)}</span>
        </div>
        <div className="breakdown-row">
          <span>D：手具操作加点</span>
          <span>{b.appOp.toFixed(1)}</span>
        </div>
        {hasTwoThrow(apparatus) && (
          <div className="breakdown-row">
            <span>D：二つ投げ4動作加点</span>
            <span>{b.twoMot.toFixed(1)}</span>
          </div>
        )}
        <div className="breakdown-row">
          <span>A：手具操作不足減点</span>
          <span>-{b.noApp.toFixed(1)}</span>
        </div>
        <div className="breakdown-row">
          <span>E：実施減点</span>
          <span>-{b.exec.toFixed(1)}</span>
        </div>
        <div className="breakdown-total">
          <span>D寄与</span>
          <span>{b.dPart.toFixed(1)} 点</span>
        </div>
        {isDup && (
          <p className="hint">※重複シリーズのため、難度点・加点ともにDに不算入（本数・投げ回数にも不算入）</p>
        )}
        {!isDup && isDupSignature && (
          <p className="hint">※同一構成ですが「別の内容」として重複扱いを解除中（通常のシリーズとして算入）</p>
        )}
      </div>
        </>
      )}
    </section>
  );
}
