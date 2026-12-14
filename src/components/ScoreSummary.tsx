import { hasTwoThrow } from "../scoring/constants";
import type { ScoreResult } from "../scoring/score";
import type { ApparatusKey } from "../scoring/types";

/** 必須要素チェック + 点数集計の表示 */
export function ScoreSummary({ result, apparatus }: { result: ScoreResult; apparatus: ApparatusKey }) {
  const {
    required,
    missing,
    deepMotionChecks,
    deepMotionDeduction,
    flexCheck,
    flexDeduction,
    handOpChecks,
    handOpDeduction,
    apparatusElementChecks,
    apparatusElementDeduction,
    violationChecks,
    violationDeduction,
    artDeduction,
    artCapExcess,
    artRows,
    connectNoApparatus,
    tumblingScore,
    handScore,
    handElementRows,
    handElementScore,
    ropeJumpRows,
    ropeJumpScore,
    seriesBonus,
    techniqueCount,
    techniqueBonus,
    apparatusOpBonus,
    twoThrowMotionBonus,
    jumpVarietyBonus,
    dScore,
    noApparatusDeduction,
    missingDirCount,
    directionDeduction,
    totalThrowCount,
    performedThrowCount,
    overThrowCount,
    requiredThrowCount,
    maxThrowCount,
    throwCountDeduction,
    throwCountOverDeduction,
    maxChainAll,
    saltoChainDeduction,
    throwKindCount,
    catchKindCount,
    varietyDeduction,
    missingElementDeduction,
    connectMissingDeduction,
    tumOpKindsDeduction,
    aDeduction,
    aScore,
    seriesExecutionDeduction,
    overallExecutionDeduction,
    executionDeduction,
    eScore,
    grandTotal,
  } = result;

  return (
    <>
      <section className="card" style={{ marginTop: 14 }}>
        <div className="line-head">必須要素チェック</div>
        <ul className="check-list">
          {required.map((r) => (
            <li key={r.key} className="check-item" title={r.tip}>
              <span className={`mark ${r.passed === false ? "ng" : r.passed === null ? "pending" : "ok"}`}>
                {r.passed === false ? "×" : r.passed === null ? "?" : "✓"}
              </span>
              <span className={r.passed === false ? "ng-text" : "ok-text"}>{r.label}</span>
              {r.passed === false && !!r.deduction && (
                <span className="ng-text">-{r.deduction.toFixed(1)}</span>
              )}
            </li>
          ))}
        </ul>
        {missing.length > 0 && <div className="missing-box">不足要素 {missing.length} 件</div>}
        {connectNoApparatus && <div className="warn-box">つなぎ技のA難度に手具操作がありません（減点対象）</div>}

        {apparatusElementChecks.length > 0 && (
          <>
            <div className="line-head" style={{ marginTop: 12 }}>手具別必須要素（§3.2）</div>
            <ul className="check-list">
              {apparatusElementChecks.map((r) => (
                <li key={r.key} className="check-item">
                  <span className={`mark ${r.passed ? "ok" : "ng"}`}>{r.passed ? "✓" : "×"}</span>
                  <span className={r.passed ? "ok-text" : "ng-text"}>{r.label}</span>
                  {!r.passed && <span className="ng-text">-0.3</span>}
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="line-head" style={{ marginTop: 12 }}>基本徒手・柔軟・手具操作の多様性</div>
        <ul className="check-list">
          {[...deepMotionChecks, flexCheck, ...handOpChecks].map((r) => (
            <li key={r.key} className="check-item" title={r.tip}>
              <span className={`mark ${r.passed ? "ok" : "ng"}`}>{r.passed ? "✓" : "×"}</span>
              <span className={r.passed ? "ok-text" : "ng-text"}>{r.label}</span>
              {!r.passed && !!r.deduction && <span className="ng-text">-{r.deduction.toFixed(1)}</span>}
            </li>
          ))}
        </ul>

        <div className="line-head" style={{ marginTop: 12 }}>違反・欠如（§3.5.6.3）</div>
        <ul className="check-list">
          {violationChecks.map((r) => (
            <li key={r.key} className="check-item">
              <span className={`mark ${r.passed ? "ok" : "ng"}`}>{r.passed ? "✓" : "×"}</span>
              <span className={r.passed ? "ok-text" : "ng-text"}>
                {r.label}
                {r.passed ? "：なし" : "：該当"}
              </span>
              {!r.passed && <span className="ng-text">-0.3</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card card-total">
        <div className="line-head">点数集計</div>

        <div className="category-head">D（難度）— 加点</div>
        <div className="total-row">
          <span>タンブリング難度点（上位3本）</span>
          <span>{tumblingScore.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>
            徒手難度点（上位3つ）
            {ropeJumpScore > 0 && (
              <>
                {" "}
                ／うちロープ跳び{" "}
                {ropeJumpRows
                  .filter((r) => r.inTop)
                  .map((r) => `${r.label}(${r.difficulty})`)
                  .join("・")}
              </>
            )}
            {handElementScore > 0 && (
              <>
                {" "}
                ／うち単独の徒手系要素{" "}
                {handElementRows
                  .filter((r) => r.inTop)
                  .map((r) => `${r.name}(${r.difficulty})`)
                  .join("・")}
              </>
            )}
          </span>
          <span>{handScore.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>連続投げ加点</span>
          <span>{seriesBonus.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>技術加点（視野外・手以外・手具｜{techniqueCount}件）</span>
          <span>{techniqueBonus.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>手具操作加点（難度E＋技の最中の投げ／同じタンブリングの宙返り2つ以上で手具操作・最大0.1）</span>
          <span>{apparatusOpBonus.toFixed(1)} 点</span>
        </div>
        {hasTwoThrow(apparatus) && (
          <div className="total-row">
            <span>二つ投げ4動作加点</span>
            <span>{twoThrowMotionBonus.toFixed(1)} 点</span>
          </div>
        )}
        {apparatus === "rope" && (
          <div className="total-row">
            <span>様々な跳び加点（6m移動連続跳びに2重跳び3回以上）</span>
            <span>{jumpVarietyBonus.toFixed(1)} 点</span>
          </div>
        )}
        <div className="subtotal-row">
          <span>D 小計</span>
          <span>{dScore.toFixed(1)} 点</span>
        </div>

        <div className="category-head">A（芸術と多様性）— 10点満点から減点</div>
        <div className="total-row">
          <span>転回中の手具操作なし（投げなしタンブリング＋つなぎ技のA難度 その都度0.1｜上限0.4）</span>
          <span>-{noApparatusDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>方向系不足減点（不足 {missingDirCount} 系統）</span>
          <span>-{directionDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>
            投げ回数不足減点（投げ {totalThrowCount} 回／必要 {requiredThrowCount} 回）
          </span>
          <span>-{throwCountDeduction.toFixed(1)} 点</span>
        </div>
        {maxThrowCount !== null && (
          <div className="total-row">
            <span>
              投げ回数超過減点（投げ {performedThrowCount} 回／上限 {maxThrowCount} 回
              {overThrowCount > 0 ? `・超過 ${overThrowCount} 回` : ""}）
            </span>
            <span>-{throwCountOverDeduction.toFixed(1)} 点</span>
          </div>
        )}
        <div
          className="total-row"
          title="宙返り系が途切れず続いた最大の回数。A難度技（ロンダート・バク転等）は連鎖を切り、きりもみ系は宙返りの連続の中でだけ宙返りとして数える。2連続で −0.1、無しで −0.2"
        >
          <span>連続宙返り減点（最大 {maxChainAll} 回連続）</span>
          <span>-{saltoChainDeduction.toFixed(1)} 点</span>
        </div>
        <div
          className="total-row"
          title="投げ方・受け方それぞれ3種類必要（通常・視野外・手以外・手具を使った・横投げ・無回転・技の最中の投げなど。チェックの組み合わせ全体で1種類。左手投げ・二つ投げは種類に数えない）。1種類不足につき −0.1、合計の上限0.5"
        >
          <span>
            投げ方・受け方の種類不足減点（投げ{throwKindCount}/3・受け{catchKindCount}/3｜上限0.5）
          </span>
          <span>-{varietyDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>つなぎ技なし減点（転回系の多様性の細目）</span>
          <span>-{connectMissingDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>転回中の手具操作が2種類未満（転回中の操作の細目）</span>
          <span>-{tumOpKindsDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>必須要素の欠如減点（タンブリング本数／0.3）</span>
          <span>-{missingElementDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>
            基本徒手の不足減点（深い運動／
            {deepMotionChecks.filter((c) => !c.passed).length > 0
              ? deepMotionChecks
                  .filter((c) => !c.passed)
                  .map((c) => c.label)
                  .join("・")
              : "不足なし"}
            ）
          </span>
          <span>-{deepMotionDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>柔軟の徒手の不足減点（{flexCheck.passed ? "実施あり" : "実施なし"}）</span>
          <span>-{flexDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>
            手具操作の多様性減点（
            {handOpChecks.filter((c) => !c.passed).length > 0
              ? handOpChecks
                  .filter((c) => !c.passed)
                  .map((c) => c.label)
                  .join("・")
              : "不足なし"}
            ）
          </span>
          <span>-{handOpDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>手具別必須要素の欠如減点（§3.2／1つにつき0.3）</span>
          <span>-{apparatusElementDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>違反・欠如減点（§3.5.6.3／開始・終了・音楽・徒手系群）</span>
          <span>-{violationDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>
            芸術と多様性の欠点（§3.5.6.4／
            {artRows.filter((r) => r.value > 0).length > 0
              ? artRows
                  .filter((r) => r.value > 0)
                  .map((r) => `${r.name} -${r.value.toFixed(1)}`)
                  .join("・")
              : "該当なし"}
            ）
          </span>
          <span>-{artDeduction.toFixed(1)} 点</span>
        </div>
        {artCapExcess > 0 && (
          <div className="total-row" title="徒手系の多様性（深い運動・柔軟）とさまざまな操作（手具操作の多様性）は、自動判定ぶんと手入力ぶんを合わせて欠点テーブルの項目上限1.00で頭打ちにする">
            <span>欠点テーブルの項目上限（各1.00）を超えた分</span>
            <span>+{artCapExcess.toFixed(1)} 点</span>
          </div>
        )}
        <div className="subtotal-row">
          <span>A 残点（10 − {aDeduction.toFixed(1)}）</span>
          <span>{aScore.toFixed(1)} 点</span>
        </div>

        <div className="category-head">E（実施）— 10点満点から減点</div>
        <div className="total-row">
          <span>各シリーズの実施減点合計</span>
          <span>-{seriesExecutionDeduction.toFixed(1)} 点</span>
        </div>
        <div className="total-row">
          <span>演技全体の実施減点</span>
          <span>-{overallExecutionDeduction.toFixed(1)} 点</span>
        </div>
        <div className="subtotal-row">
          <span>E 残点（10 − {executionDeduction.toFixed(1)}）</span>
          <span>{eScore.toFixed(1)} 点</span>
        </div>

        <div className="total-row">
          <span>投げ回数</span>
          <span>
            {performedThrowCount} 回
            {maxThrowCount !== null && performedThrowCount !== totalThrowCount
              ? `（要素・難度に算入 ${totalThrowCount} 回）`
              : ""}
          </span>
        </div>
        <div className="grand-row">
          <span>合計（D + A残点 + E残点）</span>
          <span className="grand-score">{grandTotal.toFixed(1)}</span>
        </div>
      </section>
    </>
  );
}
