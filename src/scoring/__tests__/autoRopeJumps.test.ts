import { describe, it, expect } from "vitest";
import { autoRopeJumps } from "../autoRopeJumps";
import { generateRoutine } from "../generate";
import { computeScore } from "../score";
import { seededRandom } from "../probe";
import { DIFF_VALUE } from "../constants";

// 生成はロープに決まった跳びシリーズを付ける（オーナー 2026-12-18：3か所に分ける・難度はAかB・様々な跳び加点は狙わない）
describe("自動生成のロープの跳び", () => {
  it("ロープ以外は跳びを付けない", () => {
    expect(autoRopeJumps("stick")).toEqual([]);
    expect(autoRopeJumps("clubs")).toEqual([]);
    expect(autoRopeJumps("ring")).toEqual([]);
  });

  it("3つの跳びシリーズで、跳びの必須要素4つをすべて満たし、難度はAかB、様々な跳び加点は付かない", () => {
    const jumps = autoRopeJumps("rope");
    expect(jumps).toHaveLength(3);
    const r = computeScore([], "rope", { ropeJumps: jumps });
    const ids = ["rope_triple", "rope_moving", "rope_front", "rope_back"];
    ids.forEach((id) => {
      const row = r.apparatusElementChecks.find((x) => x.key === `appEl_${id}`);
      expect(row?.passed, id).toBe(true);
    });
    r.ropeJumpRows.forEach((row) => expect(DIFF_VALUE[row.difficulty]).toBeLessThanOrEqual(DIFF_VALUE.B));
    expect(r.jumpVarietyBonus).toBe(0);
  });

  it("生成結果に跳びが付き、反映後の採点でも必須要素の跳びが満たされる", () => {
    const g = generateRoutine([], { apparatus: "rope", maxScore: 4.5, random: seededRandom(7) });
    expect(g).not.toBeNull();
    expect(g!.ropeJumps).toEqual(autoRopeJumps("rope"));
    const r = computeScore(g!.series, "rope", { ropeJumps: g!.ropeJumps });
    expect(r.apparatusElementChecks.filter((c) => /跳/.test(c.label) && !c.passed)).toEqual([]);
    // 生成時の評価と同じ点（跳び込み）を返している
    expect(r.dScore).toBeCloseTo(g!.dScore, 5);
    expect(r.aScore).toBeCloseTo(g!.aScore, 5);
  });
});
