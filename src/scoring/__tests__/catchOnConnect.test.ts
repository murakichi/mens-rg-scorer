import { describe, it, expect } from "vitest";
import { autoTumblingTemplates, withSaltoCount } from "../autoTumblings";
import { analyzeSeries } from "../analysis";
import { computeScore } from "../score";
import { seededRandom } from "../probe";
import { skillDef, CATEGORY } from "../constants";
import type { ApparatusKey, Item, Series } from "../types";

// 投げ→前方系の宙返り→ロンダート（ここで受け）→後方系…（オーナー 2026-12-07）
const APPS: ApparatusKey[] = ["stick", "clubs", "ring", "rope"];
const found = (targetScore: number) => {
  const out: { app: ApparatusKey; series: Series; t: ReturnType<typeof autoTumblingTemplates>[number] }[] = [];
  for (let seed = 1; seed <= 150; seed++)
    APPS.forEach((app) =>
      autoTumblingTemplates(app, { targetScore, random: seededRandom(seed) }).forEach((t) => {
        if (t.spec?.pattern.id.endsWith("CatchOnConnect")) out.push({ app, series: t.series, t });
      }),
    );
  return out;
};
type Sk = Extract<Item, { kind: "skill" }>;
const skillsOf = (s: Series) => s.items.filter((i): i is Sk => i.kind === "skill");

describe("投げ→前方系の宙返り→ロンダート（受け）→後方系", () => {
  const list = found(5);

  it("上級者の候補にクラブ・リングだけで出る", () => {
    expect(list.length).toBeGreaterThan(0);
    const apps = new Set(list.map((x) => x.app));
    expect(apps.has("clubs")).toBe(true);
    expect(apps.has("ring")).toBe(true);
    expect(apps.has("stick")).toBe(false);
    expect(apps.has("rope")).toBe(false);
  });

  it("並び：投げ→前方系の宙返り→ロンダート（受け）→後方系、キャッチアイテムは無い", () => {
    list.forEach(({ series }) => {
      expect(series.items[0].kind).toBe("throw");
      const [s0, s1, s2, ...rest] = skillsOf(series);
      expect(skillDef(s0.skillId)?.category).toBe(CATEGORY.FORWARD);
      expect(skillDef(s0.skillId)?.isSalto).toBe(true);
      expect(s0.isCatch).toBeFalsy();
      // 手具が空中にある前宙では手具操作をしない
      expect(s0.hasApparatus).toBeFalsy();
      expect(s1.skillId).toBe("a_roundoff");
      expect(s1.isCatch).toBe(true);
      expect(skillDef(s2.skillId)?.category).toBe(CATEGORY.BACKWARD);
      expect(rest.every((s) => !s.isCatch)).toBe(true);
      expect(series.items.some((i) => i.kind === "catch")).toBe(false);
    });
  });

  it("受け方：リングは横投げ→手具を使ったキャッチか通常→通常、クラブは通常→通常だけ", () => {
    const kinds = new Set<string>();
    list.forEach(({ app, series }) => {
      const thr = series.items[0];
      const types = thr.kind === "throw" ? thr.throwTypes ?? [] : [];
      const c = skillsOf(series)[1].catchTypes ?? [];
      if (c.length === 0) {
        expect(types).toEqual([]);
        kinds.add(`${app}:plain`);
      } else {
        expect(app).toBe("ring");
        expect(c).toEqual(["useapp"]);
        expect(types).toEqual(["side"]);
        kinds.add(`${app}:press`);
      }
    });
    expect(kinds.has("clubs:press")).toBe(false);
    expect(kinds.has("ring:press")).toBe(true);
    expect(kinds.has("ring:plain")).toBe(true);
  });

  it("宙返りの本数を減らしてもロンダートのあとの後方系は残る", () => {
    list.forEach(({ t }) => {
      for (let n = 1; n < t.spec.saltoCount; n++) {
        const v = withSaltoCount(t, n);
        if (!v) continue;
        const sk = skillsOf(v.series);
        const i = sk.findIndex((s) => s.isCatch);
        expect(skillDef(sk[i + 1]?.skillId ?? "")?.category).toBe(CATEGORY.BACKWARD);
      }
    });
  });

  it("D要求が4.0未満では出さない（技の最中に受ける形は上級者だけ）", () => {
    expect(found(3)).toHaveLength(0);
  });

  it("採点：受けたあとに後方系が続くので、前宙〜最後の技までが1本の投げタン", () => {
    list.slice(0, 5).forEach(({ app, series }) => {
      const a = analyzeSeries(series);
      expect(a.units.filter((u) => u.type === "throw" && u.isThrowTumbling)).toHaveLength(1);
      const r = computeScore([series], app);
      expect(r.required.find((c) => c.key === "throwTum")?.passed).toBe(true);
    });
  });
});

describe("投げ→前方系→ロンダート（受け）の頻度（オーナー 2026-12-07）", () => {
  it("1本目は前宙がいちばん多く、1回ひねり以上は難度が上がるほど少ない", () => {
    const byDiff: Record<string, number> = {};
    found(5).forEach(({ series }) => {
      const s0 = skillsOf(series)[0];
      const key = (skillDef(s0.skillId)?.twist?.twist ?? 0) >= 1 ? skillDef(s0.skillId)!.difficulty : "plain";
      byDiff[key] = (byDiff[key] ?? 0) + 1;
    });
    const c = byDiff.C ?? 0;
    const higher = (byDiff.D ?? 0) + (byDiff.E ?? 0);
    expect(byDiff.plain ?? 0).toBeGreaterThan(c);
    expect(c).toBeGreaterThan(higher);
  });

  // 150種で：前方系に限った派生元を足す前はリング・クラブとも5本前後、足したあとは25本前後
  it("前方系に限った派生元を別に作るので、つなぎの形の候補が十分にある（クラブ・リングとも）", () => {
    const list = found(5);
    expect(list.filter((x) => x.app === "ring").length).toBeGreaterThan(15);
    expect(list.filter((x) => x.app === "clubs").length).toBeGreaterThan(15);
  });
});
