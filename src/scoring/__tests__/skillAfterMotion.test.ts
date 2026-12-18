import { describe, expect, it } from "vitest";
import {
  appendMakesSkillAfterMotion,
  canAppendSkill,
  moveMakesSkillAfterMotion,
  skillAfterMotionErrors,
  skillAfterMotionFlags,
} from "../analysis";
import type { Item } from "../types";

// 規則上は1ユニット＝1シリーズ（オーナー 2026-12-18）。徒手のあとにタンブリング技は入力させない。
const skill = (skillId: string): Item => ({ kind: "skill", skillId, hasApparatus: false, isThrow: false });
const motion = (motionId = "chene", count = 1): Item => ({ kind: "motion", motionId, count });
const thr: Item = { kind: "throw", reqTypes: [], throwTypes: [] } as unknown as Item;
const cat: Item = { kind: "catch", catchTypes: [] } as unknown as Item;

describe("徒手のあとにタンブリング技を入力しない", () => {
  it("投げタンの着地の前転（技のあとの徒手）は問題なし", () => {
    const items = [thr, skill("b_front"), motion("fwd_roll"), cat];
    expect(skillAfterMotionFlags(items).some(Boolean)).toBe(false);
    expect(skillAfterMotionErrors({ items } as never)).toEqual([]);
  });

  it("徒手のあとの技は、キャッチを挟んでも投げ上げ中でも警告する", () => {
    expect(skillAfterMotionFlags([skill("b_front"), motion(), skill("b_front")])).toEqual([false, false, true]);
    expect(skillAfterMotionFlags([thr, motion(), skill("b_front"), cat])).toEqual([false, false, true, false]);
    expect(skillAfterMotionFlags([thr, motion(), cat, skill("a_roundoff")])).toEqual([false, false, false, true]);
    expect(skillAfterMotionErrors({ items: [motion(), skill("b_front")] } as never)[0]).toMatch(/^2番目/);
  });

  it("徒手動作があれば末尾にタンブリング技を足せない", () => {
    expect(canAppendSkill([thr, skill("b_front")])).toBe(true);
    expect(canAppendSkill([thr, motion()])).toBe(false);
    expect(appendMakesSkillAfterMotion([thr, motion()], [cat])).toBe(false);
    expect(appendMakesSkillAfterMotion([thr, motion()], [skill("b_front"), cat])).toBe(true);
  });

  it("入れ替えで徒手が技より前に来る向きだけ止める", () => {
    const items = [thr, skill("b_front"), motion(), cat];
    expect(moveMakesSkillAfterMotion(items, 1, 1)).toBe(true); // 技を徒手の後ろへ
    expect(moveMakesSkillAfterMotion(items, 2, -1)).toBe(true); // 徒手を技の前へ
    expect(moveMakesSkillAfterMotion(items, 2, 1)).toBe(false); // 徒手とキャッチ
    // 旧データで既に崩れている並びを直す向きは止めない
    const broken = [motion(), skill("b_front")];
    expect(moveMakesSkillAfterMotion(broken, 0, 1)).toBe(false);
  });
});
