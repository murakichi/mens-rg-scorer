import { Plus } from "lucide-react";
import { SeriesCard } from "./SeriesCard";
import {
  canAppendSkill,
  moveMakesSkillAfterMotion,
  needsRoundoffBefore,
  requiredThrowCounts,
  roundoffItem,
} from "../scoring/analysis";
import { autoInputSuggestions } from "../scoring/autoInput";
import { duplicateSeriesAt } from "./seriesEdit";
import { computeScore } from "../scoring/score";
import type { ApparatusKey, FutureLevel, Item, Series } from "../scoring/types";

export const emptySeries = (): Series => ({
  executionDeduction: 0,
  items: [{ kind: "skill", skillId: "", hasApparatus: false, isThrow: false }],
});

export const newItem = (kind: Item["kind"]): Item => {
  if (kind === "throw") return { kind: "throw", throwTypes: [], reqTypes: [] };
  if (kind === "catch") return { kind: "catch", catchTypes: [], catchTwo: false };
  if (kind === "skill") return { kind: "skill", skillId: "", hasApparatus: false, isThrow: false };
  if (kind === "ropeJump") return { kind: "ropeJump", jumpId: "", isMoving6m: false };
  return { kind: "motion", motionId: "" };
};

/** 初期状態（空のskill1つだけ）かどうか — addItem 時の置き換え判定に使う */
const isPristine = (items: Item[]) =>
  items.length === 1 &&
  items[0].kind === "skill" &&
  !items[0].skillId &&
  !items[0].hasApparatus &&
  !items[0].isThrow;

export interface SeriesTemplateOption {
  id: string;
  name: string;
  /** 現在の手具と違う手具で作られたテンプレートか（プルダウンの見出しを分ける） */
  otherApparatus?: string;
}

interface Props {
  series: Series[];
  apparatus: ApparatusKey;
  junior: boolean;
  /** 十年後モードの上限難度（null＝OFF）。技の選択肢と難度表示に反映する。 */
  future?: FutureLevel;
  onChange: (next: Series[]) => void;
  /** 自動入力（おすすめ表示）を出すか。既定は出す */
  autoInputEnabled?: boolean;
  /** 採点結果。省略時はこのコンポーネント内で計算する（テンプレート編集用） */
  result?: ReturnType<typeof computeScore>;
  /** シリーズカードに出すテンプレート読み込みプルダウンの選択肢 */
  templateOptions?: SeriesTemplateOption[];
  onLoadTemplate?: (sIdx: number, templateId: string) => void;
  onSaveTemplate?: (sIdx: number) => void;
  /** シリーズ追加ボタンの文言 */
  addLabel?: string;
  /** シリーズを増やせるか（1シリーズのテンプレート編集では false） */
  allowAdd?: boolean;
  /** 実施減点の行を出すか */
  showExec?: boolean;
  /** 共通テンプレートの編集か（手具固有の入力を出さない） */
  common?: boolean;
  /** 手具無しの入力か（投げ・キャッチ・手具操作を出さない。レーティング用） */
  noApparatus?: boolean;
}

/**
 * シリーズ一覧の編集UI（個人モード）。
 * 通常の採点画面とテンプレート管理画面の両方で同じコンポーネントを使う。
 */
export function SeriesListEditor({
  series,
  apparatus,
  junior,
  future = null,
  autoInputEnabled = true,
  onChange,
  result,
  templateOptions,
  onLoadTemplate,
  onSaveTemplate,
  addLabel = "シリーズを追加",
  allowAdd = true,
  showExec = true,
  common = false,
  noApparatus = false,
}: Props) {
  const score = result ?? computeScore(series, apparatus, { junior, future });
  // 必須投げ（左手投げ・二つ投げ）を演技全体で何回実施したか。満たしていれば他の投げでは「必須」と出さない
  const reqThrowCounts = requiredThrowCounts(series);

  const edit = (fn: (draft: Series[]) => void) => {
    const n = structuredClone(series);
    fn(n);
    onChange(n);
  };
  const addItem = (sIdx: number, kind: Item["kind"]) =>
    edit((n) => {
      // 規則上1シリーズ＝1ユニットなので、徒手動作のあとにはタンブリング技を足さない
      if (kind === "skill" && !isPristine(n[sIdx].items) && !canAppendSkill(n[sIdx].items)) return;
      const item = newItem(kind);
      n[sIdx].items = isPristine(n[sIdx].items) ? [item] : [...n[sIdx].items, item];
    });
  const addItems = (sIdx: number, items: Item[]) =>
    edit((n) => {
      n[sIdx].items = [...(isPristine(n[sIdx].items) ? [] : n[sIdx].items), ...structuredClone(items)];
    });
  const updateItem = (sIdx: number, iIdx: number, patch: Partial<Item>) =>
    edit((n) => {
      const items = n[sIdx].items;
      items[iIdx] = { ...items[iIdx], ...patch } as Item;
      // 何もないところでいきなり後方の宙返りを選んだら、手前にロンダートを補う
      if (needsRoundoffBefore(items, iIdx)) items.splice(iIdx, 0, roundoffItem());
    });
  /** 技を隣の技と入れ替える（両端では何もしない） */
  const moveItem = (sIdx: number, iIdx: number, dir: -1 | 1) =>
    edit((n) => {
      const items = n[sIdx].items;
      const j = iIdx + dir;
      if (j < 0 || j >= items.length) return;
      if (moveMakesSkillAfterMotion(items, iIdx, dir)) return;
      [items[iIdx], items[j]] = [items[j], items[iIdx]];
    });
  const removeItem = (sIdx: number, iIdx: number) =>
    edit((n) => {
      n[sIdx].items.splice(iIdx, 1);
      if (n[sIdx].items.length === 0) n[sIdx].items.push(newItem("skill"));
    });
  const updateSeriesField = (sIdx: number, patch: Partial<Series>) =>
    edit((n) => {
      n[sIdx] = { ...n[sIdx], ...patch };
    });
  const removeSeries = (sIdx: number) => {
    if (series.length > 1) onChange(series.filter((_, i) => i !== sIdx));
  };
  const addSeries = () => onChange([...structuredClone(series), emptySeries()]);
  /** シリーズをコピーして直後に挿す（中身は `seriesEdit.ts`） */
  const duplicateSeries = (sIdx: number) => onChange(duplicateSeriesAt(series, sIdx));

  return (
    <>
      {series.map((ser, sIdx) => (
        <SeriesCard
          key={sIdx}
          series={ser}
          sIdx={sIdx}
          apparatus={apparatus}
          junior={junior}
          future={future}
          analysis={score.analysis[sIdx]}
          reqThrowCounts={reqThrowCounts}
          unitAdopted={score.unitAdopted[sIdx]}
          breakdown={score.seriesBreakdowns[sIdx]}
          isDup={score.dupFlags[sIdx]}
          isDupSignature={score.dupSignatureFlags[sIdx]}
          canRemove={series.length > 1}
          showExec={showExec}
          common={common}
          noApparatus={noApparatus}
          templateOptions={templateOptions}
          onLoadTemplate={onLoadTemplate && ((id) => onLoadTemplate(sIdx, id))}
          onSaveTemplate={onSaveTemplate && (() => onSaveTemplate(sIdx))}
          onUpdateField={(patch) => updateSeriesField(sIdx, patch)}
          onAddItem={(kind) => addItem(sIdx, kind)}
          autoInput={autoInputEnabled ? autoInputSuggestions(series, sIdx, junior, apparatus) : undefined}
          onAddItems={(items) => addItems(sIdx, items)}
          onUpdateItem={(iIdx, patch) => updateItem(sIdx, iIdx, patch)}
          onRemoveItem={(iIdx) => removeItem(sIdx, iIdx)}
          onMoveItem={(iIdx, dir) => moveItem(sIdx, iIdx, dir)}
          onRemoveSeries={() => removeSeries(sIdx)}
          /* シリーズを増やせない画面（シリーズテンプレート・レーティング）では出さない。
             親が先頭1本しか受け取らないので、押しても何も起きないボタンになる。 */
          onDuplicateSeries={allowAdd ? () => duplicateSeries(sIdx) : undefined}
        />
      ))}
      {allowAdd && (
        <button className="add-btn" onClick={addSeries}>
          <Plus size={14} /> {addLabel}
        </button>
      )}
    </>
  );
}
