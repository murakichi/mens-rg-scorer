# 作業ログ 2026-12-18: 自動生成でロープの跳びを作る

- 日付: 2026-12-18
- 実施者: 手動（会話）
- 対象issue: #182 自動生成がロープの跳び（跳びシリーズ）を作らない

## 調べたこと

- 跳びは `SaveData.ropeJumps` でシリーズとは別の入力。生成は `series` しか返さず、評価（`computeScore`）にも跳びを渡していなかった。
  そのためロープの生成構成は跳びの必須要素4つがいつも欠け、A が 1.20 低かった（`npm run quality` のロープの A 平均 7.6）。
- オーナー回答（2026-12-18）：跳びは3か所に分ける／難度はAかB（徒手系難度は取りに行かない）／様々な跳び加点はどれもまれ。

## やったこと

- `src/scoring/autoRopeJumps.ts`（新規）：ロープに固定の跳びシリーズ3つ（移動1重×3／前2重→前3重／後ろ2重×2）。乱数は使わない。
- `generateEvaluate.ts`（`evaluate`）・`generateSearch.ts`（`dropDuplicateTechTags`）の `computeScore` に跳びを渡す。
- `GenerateResult.ropeJumps` を追加し、`generate.ts` が返す。`IndividualScorer` の反映で跳びの入力も置き換える。
- `quality.ts` は生成結果の跳び込みで採点する。基準値はロープだけ更新（意図した変更）。
- `autoRopeJumps.test.ts`：必須要素4つを満たす・難度はB以下・様々な跳び加点0・生成結果の点と反映後の点が一致。
- `CLAUDE.md`・`docs/generator-notes.md`・`docs/competition-reality.md` に追記。

## 確認

- `npm run quality -- --apparatus rope`：A平均 7.58→8.76／7.60→8.80、ほかは許容幅の内
- `npm test` / `npm run test:slow` / `npm run build`：下の結果参照（コミット時点で通過）

## 結果

- PR: なし（ブランチに push）
- issue: #182 をクローズ

## 気づき・申し送り

- 跳びの内容は固定なので、ユーザーのテンプレートの跳びは使わない。跳びを入れたテンプレートを生成で使えるようにするなら別の作業。
