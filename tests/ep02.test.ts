import { describe, expect, it } from 'vitest'
import {
  MATERIAL_OPTIONS_EP02,
  buildStepPlayerParams,
  classifyStepChoice,
  type MaterialId,
  type OperationId,
} from '../src/lib/counterAlchemy'
import { RECIPE_EP02, createEmptyAttempt, evaluateRecipe, executeStep } from '../src/lib/recipeEngine'
import { executeTreatment } from '../src/lib/treatmentEngine'
import { ep02Story, getPostDeliveryNodes, type DialogueNode } from '../src/lib/dialogueEngine'
import { EPISODES, getEpisode } from '../src/lib/episodes'

/**
 * [EP02 ナーラ編検証] Ep.1 の「はがす化学」に対して Ep.2 は「くっつける化学」。
 * 媒染が効かなかった原因は pH 管理（酢酸緩衝液で pH 4〜5）と温度（沸騰でカルタミン分解）。
 * 正解の選択は RECIPE_EP02 の correctParams から導く:
 *  1. ベニバナ色素抽出液を 入れる（標準）
 *  2. 酢酸緩衝液を 入れる（標準）
 *  3. 明礬媒染剤を 入れる（標準）
 *  4. 追加しない + 加熱する（中温）
 *  5. 追加しない + 濾過する（丁寧に）→ 水洗い "rinse"
 */

function runSteps(choices: Array<[MaterialId, OperationId]>) {
  let attempt = createEmptyAttempt()
  choices.forEach(([mat, op], idx) => {
    const step = RECIPE_EP02.steps[idx]
    const params = buildStepPlayerParams(step, mat, op)
    // 実ゲーム（CounterScene）と同じく重大度も渡す
    attempt = executeStep(RECIPE_EP02, attempt, params, classifyStepChoice(step, mat, op))
  })
  return attempt
}

function scoreOf(choices: Array<[MaterialId, OperationId]>) {
  return evaluateRecipe(RECIPE_EP02, runSteps(choices)).restorationScore
}

function gradeOf(choices: Array<[MaterialId, OperationId]>) {
  return executeTreatment(runSteps(choices), RECIPE_EP02).fate.grade
}

const PERFECT_CHOICES: Array<[MaterialId, OperationId]> = [
  ['safflower', 'add_standard'],
  ['acetate_buffer', 'add_standard'],
  ['alum', 'add_standard'],
  ['none', 'heat_warm'],
  ['none', 'filter_careful'],
]

function withMistakes(mistakes: Partial<Record<number, [MaterialId, OperationId]>>) {
  return PERFECT_CHOICES.map(
    (choice, idx) => mistakes[idx] ?? choice,
  ) as Array<[MaterialId, OperationId]>
}

describe('EP02 材料選択肢', () => {
  it('レシピ内3種（ベニバナ抽出液・酢酸緩衝液・明礬）とレシピ外3種（蒸留水・塩酸・重曹）で構成される', () => {
    expect(MATERIAL_OPTIONS_EP02.filter((m) => m.inRecipe).map((m) => m.id)).toEqual([
      'safflower',
      'acetate_buffer',
      'alum',
    ])
    expect(MATERIAL_OPTIONS_EP02.filter((m) => !m.inRecipe).map((m) => m.id)).toEqual([
      'water',
      'HCl',
      'baking_soda',
    ])
    expect(MATERIAL_OPTIONS_EP02).toHaveLength(6)
  })
})

describe('EP02 パラメータマッピング（手順固有の指定に対応）', () => {
  it('「標準」で正解の材料を入れると手順指定の濃度になる（extracted / ph4-5 / standard）', () => {
    expect(buildStepPlayerParams(RECIPE_EP02.steps[0], 'safflower', 'add_standard')).toEqual({
      reagent: 'safflower',
      concentration: 'extracted',
    })
    expect(buildStepPlayerParams(RECIPE_EP02.steps[1], 'acetate_buffer', 'add_standard')).toEqual({
      reagent: 'acetate_buffer',
      concentration: 'ph4-5',
    })
    expect(buildStepPlayerParams(RECIPE_EP02.steps[2], 'alum', 'add_standard')).toEqual({
      reagent: 'alum',
      concentration: 'standard',
    })
  })

  it('最終手順の「丁寧に濾過」は水洗い（rinse）として評価される', () => {
    expect(buildStepPlayerParams(RECIPE_EP02.steps[4], 'none', 'filter_careful')).toEqual({
      filtration: 'rinse',
    })
    expect(classifyStepChoice(RECIPE_EP02.steps[4], 'none', 'filter_careful')).toBe('correct')
  })
})

describe('EP02 グレード判定', () => {
  it('全手順正解で PERFECT になり、ナーラの反応が PERFECT 分岐（布を光にかざす）になる', () => {
    const attempt = runSteps(PERFECT_CHOICES)
    expect(attempt.mistakeCount).toBe(0)
    expect(gradeOf(PERFECT_CHOICES)).toBe('PERFECT')

    const nodes = getPostDeliveryNodes('PERFECT', 'ep02')
    expect(nodes.pd01.text).toContain('光にかざす')
    expect(nodes.pd01.text).toContain('均一に定着')
  })

  it('塩酸1回は危険ミス（スコア55）で GOOD', () => {
    const choices = withMistakes({ 0: ['HCl', 'add_standard'] })
    expect(classifyStepChoice(RECIPE_EP02.steps[0], 'HCl', 'add_standard')).toBe('critical')
    expect(scoreOf(choices)).toBe(55)
    expect(gradeOf(choices)).toBe('GOOD')
  })

  it('高温加熱1回は危険ミス（スコア55）で GOOD（沸騰で色素が分解する設定と一致）', () => {
    const choices = withMistakes({ 3: ['none', 'heat_hot'] })
    expect(classifyStepChoice(RECIPE_EP02.steps[3], 'none', 'heat_hot')).toBe('critical')
    expect(scoreOf(choices)).toBe(55)
    expect(gradeOf(choices)).toBe('GOOD')
  })

  it('危険ミス2回（塩酸＋高温）はスコア10で DAMAGED', () => {
    const choices = withMistakes({ 0: ['HCl', 'add_standard'], 3: ['none', 'heat_hot'] })
    expect(scoreOf(choices)).toBe(10)
    expect(gradeOf(choices)).toBe('DAMAGED')

    const nodes = getPostDeliveryNodes('DAMAGED', 'ep02')
    expect(nodes.pd01.text).toContain('色が完全に飛んでる')
  })

  it('正しい材料を濃いめで入れるのは minor（明礬手順で検証）', () => {
    expect(classifyStepChoice(RECIPE_EP02.steps[2], 'alum', 'add_strong')).toBe('minor')
    expect(classifyStepChoice(RECIPE_EP02.steps[0], 'safflower', 'add_light')).toBe('minor')
    const choices = withMistakes({ 2: ['alum', 'add_strong'] })
    expect(scoreOf(choices)).toBe(85)
    expect(gradeOf(choices)).toBe('PERFECT')
  })
})

describe('EP02 レシピの来歴', () => {
  it('origin が Ep.1 との対比（色を落とす側 → 付ける側）になっている', () => {
    expect(RECIPE_EP02.origin).toBeDefined()
    expect(RECIPE_EP02.origin).toContain('来歴')
    expect(RECIPE_EP02.origin).toContain('落とす')
    expect(RECIPE_EP02.origin).toContain('付ける')
  })
})

describe('EP02 本編会話の構成', () => {
  it('Ep.1 と同規模（12ノード）で、s01 から全ノードに到達して末尾で終了する', () => {
    expect(Object.keys(ep02Story)).toHaveLength(12)
    const visited: DialogueNode[] = []
    let current: DialogueNode | undefined = ep02Story.s01
    while (current) {
      visited.push(current)
      current = current.nextNodeId ? ep02Story[current.nextNodeId] : undefined
    }
    expect(visited).toHaveLength(12)
    expect(visited[visited.length - 1].nextNodeId).toBeNull()
  })
})

describe('エピソードレジストリ', () => {
  it('Ep.2 は再訪なし・ナーラの立ち絵・Ep.2 レシピと会話を指す', () => {
    const ep02 = getEpisode('ep02')
    expect(ep02.hasRevisit).toBe(false)
    expect(ep02.recipe).toBe(RECIPE_EP02)
    expect(ep02.story).toBe(ep02Story)
    expect(ep02.materials).toBe(MATERIAL_OPTIONS_EP02)
    expect(ep02.characterTexture).toBe('char-naara')
    expect(ep02.clientName).toBe('ナーラ')
  })

  it('Ep.1 は従来通り再訪あり・ガルドの立ち絵', () => {
    const ep01 = getEpisode('ep01')
    expect(ep01.hasRevisit).toBe(true)
    expect(ep01.characterTexture).toBe('char-gard')
    expect(EPISODES.ep01).toBe(ep01)
  })

  it('未知のIDは Ep.1 にフォールバックする', () => {
    expect(getEpisode(undefined)).toBe(EPISODES.ep01)
    expect(getEpisode('ep99')).toBe(EPISODES.ep01)
  })
})
