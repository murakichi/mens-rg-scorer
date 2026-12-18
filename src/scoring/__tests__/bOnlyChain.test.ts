import { describe, it, expect } from "vitest";
import { calcTumblingDifficulty } from "../analysis";
import { computeScore } from "../score";
import { autoTumblingSpecs } from "../autoTumblings";
import { skillDifficulty } from "../constants";
import { seededRandom as seeded } from "../probe";
import type { Item, Series } from "../types";

const S = (...items: Item[]): Series => ({ executionDeduction: 0, items });
const sk = (skillId: string, extra: Partial<Item> = {}): Item => ({ kind: "skill", skillId, ...extra }) as Item;

// オーナー 2026-11-23：B難度のみの連続は4回以上繰り返してもD
describe("B難度だけの連続はD止まり", () => {
  it("B×2＝C、B×3＝D、B×4・B×5もD", () => {
    expect(calcTumblingDifficulty(["b_front", "b_front"], false)).toBe("C");
    expect(calcTumblingDifficulty(["b_front", "b_front", "b_front"], false)).toBe("D");
    expect(calcTumblingDifficulty(["b_backsalto", "b_tempo", "b_tempo", "b_backsalto"], false)).toBe("D");
    expect(calcTumblingDifficulty(Array(5).fill("b_tempo"), false)).toBe("D");
  });

  it("つなぎの後ろがBだけの連続ならそこだけD止まり、つなぎで1つ上がる（B A BBB → max(B,D)+1 = E）", () => {
    expect(calcTumblingDifficulty(["b_backsalto", "a_roundoff", "b_backsalto", "b_tempo", "b_backsalto"], false)).toBe("E");
    // つなぎの後ろが B×4 でも D止まりなので同じ E（B×4の4本目は効かない）
    expect(calcTumblingDifficulty(["b_front", "a_roundoff", "b_backsalto", "b_tempo", "b_tempo", "b_backsalto"], false)).toBe("E");
  });

  it("C以上が1つでも入れば従来どおり加算する", () => {
    expect(calcTumblingDifficulty(["c_back15", "b_tempo", "b_tempo", "b_backsalto"], false)).toBe("E");
    expect(calcTumblingDifficulty(["b_tempo", "b_tempo", "b_tempo", "c_back15"], false)).toBe("E");
  });

  it("投げの+1は頭打ちのあとに足す（B×4の投げタンはE、B×3の投げタンもE）", () => {
    expect(calcTumblingDifficulty(Array(4).fill("b_tempo"), true)).toBe("E");
    expect(calcTumblingDifficulty(Array(2).fill("b_tempo"), true)).toBe("D");
  });
});

describe("全く同じ形の投げタンは難度に1回だけ（§3.4.4）", () => {
  it("同じ技の並びの投げタンを2本入れると、2本目は難度に採用しない", () => {
    const tt = () => S({ kind: "throw" }, sk("a_roundoff"), sk("b_backsalto"), sk("b_tempo"), { kind: "catch" });
    const one = computeScore([tt()], "stick");
    // シリーズごと同じなら重複シリーズ（難度に何も足さない）
    expect(computeScore([tt(), tt()], "stick").tumblingScore).toBeCloseTo(one.tumblingScore, 5);
    // シリーズの他の部分が違っても、同じ形の投げタンは2本目を採用しない
    const other = S({ kind: "motion", motionId: "chene", count: 1 }, ...tt().items);
    const two = computeScore([tt(), other], "stick");
    expect(two.tumblingScore).toBeCloseTo(one.tumblingScore, 5);
    expect(two.unitAdopted[1].some((a) => a === false)).toBe(true);
    // 「重複ではない」と宣言したシリーズは別の実施として数える（入力で表せない違いがあるとき）
    expect(computeScore([tt(), { ...other, notDuplicate: true }], "stick").tumblingScore).toBeGreaterThan(one.tumblingScore);
  });

  it("投げ方・受け方だけが違っても同じ形とみなす（投げタンの署名は技の並び）", () => {
    const a = S({ kind: "throw" }, sk("b_front"), sk("b_front"), { kind: "catch" });
    const b = S({ kind: "throw", throwTypes: ["noview"] }, sk("b_front"), sk("b_front"), { kind: "catch", catchTypes: ["noview"] });
    const r = computeScore([a, b], "clubs");
    expect(computeScore([a], "clubs").tumblingScore).toBeCloseTo(r.tumblingScore, 5);
  });
});

describe("生成：B難度だけの4連続以上は作らない（C難度を混ぜる）", () => {
  it("自動のタンブリング候補（投げなし）で、使う宙返りがBだけで4本以上の連続は無い", () => {
    let fourPlus = 0;
    let bOnlyFour = 0;
    for (let seed = 1; seed <= 40; seed++) {
      (["stick", "clubs", "ring", "rope"] as const).forEach((apparatus) => {
        autoTumblingSpecs({ apparatus, targetScore: 6, random: seeded(seed * 31 + 7) }).forEach((spec) => {
          // 投げタンは D＋投げの+1 で E になるので対象外（ダイビング前宙(投げ)→側宙 など）
          if (spec.pattern.throwCatch) return;
          const used = spec.saltoIds.slice(0, spec.saltoCount);
          if (used.length < 4) return;
          fourPlus += 1;
          if (used.every((id) => skillDifficulty(id) === "B")) bOnlyFour += 1;
        });
      });
    }
    expect(fourPlus).toBeGreaterThan(0);
    expect(bOnlyFour).toBe(0);
  });
});

// オーナー 2026-11-23：つなぎは「前後の連続の高いほうの1つ上」。連続を先に判定し、つなぎが複数なら前から結合する
describe("つなぎ（A難度を挟む）の難度", () => {
  const D = (...ids: string[]) => calcTumblingDifficulty(ids, false);
  it("BAB→C、BABB→BAC→D、CABB→CAC→D、DAB→E", () => {
    expect(D("b_front", "a_roundoff", "b_backsalto")).toBe("C");
    expect(D("b_front", "a_roundoff", "b_backlayout", "b_tempo")).toBe("D");
    expect(D("c_back15", "a_roundoff", "b_backlayout", "b_tempo")).toBe("D");
    expect(D("d_back2twist", "a_roundoff", "b_backsalto")).toBe("E");
  });
  it("つなぎ2回は前から結合（CABAB→DAB→E）", () => {
    expect(D("c_back15", "a_roundoff", "b_backsalto", "a_roundoff", "b_backlayout")).toBe("E");
    // BABAB → CAB → D
    expect(D("b_front", "a_roundoff", "b_backsalto", "a_roundoff", "b_backlayout")).toBe("D");
  });
  it("同じ技でも並べる順で結果が変わる（CABAB→E、BABAC→D。オーナー確認 2026-12-14：仕様どおり）", () => {
    expect(D("c_back15", "a_roundoff", "b_backsalto", "a_roundoff", "b_backlayout")).toBe("E");
    // BABAC → CAC → D
    expect(D("b_front", "a_roundoff", "b_backsalto", "a_roundoff", "c_back15")).toBe("D");
  });
  it("連続を先に判定する（CACABB→CACAC→DAC→E）", () => {
    expect(D("c_back15", "a_roundoff", "c_back1full", "a_roundoff", "b_backlayout", "b_tempo")).toBe("E");
  });
  it("A難度が続いてもつなぎは1回（オーナー 2026-11-23）", () => {
    // B → ロンダート → バク転 → B ＝ BAB と同じ C（A難度の数だけ +1 にはしない）
    expect(D("b_front", "a_roundoff", "a_flicflac", "b_backsalto")).toBe("C");
    // C → ロンダート → バク転 → BB ＝ CAC → D
    expect(D("c_back15", "a_roundoff", "a_flicflac", "b_backlayout", "b_tempo")).toBe("D");
  });
  it("入りのロンダート（先頭のA難度）は区切りにならない", () => {
    expect(D("a_roundoff", "c_back15", "b_front")).toBe("D");
    expect(D("a_roundoff", "b_backsalto")).toBe("B");
  });
  it("投げの+1はつなぎの結合のあと", () => {
    expect(calcTumblingDifficulty(["b_front", "a_roundoff", "b_backsalto"], true)).toBe("D");
  });
});
