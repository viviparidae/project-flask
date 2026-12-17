import { describe, expect, it } from 'vitest'
import {
  MATERIAL_OPTIONS_EP03,
  buildStepPlayerParams,
  classifyStepChoice,
  type MaterialId,
  type OperationId,
} from '../src/lib/counterAlchemy'
import { RECIPE_EP03, createEmptyAttempt, evaluateRecipe, executeStep } from '../src/lib/recipeEngine'
import { executeTreatment } from '../src/lib/treatmentEngine'
import { ep03Story, getPostDeliveryNodes, type DialogueNode } from '../src/lib/dialogueEngine'
import { EPISODES, getEpisode, portraitTextureForNode } from '../src/lib/episodes'

/**
 * [EP03 化合検証] テーマは「化合」――鉄粉＋硫黄を加熱すると、性質の違う
 * 硫化鉄になる。決め手は金槌テスト（鉄なら潰れる・伸びる／硫化鉄は粉々に砕ける）。
 * Ep.3 では手順4の「高温」こそが正解条件であり、一律に高温=critical と
 * 扱う旧来の重大度分類では成立しないことも併せて固定する。
 *
 * 正解の選択は RECIPE_EP03 の correctParams から導く:
 *  1. 鉄粉を 入れる（標準）
 *  2. 硫黄を 入れる（標準）
 *  3. 追加しない + 浸透させる（標準時間）
 *  4. 追加しない + 加熱する（高温）← 点火
 *  5. 追加しない + 浸透させる（標準時間）
 */

function runSteps(choices: Array<[MaterialId, OperationId]>) {
  let attempt = createEmptyAttempt()
  choices.forEach(([mat, op], idx) => {
    const step = RECIPE_EP03.steps[idx]
    const params = buildStepPlayerParams(step, mat, op)
    attempt = executeStep(RECIPE_EP03, attempt, params, classifyStepChoice(step, mat, op))
  })
  return attempt
}

function scoreOf(choices: Array<[MaterialId, OperationId]>) {
  return evaluateRecipe(RECIPE_EP03, runSteps(choices)).restorationScore
}

function gradeOf(choices: Array<[MaterialId, OperationId]>) {
  return executeTreatment(runSteps(choices), RECIPE_EP03).fate.grade
}

const PERFECT_CHOICES: Array<[MaterialId, OperationId]> = [
  ['iron_powder', 'add_standard'],
  ['sulfur', 'add_standard'],
  ['none', 'soak_standard'],
  ['none', 'heat_hot'],
  ['none', 'soak_standard'],
]

function withMistakes(mistakes: Partial<Record<number, [MaterialId, OperationId]>>) {
  return PERFECT_CHOICES.map(
    (choice, idx) => mistakes[idx] ?? choice,
  ) as Array<[MaterialId, OperationId]>
}

describe('EP03 材料選択肢', () => {
  it('レシピ内2種（鉄粉・硫黄）とレシピ外4種（塩酸・重曹・クエン酸・蒸留水）で構成される', () => {
    expect(MATERIAL_OPTIONS_EP03.filter((m) => m.inRecipe).map((m) => m.id)).toEqual([
      'iron_powder',
      'sulfur',
    ])
    expect(MATERIAL_OPTIONS_EP03.filter((m) => !m.inRecipe).map((m) => m.id)).toEqual([
      'HCl',
      'baking_soda',
      'Citric',
      'water',
    ])
    expect(MATERIAL_OPTIONS_EP03).toHaveLength(6)
  })
})

describe('EP03 パラメータマッピング', () => {
  it('手順4の「高温」は点火として正解パラメータになる', () => {
    expect(buildStepPlayerParams(RECIPE_EP03.steps[3], 'none', 'heat_hot')).toEqual({
      temperature: 'hot',
    })
    expect(classifyStepChoice(RECIPE_EP03.steps[3], 'none', 'heat_hot')).toBe('correct')
  })

  it('手順3・5の「標準時間の浸透」は duration=standard になる', () => {
    expect(buildStepPlayerParams(RECIPE_EP03.steps[2], 'none', 'soak_standard')).toEqual({
      duration: 'standard',
    })
    expect(buildStepPlayerParams(RECIPE_EP03.steps[4], 'none', 'soak_standard')).toEqual({
      duration: 'standard',
    })
  })
})

describe('EP03 グレード判定', () => {
  it('全手順正解で PERFECT になり、納品後は金槌で粉々に砕ける', () => {
    const attempt = runSteps(PERFECT_CHOICES)
    expect(attempt.mistakeCount).toBe(0)
    expect(scoreOf(PERFECT_CHOICES)).toBe(100)
    expect(gradeOf(PERFECT_CHOICES)).toBe('PERFECT')

    const nodes = getPostDeliveryNodes('PERFECT', 'ep03')
    expect(nodes.pd01.text).toContain('粉々に砕けた')
    expect(nodes.pd03.text).toContain('こんな砕け方はしねえ')
    expect(nodes.pd02.text).toContain('鉄が脆くなっただけじゃねえか')
  })

  it('手順4を中温にすると major（不完全反応）で GOOD', () => {
    const choices = withMistakes({ 3: ['none', 'heat_warm'] })
    expect(classifyStepChoice(RECIPE_EP03.steps[3], 'none', 'heat_warm')).toBe('major')
    expect(scoreOf(choices)).toBe(65)
    expect(gradeOf(choices)).toBe('GOOD')

    const nodes = getPostDeliveryNodes('GOOD', 'ep03')
    expect(nodes.pd01.text).toContain('芯は潰れて伸びた')
  })

  it('手順3を高温にすると、正解条件でない高温なので critical のまま', () => {
    expect(classifyStepChoice(RECIPE_EP03.steps[2], 'none', 'heat_hot')).toBe('critical')
  })

  it('塩酸1回は critical（悪臭事故の布石）で GOOD、2回で DAMAGED', () => {
    const once = withMistakes({ 0: ['HCl', 'add_standard'] })
    expect(classifyStepChoice(RECIPE_EP03.steps[0], 'HCl', 'add_standard')).toBe('critical')
    expect(scoreOf(once)).toBe(55)
    expect(gradeOf(once)).toBe('GOOD')

    const twice = withMistakes({ 0: ['HCl', 'add_standard'], 1: ['HCl', 'add_standard'] })
    expect(scoreOf(twice)).toBe(10)
    expect(gradeOf(twice)).toBe('DAMAGED')

    const nodes = getPostDeliveryNodes('DAMAGED', 'ep03')
    expect(nodes.pd01.text).toContain('悪臭')
    expect(nodes.pd01.text).toContain('腐った卵')
  })

  it('正しい材料を濃いめで入れるのは minor', () => {
    expect(classifyStepChoice(RECIPE_EP03.steps[0], 'iron_powder', 'add_strong')).toBe('minor')
    expect(classifyStepChoice(RECIPE_EP03.steps[1], 'sulfur', 'add_light')).toBe('minor')
    const choices = withMistakes({ 0: ['iron_powder', 'add_strong'] })
    expect(scoreOf(choices)).toBe(85)
    expect(gradeOf(choices)).toBe('PERFECT')
  })

  it('無害な誤材料（蒸留水）は major、浸透の短時間も major', () => {
    expect(classifyStepChoice(RECIPE_EP03.steps[0], 'water', 'add_standard')).toBe('major')
    expect(classifyStepChoice(RECIPE_EP03.steps[2], 'none', 'soak_quick')).toBe('major')
    const nodes = getPostDeliveryNodes('PARTIAL', 'ep03')
    expect(nodes.pd01.text).toContain('ほとんど鉄のままだ')
  })
})

describe('EP03 レシピの来歴', () => {
  it('origin が新人研修の実験（粉が別の物質になる瞬間）になっている', () => {
    expect(RECIPE_EP03.origin).toBeDefined()
    expect(RECIPE_EP03.origin).toContain('来歴')
    expect(RECIPE_EP03.origin).toContain('新人研修')
    expect(RECIPE_EP03.origin).toContain('別の物質')
  })
})

describe('EP03 本編会話の構成', () => {
  it('13ノードで、s01 から全ノードに到達して末尾で終了する', () => {
    expect(Object.keys(ep03Story)).toHaveLength(13)
    const visited: DialogueNode[] = []
    let current: DialogueNode | undefined = ep03Story.s01
    while (current) {
      visited.push(current)
      current = current.nextNodeId ? ep03Story[current.nextNodeId] : undefined
    }
    expect(visited).toHaveLength(13)
    expect(visited[visited.length - 1].id).toBe('s11')
    expect(visited[visited.length - 1].nextNodeId).toBeNull()
  })

  it('立ち絵指定: s01・s03 はハンス、レオの名が出た s02b でレオの顔見せ、実演の宣言はハンス', () => {
    expect(ep03Story.s01.char).toBe('hans')
    expect(ep03Story.s02b.char).toBe('leo')
    expect(ep03Story.s03.char).toBe('hans')
    expect(ep03Story.s10.char).toBe('hans')
    expect(ep03Story.s10b.char).toBe('hans')
    expect(ep03Story.s11.char).toBe('hans')
  })

  it('全グレードの納品後会話が pd01 から到達可能で末尾で終了する', () => {
    for (const grade of ['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED']) {
      const nodes = getPostDeliveryNodes(grade, 'ep03')
      const visited: DialogueNode[] = []
      let current: DialogueNode | undefined = nodes.pd01
      while (current) {
        visited.push(current)
        current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
      }
      expect(visited.length).toBeGreaterThan(0)
      expect(visited[visited.length - 1].nextNodeId).toBeNull()
    }
  })

  it('会話テキストが途中で切れていない（主要ノードの文末を固定）', () => {
    expect(ep03Story.s10b.text.trimEnd().endsWith('どちらも、さらさらした粉だ。')).toBe(true)
    expect(ep03Story.s05.text).toContain('硫化鉄、FeS')
    const perfect = getPostDeliveryNodes('PERFECT', 'ep03')
    expect(perfect.pd11.text).toContain('知りたければ、ここで見ていけ')
    // 全ノード: 空でなく、読点・中黒など「文の途中」で終わっていないこと
    // （錬金術師の対人セリフは「〜だ」「〜いけ」の言い切りで終わるのが正）
    const all: Array<Record<string, DialogueNode>> = [
      ep03Story,
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].map((g) => getPostDeliveryNodes(g, 'ep03')),
    ]
    for (const set of all) {
      for (const node of Object.values(set)) {
        const t = node.text.trimEnd()
        expect(t.length, `${node.id} が空`).toBeGreaterThan(0)
        expect(/[、・]$/.test(t), `${node.id} の文末`).toBe(false)
      }
    }
  })
})

describe('EP03 立ち絵の解決', () => {
  it('char 指定が最優先される', () => {
    expect(portraitTextureForNode(ep03Story.s01, 'char-leo')).toBe('char-hans')
    expect(portraitTextureForNode(ep03Story.s02b, 'char-hans')).toBe('char-leo')
    expect(portraitTextureForNode(ep03Story.s03, 'char-leo')).toBe('char-hans')
  })

  it('ハンス／レオの発話では話者の立ち絵になり、地の文では維持される', () => {
    expect(portraitTextureForNode(ep03Story.s02, 'char-hans')).toBe('char-hans')
    expect(portraitTextureForNode(ep03Story.s09, 'char-hans')).toBe('char-leo')
    expect(portraitTextureForNode(ep03Story.s05, 'char-leo')).toBe('char-leo')
    expect(portraitTextureForNode(ep03Story.s06, 'char-hans')).toBe('char-hans')
  })
})

describe('エピソードレジストリ (Ep.3)', () => {
  it('Ep.3 はハンスの立ち絵・Ep.3 レシピと会話を指す', () => {
    const ep03 = getEpisode('ep03')
    expect(ep03.recipe).toBe(RECIPE_EP03)
    expect(ep03.story).toBe(ep03Story)
    expect(ep03.materials).toBe(MATERIAL_OPTIONS_EP03)
    expect(ep03.characterTexture).toBe('char-hans')
    expect(ep03.clientName).toBe('ハンス')
    expect(EPISODES.ep03).toBe(ep03)
  })
})

describe('台詞の整合性（根拠のない言及をしない）', () => {
  it('名前の根拠: s02 でハンスが名乗り、レオの名も s02 でハンスが口にする', () => {
    expect(ep03Story.s02.text).toContain('俺は鍛冶職人のハンス')
    expect(ep03Story.s02.text).toContain('レオ')
    expect(ep03Story.s01.text).not.toContain('レオ')
    expect(ep03Story.s03.text).not.toContain('おれはレオ')
  })

  it('レオの連行前提: クビ前で、ハンスが確かめるために無理に連れてきたことが示される', () => {
    expect(ep03Story.s01.text).toContain('連れて')
    expect(ep03Story.s02.text).toContain('炭運びをしてるレオ')
    expect(ep03Story.s03.speaker).toBe('hans')
    expect(ep03Story.s03.text).toContain('クビにする前に')
    expect(ep03Story.s03.text).toContain('無理に連れてきた')
    // ハンスは炭を疑わない。変化として見えているのはレオの来訪だけ
    expect(ep03Story.s02.text).toContain('鉄も、火も、俺の腕も変わっちゃいない')
    expect(ep03Story.s02.text).not.toContain('石炭なんだが')
    expect(ep03Story.s03.text).toContain('こいつが来てからだ')
    expect(ep03Story.s03.text).not.toContain('すり替え')
    expect(ep03Story.s04.text).toContain('俺にも分からねえ')
    expect(ep03Story.s02.text).not.toContain('クビにした')
  })

  it('s09 のレオは学院落ちのプライドで化学を嘲る（弧の起点）', () => {
    expect(ep03Story.s09.text).toContain('魔術の真似事')
    expect(ep03Story.s09.text).not.toContain('証明になるのか')
    expect(ep03Story.s09.text).toContain('混ぜて熱すると石になる')
    expect(ep03Story.s09.mood).toBe('angry')
    // 「学院」の初出は s04（ハンスの噂話）で、s09 の「学院じゃ」より前
    expect(ep03Story.s04.speaker).toBe('hans')
    expect(ep03Story.s04.text).toContain('学院落ち')
    const order = ['s01', 's02', 's02b', 's03', 's04', 's05', 's06', 's07', 's08', 's09']
    const firstGakuin = order.find((id) => ep03Story[id].text.includes('学院'))
    expect(firstGakuin).toBe('s04')
    // レオの名が出た s02b で顔見せ（「……」）し、言葉のある初台詞は s09
    expect(ep03Story.s02.nextNodeId).toBe('s02b')
    expect(ep03Story.s02b.nextNodeId).toBe('s03')
    expect(ep03Story.s02b.speaker).toBe('leo')
    expect(ep03Story.s02b.text).toBe('「……」')
    expect(ep03Story.s02b.char).toBe('leo')
    const firstLeoWords = order.find(
      (id) => ep03Story[id].speaker === 'leo' && /[ぁ-んァ-ヶ一-龠]/.test(ep03Story[id].text),
    )
    expect(firstLeoWords).toBe('s09')
  })

  it('「くっつく」「一つになる」は使わない（化合=混ぜて熱すると別のものになる／判定=金槌で叩く）', () => {
    expect(ep03Story.s08.text).not.toContain('すり替え')
    expect(ep03Story.s08.text).toContain('その炭屋、仕入れ先を変えたんだろう')
    expect(ep03Story.s08.text).toContain('いまの炭は硫黄を多く含んでる')
    expect(ep03Story.s08.text).toContain('鉄と硫黄はな、混ぜて熱すると、脆い黒石に変わる')
    expect(ep03Story.s08.text).toContain('あんたの刃の中で起きているのは、それだ')
    expect(ep03Story.s10b.text).toContain('二つの粉を並べた')
    expect(ep03Story.s11.text).toContain('本当に別のものになれば、粉のままではいないはずだ')
    const allTexts = [
      ...Object.values(ep03Story),
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].flatMap((g) =>
        Object.values(getPostDeliveryNodes(g, 'ep03')),
      ),
    ].map((n) => n.text)
    for (const text of allTexts) {
      expect(text).not.toContain('くっつ')
      expect(text).not.toContain('一つにな')
      expect(text).not.toContain('すり替え')
      expect(text).not.toContain('くすね')
    }
  })

  it('Ep.3 の会話に「磁石」は現れない（判定は鍛冶職人ハンスの金槌で行う）', () => {
    const allTexts = [
      ...Object.values(ep03Story),
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].flatMap((g) =>
        Object.values(getPostDeliveryNodes(g, 'ep03')),
      ),
    ].map((n) => n.text)
    for (const text of allTexts) {
      expect(text).not.toContain('磁石')
    }
    expect(RECIPE_EP03.ingredients.join('')).not.toContain('磁石')
    expect(RECIPE_EP03.ingredients.join('')).toContain('金槌')
  })

  it('主人公はレオの挑発を取り合わず、依頼人ハンスに向けて実演を始める（無視は行動で示す）', () => {
    expect(ep03Story.s10.text).toContain('ハンス、見ていてくれ')
    expect(ep03Story.s10b.text).not.toContain('少年は取り合わない')
    // 調合はプレイヤーが行う。s10b で混ぜてしまうと二重調合になる
    expect(ep03Story.s10b.text).toContain('鉄粉と硫黄、二つの粉を並べた')
    expect(ep03Story.s10b.text).not.toContain('混ぜ')
  })

  it('PERFECT: レオの「脆くなっただけ」には可逆性で返し、ハンス自身が「鉄じゃねえ」と認める', () => {
    const nodes = getPostDeliveryNodes('PERFECT', 'ep03')
    expect(Object.keys(nodes)).toHaveLength(14)
    expect(nodes.pd02.text).toContain('鉄が脆くなっただけじゃねえか')
    expect(nodes.pd03.nextNodeId).toBe('pd03b')
    expect(nodes.pd03b.speaker).toBe('錬金術師')
    expect(nodes.pd03b.text).toContain('熱して叩けば戻るはずだ')
    expect(nodes.pd03b.nextNodeId).toBe('pd03c')
    expect(nodes.pd03c.speaker).toBe('hans')
    expect(nodes.pd03c.text).toContain('鉄じゃねえ')
    expect(nodes.pd03c.nextNodeId).toBe('pd03d')
    expect(nodes.pd03d.speaker).toBe('narrator')
    expect(nodes.pd03d.nextNodeId).toBe('pd04')
    const visited: string[] = []
    let current: DialogueNode | undefined = nodes.pd01
    while (current) {
      visited.push(current.id)
      current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
    }
    expect(visited).toEqual([
      'pd01',
      'pd02',
      'pd03',
      'pd03b',
      'pd03c',
      'pd03d',
      'pd04',
      'pd05',
      'pd06',
      'pd07',
      'pd08',
      'pd09',
      'pd10',
      'pd11',
    ])
  })

  it('DAMAGED の納品後は6ノードで、末尾 pd06 が錬金術師の誘いになる', () => {
    const nodes = getPostDeliveryNodes('DAMAGED', 'ep03')
    expect(Object.keys(nodes)).toHaveLength(6)
    const visited: DialogueNode[] = []
    let current: DialogueNode | undefined = nodes.pd01
    while (current) {
      visited.push(current)
      current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
    }
    expect(visited).toHaveLength(6)
    expect(visited[visited.length - 1].id).toBe('pd06')
    expect(nodes.pd05.speaker).toBe('narrator')
    expect(nodes.pd06.speaker).toBe('錬金術師')
    expect(nodes.pd06.text).toContain('飯と寝床くらいはある')
    expect(nodes.pd06.nextNodeId).toBeNull()
  })

  it('Ep.3 の地の文（一人称の語り）に「主人公」は現れない', () => {
    const all: Array<Record<string, DialogueNode>> = [
      ep03Story,
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].map((g) => getPostDeliveryNodes(g, 'ep03')),
    ]
    for (const set of all) {
      for (const node of Object.values(set)) {
        if (node.speaker === 'narrator') {
          expect(node.text, `${node.id} の地の文`).not.toContain('主人公')
        }
      }
    }
  })

  it('Ep.1 の結末は「来たときよりも」で、初対面では言えない「いつもより」を使わない', () => {
    const nodes = getPostDeliveryNodes('PERFECT', 'ep01')
    const visited: DialogueNode[] = []
    let current: DialogueNode | undefined = nodes.pd01
    while (current) {
      visited.push(current)
      current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
    }
    const last = visited[visited.length - 1]
    expect(last.text).toContain('来たときよりもずっと軽やかに見えた')
    expect(last.text).not.toContain('いつもより')
  })

  it('冒頭の流れ: ハンスが自分の用件（刃）を述べ、炭は疑わない', () => {
    expect(ep03Story.s02.speaker).toBe('hans')
    expect(ep03Story.s02.text).toContain('俺の打つ刃が次々と割れてな')
    expect(ep03Story.s02.text).toContain('鉄も、火も、俺の腕も変わっちゃいない')
    expect(ep03Story.s02.text).not.toContain('石炭')
  })

  it('冒頭の流れ: ハンスが疑いと確信のなさを語り、レオは黙っている', () => {
    expect(ep03Story.s03.speaker).toBe('hans')
    expect(ep03Story.s03.text).toContain('疑ってる')
    expect(ep03Story.s03.text).toContain('確信はない')
    expect(ep03Story.s03.text).toContain('クビにする前に')
  })

  it('冒頭の流れ: ハンスが両方の頼みを引き受ける形で締める', () => {
    expect(ep03Story.s04.speaker).toBe('hans')
    expect(ep03Story.s04.text).toContain('はっきりさせてくれ')
    expect(ep03Story.s04.text).toContain('晴らしてやってくれ')
  })

  it('調合の直前に s11 で実演の目的と成否基準（金槌）が宣言される', () => {
    expect(ep03Story.s10b.nextNodeId).toBe('s11')
    expect(ep03Story.s11.nextNodeId).toBeNull()
    expect(ep03Story.s11.text).toContain('では、実演しよう。二つの粉を混ぜて熱する')
    expect(ep03Story.s11.text).toContain('金槌で叩いてみてくれ')
    // 対人セリフでは専門用語「化合」を使わない（言い換えルール）
    expect(ep03Story.s11.text).not.toContain('化合')
  })

  it('謝罪と拒絶は未クビ前提（戻る誘いではなく、働き続ける誘いを断る）', () => {
    for (const grade of ['PERFECT', 'GOOD']) {
      const nodes = getPostDeliveryNodes(grade, 'ep03')
      expect(nodes.pd05.text).toContain('無理に連れてきたことも、悪かった')
      expect(nodes.pd05.text).not.toContain('すり替え')
      expect(nodes.pd05.text).toContain('これからも、うちで働いてくれ')
      expect(nodes.pd05.text).not.toContain('戻ってくれないか')
      expect(nodes.pd06.text).toContain('男の下で、働けるか')
    }
    const partial = getPostDeliveryNodes('PARTIAL', 'ep03')
    expect(partial.pd03.text).toContain('引きずってきて悪かった')
    expect(partial.pd03.text).not.toContain('すり替え')
    // pd05 の「誘いを断った」に先立ち、誘い自体が画面上にあること
    expect(partial.pd03.text).toContain('これからも、うちで働いてくれ')
    expect(partial.pd05.text).toContain('働き続ける誘いを、レオは黙って断った')
    const damaged = getPostDeliveryNodes('DAMAGED', 'ep03')
    expect(damaged.pd03.text).toContain('引きずってきて悪かった')
    expect(damaged.pd03.text).toContain('晴れちゃいない')
    expect(damaged.pd03.text).toContain('もう雇えねえ')
  })

  it('小道具の根拠: 割れた刃・金床・金槌は登場時に示される', () => {
    expect(ep03Story.s04.text).toContain('割れた刃も持ってきた')
    for (const grade of ['PERFECT', 'GOOD', 'PARTIAL']) {
      const pd01 = getPostDeliveryNodes(grade, 'ep03').pd01
      expect(pd01.text, grade).toContain('作業台の小さな金床')
      expect(pd01.text, grade).toContain('腰の金槌')
    }
  })

  it('ハンスの退場と主人公の呼称: 退場が示され、pd04 は「レオ」と呼ぶ', () => {
    const perfect = getPostDeliveryNodes('PERFECT', 'ep03')
    expect(perfect.pd07.text).toContain('ハンスは頭を下げて、テントを後にした')
    expect(perfect.pd04.text).toContain('レオの疑いも、これで晴れたはずだ')
    expect(perfect.pd04.text).not.toContain('小僧の疑い')
    const good = getPostDeliveryNodes('GOOD', 'ep03')
    expect(good.pd06.nextNodeId).toBe('pd06b')
    expect(good.pd06b.text).toContain('ハンスは頭を下げて、テントを後にした')
    expect(good.pd06b.nextNodeId).toBe('pd07')
  })

  it('立ち絵は行為者と一致する（地の文の行為者指定）', () => {
    const perfect = getPostDeliveryNodes('PERFECT', 'ep03')
    expect(perfect.pd01.char).toBe('hans')
    expect(perfect.pd03d.char).toBe('leo')
    expect(perfect.pd04.char).toBe('hans')
    expect(perfect.pd07.char).toBe('leo')
    expect(getPostDeliveryNodes('GOOD', 'ep03').pd01.char).toBe('hans')
    expect(getPostDeliveryNodes('GOOD', 'ep03').pd06b.char).toBe('leo')
    expect(getPostDeliveryNodes('PARTIAL', 'ep03').pd01.char).toBe('hans')
    expect(getPostDeliveryNodes('PARTIAL', 'ep03').pd05.char).toBe('leo')
    expect(getPostDeliveryNodes('DAMAGED', 'ep03').pd05.char).toBe('leo')
  })

  it('指示語「その石炭／その炭」より前に炭が文脈に入り、炭屋の仕入れ先変更は s07 で初めて語られる', () => {
    const sets: Array<Record<string, DialogueNode>> = [
      ep03Story,
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].map((g) => getPostDeliveryNodes(g, 'ep03')),
    ]
    // 物語順（チェーン順）に全テキストを連結する
    const ordered: string[] = []
    for (const set of sets) {
      const startId = Object.keys(set).find((k) => k === 's01' || k === 'pd01')!
      let current: DialogueNode | undefined = set[startId]
      while (current) {
        ordered.push(current.text)
        current = current.nextNodeId ? set[current.nextNodeId] : undefined
      }
    }
    const joined = ordered.join('\n')
    // ハンスは炭を原因候補にしない。炭はレオの仕事（炭運び）と主人公の燃料推論で文脈に入る
    const firstCoalContext = joined.indexOf('炭運び')
    const firstFuel = joined.indexOf('燃料')
    const firstSonoSekitan = joined.indexOf('その石炭')
    const firstSonoSumi = joined.indexOf('その炭')
    expect(firstCoalContext).toBeGreaterThanOrEqual(0)
    expect(firstFuel).toBeGreaterThan(firstCoalContext)
    expect(firstSonoSekitan).toBeGreaterThan(firstFuel)
    expect(firstSonoSumi).toBeGreaterThan(firstFuel)
    // 炭屋の仕入れ先変更（炭が軽くなったこと）は、主人公に問われた s07 でハンスが初めて無邪気に語る
    const storyOrder = ['s01', 's02', 's02b', 's03', 's04', 's05', 's06', 's07', 's08']
    const firstCoalChange = storyOrder.find((id) => ep03Story[id].text.includes('炭が少し軽くなった'))
    expect(firstCoalChange).toBe('s07')
    for (const id of ['s02', 's03', 's04']) {
      expect(ep03Story[id].text).not.toContain('石炭')
      expect(ep03Story[id].text).not.toContain('炭を変えた')
      expect(ep03Story[id].text).not.toContain('仕入れ先')
    }
  })

  it('炭の変更は炭屋の仕入れ先変更で、ハンス自身は炭を変えていない', () => {
    // ハンスは同じ炭屋から何年も買っており、炭が軽くなったことも流していた
    expect(ep03Story.s07.text).toContain('いつもの炭屋だ')
    expect(ep03Story.s07.text).toContain('何年も、同じところから買ってる')
    expect(ep03Story.s07.text).toContain('炭が少し軽くなった')
    expect(ep03Story.s07.text).toContain('炭は炭だと思ってた')
    // 主人公が仕入れ先の変更を言い当てる
    expect(ep03Story.s08.text).toContain('仕入れ先を変えたんだろう')
    // 納品後も炭屋の仕入れ先変更として語られる
    expect(getPostDeliveryNodes('PERFECT', 'ep03').pd03.text).toContain('仕入れ先を変えやがったのか')
    expect(getPostDeliveryNodes('GOOD', 'ep03').pd03.text).toContain('仕入れ先を変えた炭の硫黄')
    expect(getPostDeliveryNodes('PARTIAL', 'ep03').pd03.text).toContain('炭屋には仕入れ先を戻させる')
    // ハンスが自分で炭を切り替えた言い回しは Ep.3 に残っていない
    const allTexts = [
      ...Object.values(ep03Story),
      ...['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED'].flatMap((g) =>
        Object.values(getPostDeliveryNodes(g, 'ep03')),
      ),
    ].map((n) => n.text)
    for (const text of allTexts) {
      expect(text).not.toContain('山向こう')
      expect(text).not.toContain('使い始めた')
      expect(text).not.toContain('安い石炭')
    }
  })
})
