import { describe, it, expect } from "vitest";
import { computeScore } from "../score";
import type { Series, Item } from "../types";

const S = (...items: Item[]): Series => ({ executionDeduction: 0, items });

// =========================================================================
// §3.5.5.5(3) 投げの経路：手具を保持して行うE難度の転回系に「投げ」が含まれる → +0.10。
//   技の最中の投げ（isThrow）があれば、手具操作のチェックは要らない。シリーズとしてE難度なら成立。
//   加点は apparatusOpBonus（1演技で最大0.10）で、tumblingScore には上乗せしない（二重計上しない）。
// =========================================================================
describe("手具操作加点 §3.5.5.5(3)〔技の最中の投げ〕", () => {
  it("E難度タンブリング＋技の最中の投げ → 手具操作なしでも +0.10（難度の点は0.70のまま）", () => {
    const r = computeScore([S({ kind: "skill", skillId: "e_doublelay", isThrow: true }, { kind: "catch" })], "stick");
    expect(r.tumblingScore).toBeCloseTo(0.7, 5);
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });

  it("手具操作のチェックがあっても結果は同じ（投げだけで足りる）", () => {
    const r = computeScore(
      [S({ kind: "skill", skillId: "e_doublelay", isThrow: true, hasApparatus: true }, { kind: "catch" })],
      "stick",
    );
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });

  it("きりもみ系で投げても、シリーズがE難度なら加点（操作はできないが投げは離す動作）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "a_roundoff" },
        { kind: "skill", skillId: "e_doublelay" },
        { kind: "skill", skillId: "b_kirimomi", isThrow: true },
        { kind: "catch" },
      )],
      "stick",
    );
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });

  it("E難度でも投げが無ければ加点なし（操作1回だけも同じ）", () => {
    const r = computeScore([S({ kind: "skill", skillId: "e_doublelay" }, { kind: "catch" })], "stick");
    expect(r.tumblingScore).toBeCloseTo(0.7, 5);
    expect(r.apparatusOpBonus).toBeCloseTo(0, 5);
  });

  it("投げがあってもシリーズがE未満なら加点なし", () => {
    const r = computeScore([S({ kind: "skill", skillId: "b_front", isThrow: true }, { kind: "catch" })], "stick");
    expect(r.apparatusOpBonus).toBeCloseTo(0, 5);
  });

  it("難度は投げを含めて判定する：投げを除いたシリーズがD以上なら、投げでE（投げの+1）になるので加点", () => {
    // 投げを除くとD（0.50・加点なし）→ 技の最中の投げで +1 されてE（0.70）→ 加点
    const noThrow = computeScore([S({ kind: "skill", skillId: "d_back2twist" }, { kind: "catch" })], "stick");
    expect(noThrow.apparatusOpBonus).toBeCloseTo(0, 5);
    const withThrow = computeScore(
      [S({ kind: "skill", skillId: "d_back2twist", isThrow: true }, { kind: "catch" })],
      "stick",
    );
    expect(withThrow.tumblingScore).toBeCloseTo(0.7, 5);
    expect(withThrow.apparatusOpBonus).toBeCloseTo(0.1, 5);
    // 投げを除いてC止まり（投げを足してもD）なら加点なし
    const lowC = computeScore(
      [S({ kind: "skill", skillId: "c_front1full", isThrow: true }, { kind: "catch" })],
      "stick",
    );
    expect(lowC.tumblingScore).toBeCloseTo(0.5, 5);
    expect(lowC.apparatusOpBonus).toBeCloseTo(0, 5);
  });

  it("条件を満たすシリーズが2本あっても、加点は1演技で0.10", () => {
    const one = S({ kind: "skill", skillId: "e_doublelay", isThrow: true }, { kind: "catch" });
    const two = S({ kind: "skill", skillId: "e_doublelay", isThrow: true, hasApparatus: true }, { kind: "catch" });
    const r = computeScore([one, two], "stick");
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });
});

// =========================================================================
// 手具操作加点 APPARATUS_OP_BONUS（ルール §3.5.5.5(3) 2回以上の操作の経路）
//   手具を保持して行うE難度の転回系に「2回以上の操作」が含まれる → +0.10。
//   実装：シリーズ内の宙返りで hasApparatus が2つ以上 & いずれかのユニットが最高難度E。
//   （つなぎ技のA難度での操作は数えない — 下の〔操作2回は宙返りで〕）
// =========================================================================
describe("手具操作加点 §3.5.5.5(3)〔2回以上の操作〕", () => {
  it("E難度ユニットに手具操作2回（宙返り2つ） → +0.10", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "skill", skillId: "b_front", hasApparatus: true },
        { kind: "catch" },
      )],
      "stick",
    );
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });

  it("手具操作が1回だけなら加点なし", () => {
    const r = computeScore([S({ kind: "skill", skillId: "e_doublelay", hasApparatus: true }, { kind: "catch" })], "stick");
    expect(r.apparatusOpBonus).toBeCloseTo(0, 5);
  });

  it("操作2回でも最高難度がE未満なら加点なし（D止まり）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "d_doubleback", hasApparatus: true },
        { kind: "skill", skillId: "a_cartwheel", hasApparatus: true },
        { kind: "catch" },
      )],
      "stick",
    );
    // d_doubleback D + a_cartwheel(A除外) → D。E未満 → appOp 0
    expect(r.apparatusOpBonus).toBeCloseTo(0, 5);
  });
});

// =========================================================================
// 二つ投げ4動作加点 TWOTHROW_MOTION_BONUS（ルール §3.5.5.5(2)⑦）
//   2本投げ〜受けの区間に徒手動作が合計4動作以上 → +0.10。
// =========================================================================
describe("二つ投げ4動作加点 §3.5.5.5(2)⑦", () => {
  it("二つ投げ区間に4動作 → +0.10", () => {
    const r = computeScore(
      [S({ kind: "throw", reqTypes: ["twothrow"] }, { kind: "motion", motionId: "m4" }, { kind: "catch" })],
      "clubs",
    );
    expect(r.twoThrowMotionBonus).toBeCloseTo(0.1, 5);
  });

  it("二つ投げ区間の動作が3動作なら加点なし", () => {
    const r = computeScore(
      [S({ kind: "throw", reqTypes: ["twothrow"] }, { kind: "motion", motionId: "m3" }, { kind: "catch" })],
      "clubs",
    );
    expect(r.twoThrowMotionBonus).toBeCloseTo(0, 5);
  });

  it("二つ投げでない投げなら4動作あっても加点なし", () => {
    const r = computeScore(
      [S({ kind: "throw" }, { kind: "motion", motionId: "m4" }, { kind: "catch" })],
      "clubs",
    );
    expect(r.twoThrowMotionBonus).toBeCloseTo(0, 5);
  });
});

// =========================================================================
// §3.5.5.5(3) は「最大0.10点」。実装は E_BONUS（投げ）と APPARATUS_OP_BONUS（操作）を
// 別々に加算するため、両条件を満たすと 0.20 になりうる。→ 既報 issue #3。
// =========================================================================
describe("§3.5.5.5(3) 上限0.10の逸脱", () => {
  it.skip("E＋投げ＋操作2回でも (3)由来の加点は0.10まで（→ issue #3、修正後 skip 解除）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", isThrow: true, hasApparatus: true },
        { kind: "skill", skillId: "a_cartwheel", hasApparatus: true },
        { kind: "catch" },
      )],
      "stick",
    );
    // ルール：E転回系の基礎0.7 ＋ (3)由来0.10 = 0.80 が上限。
    // 実装：tumblingScore 0.80（E_BONUS込）＋ apparatusOpBonus 0.10 = 0.90 になる。
    expect(r.tumblingScore + r.apparatusOpBonus).toBeCloseTo(0.8, 5);
  });
});

// =========================================================================
// §3.5.5.5(3) の局所性：操作は「E難度転回系に」含まれる必要がある。
// 実装はシリーズ全体で操作を数えE判定も別ユニットで良いため、E転回系の外の
// 操作でも成立する。→ issue #6。
// =========================================================================
describe("§3.5.5.5(3) 操作の局所性", () => {
  it.skip("E転回系に操作が無ければ手具操作加点は成立しない（→ issue #6、修正後 skip 解除）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: false }, // E転回系・操作なし
        { kind: "catch" },
        { kind: "skill", skillId: "b_backsalto", hasApparatus: true }, // 操作はCユニット側
        { kind: "skill", skillId: "b_front", hasApparatus: true },
        { kind: "catch" },
      )],
      "stick",
    );
    // ルール：E転回系に操作が含まれない → apparatusOpBonus = 0
    // 実装：0.10（シリーズ全体で操作2回 & いずれかE のため）
    expect(r.apparatusOpBonus).toBeCloseTo(0, 5);
  });
});

// =========================================================================
// §3.5.5.5(3) 操作の経路：数えるのはシリーズ内の**宙返り**での操作だけ（オーナー 2026-12-14）。
//   つなぎ技のA難度（ロンダートなど）で操作しても2回には数えない。
// =========================================================================
describe("手具操作加点 §3.5.5.5(3)〔操作2回は宙返りで〕", () => {
  it("宙返り1つ＋つなぎ（A難度）の操作で2回になっても加点しない", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "skill", skillId: "a_roundoff", hasApparatus: true },
        { kind: "skill", skillId: "b_front" },
      )],
      "stick",
    );
    expect(r.apparatusOpBonus).toBe(0);
  });

  it("入りのロンダート＋宙返り1つの操作でも加点しない", () => {
    const r = computeScore(
      [S({ kind: "skill", skillId: "a_roundoff", hasApparatus: true }, { kind: "skill", skillId: "e_doublelay", hasApparatus: true })],
      "stick",
    );
    expect(r.apparatusOpBonus).toBe(0);
  });

  it("宙返り2つで操作すれば加点（つなぎを挟んでもよい）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "skill", skillId: "a_roundoff" },
        { kind: "skill", skillId: "b_front", hasApparatus: true },
      )],
      "stick",
    );
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });
});

// =========================================================================
// §3.5.5.5(3) はタンブリング（ユニット）ごと：徒手を挟むと別のタンブリングなので、操作を合わせて数えない
// （オーナー 2026-12-14。連続の中である必要はなく、つなぎ技を挟むのはよい）
// =========================================================================
describe("手具操作加点 §3.5.5.5(3)〔徒手を挟めば別のタンブリング〕", () => {
  it("E難度の宙返り(操作)→側転（徒手）→前宙(操作) は別のタンブリングになり、加点しない", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "motion", motionId: "a_cartwheel", count: 1 } as Item,
        { kind: "skill", skillId: "b_front", hasApparatus: true },
      )],
      "stick",
    );
    expect(r.seriesBreakdowns[0].tumRows.length).toBe(2);
    expect(r.apparatusOpBonus).toBe(0);
  });

  it("側転の代わりにつなぎ（ロンダート）なら1つのタンブリングで加点", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "skill", skillId: "a_roundoff" },
        { kind: "skill", skillId: "b_front", hasApparatus: true },
      )],
      "stick",
    );
    expect(r.seriesBreakdowns[0].tumRows.length).toBe(1);
    expect(r.apparatusOpBonus).toBeCloseTo(0.1, 5);
  });

  it("E難度でないタンブリングでの操作2回では加点しない（E難度のタンブリングは操作1回）", () => {
    const r = computeScore(
      [S(
        { kind: "skill", skillId: "e_doublelay", hasApparatus: true },
        { kind: "motion", motionId: "fwd_roll", count: 1 } as Item,
        { kind: "skill", skillId: "b_front", hasApparatus: true },
        { kind: "skill", skillId: "b_sidesalto", hasApparatus: true },
      )],
      "stick",
    );
    expect(r.apparatusOpBonus).toBe(0);
  });
});
