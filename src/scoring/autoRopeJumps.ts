/**
 * 自動生成のロープの跳び（跳びシリーズ）。
 *
 * 跳びは投げ・タンブリングとは別の入力（`SaveData.ropeJumps`）なので、生成はシリーズとは別に
 * 決まった跳びシリーズを付ける。中身はオーナーの実態（2026-12-18）に合わせる：
 * - 演技の別々の3か所で跳ぶ（移動しながら／その場で前回し／その場で後ろ回し）
 * - 跳びは必須要素（3重跳び・6m以上移動の3回以上連続・その場前回し2回以上連続・
 *   その場後ろ回し2回以上連続）を満たすためのもので、難度は A か B（徒手系難度を取りに行かない）
 * - 様々な跳び加点（§3.5.5.5(4)）はまれなので狙わない（移動の連続は1重跳びにする）
 *
 * 乱数は使わない（生成の乱数の並びを変えると生成の質が揺れるため）。
 */
import type { ApparatusKey, RopeJumpItem } from "./types";

/** ロープの演技に付ける跳びシリーズ（ロープ以外は空） */
export function autoRopeJumps(apparatus: ApparatusKey): RopeJumpItem[][] {
  if (apparatus !== "rope") return [];
  return [
    // 6m以上の移動を伴う3回以上の連続跳び（1重跳び＝A。2重を3回入れると様々な跳び加点①になるので入れない）
    [{ kind: "ropeJump", jumpId: "1f", count: 3, isMoving6m: true }],
    // その場で前回し2回以上の連続＋3重跳び（2重跳び A → 3重跳び B）
    [
      { kind: "ropeJump", jumpId: "2f" },
      { kind: "ropeJump", jumpId: "3f" },
    ],
    // その場で後ろ回し2回以上の連続（2重跳び B を2回）
    [{ kind: "ropeJump", jumpId: "2b", count: 2 }],
  ];
}
