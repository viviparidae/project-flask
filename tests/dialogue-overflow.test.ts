import { describe, expect, it } from 'vitest'
import {
  ep01PostDelivery,
  ep01Revisit,
  ep01Story,
  ep02PostDelivery,
  ep02Story,
  type DialogueNode,
} from '../src/lib/dialogueEngine'

/**
 * 会話テキストのはみ出し回帰テスト（バックログ id 11）
 *
 * CounterScene のテキストウィンドウ寸法（1280×720 論理座標）:
 * - 本文の折り返し幅 msgWidth = width - safeL - safeR - 152。
 *   スマホ実測のセーフエリア左右 ≈26px を使うと 1076px。
 * - 本文の表示可能高さ = ウィンドウ下端 (height - safeB - 14) − 本文上端 (height - safeB - 210)
 *   = 196px。本文 24px + lineSpacing 4 = 1行 28px なので 7行 = 196px で余白ゼロとなり、
 *   実フォントの行高ぶれで下端からはみ出す（実機・探索テストで確認）。
 *   よって収容上限は 6 行とする。
 */

const FONT_SIZE = 24
const WRAP_WIDTH = 1076
const MAX_LINES = 6

const FULL_WIDTH =
  /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u2014\u2026\u3000-\u303F\u3040-\u30FF\u4E00-\u9FFF]/

/** 改行区切りの各セグメントを折り返し幅で割り、表示行数を推定する（全角=フォントサイズ、半角=半分） */
function estimateLines(text: string): number {
  let lines = 0
  for (const seg of text.split('\n')) {
    let w = 0
    for (const ch of seg) w += FULL_WIDTH.test(ch) ? FONT_SIZE : FONT_SIZE / 2
    lines += Math.max(1, Math.ceil(w / WRAP_WIDTH))
  }
  return lines
}

function collectOverflows(label: string, nodes: Record<string, DialogueNode>): string[] {
  const bad: string[] = []
  for (const node of Object.values(nodes)) {
    const lines = estimateLines(node.text)
    if (lines > MAX_LINES) bad.push(`${label}/${node.id}: 推定${lines}行`)
  }
  return bad
}

function stripWs(s: string): string {
  return s.replace(/\s/g, '')
}

describe('会話テキストのはみ出し防止（id 11）', () => {
  it('Ep.1 の全会話ノード（本編・納品後・再訪、全グレード）が 24px でウィンドウに収まる', () => {
    const bad: string[] = []
    bad.push(...collectOverflows('story', ep01Story))
    for (const [grade, nodes] of Object.entries(ep01PostDelivery)) {
      bad.push(...collectOverflows(`post/${grade}`, nodes))
    }
    for (const [grade, nodes] of Object.entries(ep01Revisit)) {
      bad.push(...collectOverflows(`revisit/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it('全ノードの nextNodeId が同じセット内に解決できる', () => {
    const sets: Array<Record<string, DialogueNode>> = [
      ep01Story,
      ...Object.values(ep01PostDelivery),
      ...Object.values(ep01Revisit),
    ]
    for (const nodes of sets) {
      for (const node of Object.values(nodes)) {
        if (node.nextNodeId !== null) {
          expect(nodes[node.nextNodeId], `${node.id} -> ${node.nextNodeId}`).toBeDefined()
        }
      }
    }
  })

  it('分割した s06/s08 は文言を変えずに2ノードへ分かれている', () => {
    expect(ep01Story.s06.nextNodeId).toBe('s06b')
    expect(ep01Story.s06b.nextNodeId).toBe('s07')
    expect(stripWs(ep01Story.s06.text + ep01Story.s06b.text)).toBe(
      stripWs(
        '剣を手に取った。\n\n表面の腐食は二層になっている。\n上層に黒い酸化物——Fe₃O₄、いわゆる黒錆。\n下層には、白灰色の塩化物錆が見える。\n\n……塩分を含んだ環境で長期間さらされた証だ。',
      ),
    )

    expect(ep01Story.s08.nextNodeId).toBe('s08b')
    expect(ep01Story.s08b.nextNodeId).toBe('s09')
    expect(stripWs(ep01Story.s08.text + ep01Story.s08b.text)).toBe(
      stripWs(
        '——港町。海塩にさらされた鉄に特有の腐食だ。\n\nFe₃O₄とFeCl₂の複合構造。\n塩酸を使えば塩化物錆を悪化させる危険がある。\nリン酸なら金属母材を傷めず、両方の錆に対処できる。\n\n……できる。やってみる価値はある。',
      ),
    )
  })

  it('分割した DAMAGED 納品後ノードは文言を変えずに2ノードへ分かれている', () => {
    const dmg = ep01PostDelivery.DAMAGED
    expect(dmg.pd01.nextNodeId).toBe('pd01b')
    expect(dmg.pd01b.nextNodeId).toBe('pd02')
    expect(stripWs(dmg.pd01.text + dmg.pd01b.text)).toBe(
      stripWs(
        '剣を見た瞬間、ガルドの表情が凍りついた。\n\n「……何をしてくれた……！\nこれじゃ、親父の形見が、台無しだ！」\n\n刃の表面は白く荒れ、エッジは丸まっている。\n処理液が腐食だけでなく、金属母材まで攻撃してしまったのだ。',
      ),
    )

    expect(dmg.pd03.nextNodeId).toBe('pd03b')
    expect(dmg.pd03b.nextNodeId).toBeNull()
    expect(stripWs(dmg.pd03.text + dmg.pd03b.text)).toBe(
      stripWs(
        'ガルドは報酬を置かず、剣を乱暴に布で包んで立ち去った。\n\nテントの入り口で、彼は振り向かずに言った。\n\n「……二度と、顔も見せねえ方がいい。」\n\n砂塵の中に消えていく背中が、かつてないほど重く見えた。',
      ),
    )
  })
})

describe('会話テキストのはみ出し防止（Ep.2）', () => {
  it('Ep.2 の全会話ノード（本編・納品後、全グレード）が 24px でウィンドウに収まる', () => {
    const bad: string[] = []
    bad.push(...collectOverflows('ep02/story', ep02Story))
    for (const [grade, nodes] of Object.entries(ep02PostDelivery)) {
      bad.push(...collectOverflows(`ep02/post/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it('Ep.2 の全ノードの nextNodeId が同じセット内に解決できる', () => {
    const sets: Array<Record<string, DialogueNode>> = [
      ep02Story,
      ...Object.values(ep02PostDelivery),
    ]
    for (const nodes of sets) {
      for (const node of Object.values(nodes)) {
        if (node.nextNodeId !== null) {
          expect(nodes[node.nextNodeId], `ep02 ${node.id} -> ${node.nextNodeId}`).toBeDefined()
        }
      }
    }
  })
})
