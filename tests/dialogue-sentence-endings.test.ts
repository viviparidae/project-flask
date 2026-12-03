import { describe, expect, it } from "vitest"
import {
  ep01PostDelivery,
  ep01Revisit,
  ep01Story,
  ep02PostDelivery,
  ep02Story,
  type DialogueNode,
} from "../src/lib/dialogueEngine"

/**
 * 会話テキストの「文末完結」回帰テスト
 *
 * 2026-12-03 の Ep.2 実プレイ検証で「ノードの文が途中で切れている」と
 * 指摘された3件（ep02 s05 / s10 / PERFECT pd03）を受けて追加。
 * データを全数検査した結果、Ep.1・Ep.2 の全ノードは元々文として
 * 完結していた（指摘箇所はタイプライター表示の途中状態を
 * スクリーンショットで読んだものと判断）。将来、本当に文の途中で
 * 切れたノードが混入したらこのテストが落とす。
 *
 * ルール: 末尾の空白を除いた最終文字が文末記号（。！？…）であること。
 * 閉じ括弧・閉じ引用符（」』））で終わる場合は、その内側が文末記号で
 * あること。意図的に文末記号で終えないノードを作る場合は、
 * 下の ALLOWLIST に「セット名/ノードID」と理由を明記して追加する。
 */

// 意図的な例外（現在はなし。追加する場合は理由をコメントで残すこと）
const ALLOWLIST: Record<string, string> = {
  // 例: "ep02/story/s99": "次ノードへ文が続く演出のため意図的に未完結"
}

const SENTENCE_FINAL = new Set(["。", "！", "？", "…"])
const CLOSERS = new Set(["」", "』", "）", "】"])

function endsWithCompleteSentence(text: string): boolean {
  const t = text.replace(/\s+$/, "")
  if (t.length === 0) return false
  let i = t.length - 1
  if (SENTENCE_FINAL.has(t[i])) return true
  // 閉じ括弧・引用符が続く場合は、その内側の文字で判定する
  while (i >= 0 && CLOSERS.has(t[i])) i--
  return i >= 0 && SENTENCE_FINAL.has(t[i])
}

function collectIncomplete(
  label: string,
  nodes: Record<string, DialogueNode>,
): string[] {
  const bad: string[] = []
  for (const node of Object.values(nodes)) {
    const key = `${label}/${node.id}`
    if (key in ALLOWLIST) continue
    if (!endsWithCompleteSentence(node.text)) {
      bad.push(`${key}: ...${node.text.slice(-12)}`)
    }
  }
  return bad
}

describe("会話テキストの文末完結", () => {
  it("Ep.1 の全会話ノード（本編・納品後・再訪、全グレード）が文として完結している", () => {
    const bad: string[] = []
    bad.push(...collectIncomplete("ep01/story", ep01Story))
    for (const [grade, nodes] of Object.entries(ep01PostDelivery)) {
      bad.push(...collectIncomplete(`ep01/post/${grade}`, nodes))
    }
    for (const [grade, nodes] of Object.entries(ep01Revisit)) {
      bad.push(...collectIncomplete(`ep01/revisit/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it("Ep.2 の全会話ノード（本編・納品後、全グレード）が文として完結している", () => {
    const bad: string[] = []
    bad.push(...collectIncomplete("ep02/story", ep02Story))
    for (const [grade, nodes] of Object.entries(ep02PostDelivery)) {
      bad.push(...collectIncomplete(`ep02/post/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it("指摘された3ノードは完全な文で終わっている", () => {
    expect(ep02Story.s05.text).toContain("色素が流出してしまう。")
    expect(ep02Story.s10.text).toContain("彼女にとって、この布は単なる失敗作ではないらしい。")
    expect(ep02Story.s10.text.trimEnd().endsWith("調合を開始する。")).toBe(true)
    expect(ep02PostDelivery.PERFECT.pd03.text.trimEnd().endsWith("彼女の背中は、朝よりずっと軽やかだった。")).toBe(true)
  })
})
