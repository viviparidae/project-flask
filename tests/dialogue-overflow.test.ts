import { describe, expect, it } from 'vitest'
import {
  ep01PostDelivery,
  ep01Story,
  ep02PostDelivery,
  ep02Story,
  ep03PostDelivery,
  ep03Story,
  type DialogueNode,
} from '../src/lib/dialogueEngine'

/**
 * 会話テキストのはみ出し回帰テスト（バックログ id 11 ＋ Ep.3 実プレイ検証 2026-12-17）
 *
 * CounterScene のテキストウィンドウ寸法（1280×720 論理座標）:
 * - 本文の折り返し幅 msgWidth = width - safeL - safeR - 152。
 *   スマホ実測のセーフエリア左右 ≈26px を使うと 1076px（デスクトップは 1128px）。
 * - 本文の表示可能高さ: fitMessageFont の上限は
 *   (height - safeB - 14 - 8) - (height - safeB - 210) = 188px。
 *   Phaser の Text 高さ = 行数×フォントサイズ + lineSpacing(4)×(行数−1)。
 * - フォントは 24→22→20→18px の順に、収まるまで一段ずつ下げる（fitMessageFont）。
 *
 * 折り返しモデルは Phaser 4.2.1 の advancedWordWrap を再現する
 * （CounterScene の本文 Text は wordWrap.useAdvancedWrap: true）:
 * - 空白で単語に分け、単語（+末尾空白）を貪欲に配置する。
 * - 行頭の単語が行幅を超える場合は、収まる最長接頭辞まで文字単位に割り、
 *   残りは次の行へ送る。日本語の長い文はこれで折り返る。
 * - basicWordWrap は空白なしの長い単語をそのまま出すため、日本語が右端から
 *   はみ出す（2026-12-17 実プレイで pd03 が切れた原因）。使わない。
 */

const WRAP_WIDTH = 1076
const LINE_SPACING = 4
const MAX_TEXT_HEIGHT = 188
const FONT_SIZES = [24, 22, 20, 18]

const FULL_WIDTH =
  /[ᄀ-ᅟ⺀-꓏가-퟿豈-﫿︰-﹏＀-｠￠-￦—…　-〿぀-ヿ一-鿿]/

/** 文字幅モデル: 全角=フォントサイズ、半角=0.55em（実測より少し大きめの安全側） */
function charWidth(ch: string, size: number): number {
  return FULL_WIDTH.test(ch) ? size : size * 0.55
}

function measure(text: string, size: number): number {
  let w = 0
  for (const ch of text) w += charWidth(ch, size)
  return w
}

/**
 * Phaser advancedWordWrap の再現。戻り値は折り返し後の行数。
 * どの行も WRAP_WIDTH を超えないことを内部で検証する。
 */
function advancedWrapLines(text: string, size: number): number {
  const queue = text.replace(/ +/g, ' ').split('\n')
  let emitted = 0
  for (let i = 0; i < queue.length; i++) {
    const line = queue[i].replace(/^ *|\s*$/g, '')
    if (measure(line, size) < WRAP_WIDTH) {
      emitted++
      continue
    }
    const words = line.split(' ')
    let remaining = WRAP_WIDTH
    let outWidth = 0
    for (let j = 0; j < words.length; j++) {
      const word = words[j]
      const wordWidth = measure(word + ' ', size)
      if (wordWidth > remaining) {
        if (j === 0) {
          // 行頭: 収まる最長接頭辞まで文字単位に割る（末尾空白は先に削れる）
          let cut = 0
          let w = 0
          for (const ch of word) {
            const cw = charWidth(ch, size)
            if (w + cw > remaining) break
            w += cw
            cut++
          }
          expect(cut, `1文字も入らない: ${word}`).toBeGreaterThan(0)
          outWidth += w
          words[j] = word.slice(cut)
        }
        const offset = words[j].length ? j : j + 1
        const remainder = words.slice(offset).join(' ').replace(/[ \n]*$/g, '')
        if (remainder !== '') queue.splice(i + 1, 0, remainder)
        break
      }
      outWidth += wordWidth
      remaining -= wordWidth
    }
    expect(outWidth, `行幅超過: ${line}`).toBeLessThanOrEqual(WRAP_WIDTH)
    emitted++
  }
  return emitted
}

function textHeight(lines: number, size: number): number {
  return lines * size + LINE_SPACING * (lines - 1)
}

/** fitMessageFont と同じ梯子で、収まる最初のサイズを返す（収まらなければ null） */
function fitSize(text: string): number | null {
  for (const size of FONT_SIZES) {
    if (textHeight(advancedWrapLines(text, size), size) <= MAX_TEXT_HEIGHT) return size
  }
  return null
}

function collectOverflows(label: string, nodes: Record<string, DialogueNode>): string[] {
  const bad: string[] = []
  for (const node of Object.values(nodes)) {
    if (fitSize(node.text) === null) {
      const lines18 = advancedWrapLines(node.text, 18)
      bad.push(
        `${label}/${node.id}: 18pxでも${lines18}行 (高さ${textHeight(lines18, 18)}px > ${MAX_TEXT_HEIGHT}px)`,
      )
    }
  }
  return bad
}

function collectUnresolved(label: string, sets: Array<Record<string, DialogueNode>>): string[] {
  const bad: string[] = []
  for (const nodes of sets) {
    for (const node of Object.values(nodes)) {
      if (node.nextNodeId !== null && !nodes[node.nextNodeId]) {
        bad.push(`${label} ${node.id} -> ${node.nextNodeId}`)
      }
    }
  }
  return bad
}

function stripWs(s: string): string {
  return s.replace(/\s/g, '')
}

describe('折り返しモデル（Phaser advancedWordWrap 再現）', () => {
  it('空白のない長い日本語文は文字単位に折り返る（pd03 の再発防止）', () => {
    const pd03 =
      '「鉄なら、潰れるか伸びるかだ。こんな砕け方はしねえ。……石炭か。炭屋の野郎、仕入れ先を変えやがったのか。その中に硫黄が……」'
    expect(advancedWrapLines(pd03, 24)).toBe(2)
    expect(fitSize(pd03)).toBe(24)
  })

  it('行幅ぴったりの文は1行、1文字超えると2行になる', () => {
    // 1076px / 24px = 44.83 → 全角44文字=1056px は1行、45文字=1080px は2行
    expect(advancedWrapLines('あ'.repeat(44), 24)).toBe(1)
    expect(advancedWrapLines('あ'.repeat(45), 24)).toBe(2)
  })

  it('フォントを下げると同じ文の行数が減る（自動縮小の前提）', () => {
    const long = 'あ'.repeat(90)
    expect(advancedWrapLines(long, 24)).toBe(3)
    expect(advancedWrapLines(long, 18)).toBe(2)
  })
})

describe('会話テキストのはみ出し防止（id 11）', () => {
  it('Ep.1 の全会話ノード（本編・納品後、全グレード）が自動縮小の範囲で収まる', () => {
    const bad: string[] = []
    bad.push(...collectOverflows('story', ep01Story))
    for (const [grade, nodes] of Object.entries(ep01PostDelivery)) {
      bad.push(...collectOverflows(`post/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it('全ノードの nextNodeId が同じセット内に解決できる', () => {
    const sets: Array<Record<string, DialogueNode>> = [
      ep01Story,
      ...Object.values(ep01PostDelivery),
    ]
    expect(collectUnresolved('ep01', sets)).toEqual([])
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
  it('Ep.2 の全会話ノード（本編・納品後、全グレード）が自動縮小の範囲で収まる', () => {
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
    expect(collectUnresolved('ep02', sets)).toEqual([])
  })
})

describe('会話テキストのはみ出し防止（Ep.3）', () => {
  it('Ep.3 の全会話ノード（本編・納品後、全グレード）が自動縮小の範囲で収まる', () => {
    const bad: string[] = []
    bad.push(...collectOverflows('ep03/story', ep03Story))
    for (const [grade, nodes] of Object.entries(ep03PostDelivery)) {
      bad.push(...collectOverflows(`ep03/post/${grade}`, nodes))
    }
    expect(bad).toEqual([])
  })

  it('Ep.3 の全ノードの nextNodeId が同じセット内に解決できる', () => {
    const sets: Array<Record<string, DialogueNode>> = [
      ep03Story,
      ...Object.values(ep03PostDelivery),
    ]
    expect(collectUnresolved('ep03', sets)).toEqual([])
  })
})
