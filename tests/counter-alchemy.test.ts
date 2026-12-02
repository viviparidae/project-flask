import { describe, expect, it } from 'vitest'
import {
  MATERIAL_OPTIONS,
  OPERATION_OPTIONS,
  buildStepPlayerParams,
  classifyStepChoice,
  getLiquidColorForMistakes,
  type MaterialId,
  type OperationId,
} from '../src/lib/counterAlchemy'
import { RECIPE_EP01, createEmptyAttempt, evaluateRecipe, executeStep } from '../src/lib/recipeEngine'
import { executeTreatment } from '../src/lib/treatmentEngine'
import { getPostDeliveryNodes } from '../src/lib/dialogueEngine'

function runSteps(choices: Array<[MaterialId, OperationId]>) {
  let attempt = createEmptyAttempt()
  choices.forEach(([mat, op], idx) => {
    const step = RECIPE_EP01.steps[idx]
    const params = buildStepPlayerParams(step, mat, op)
    // 実ゲーム（CounterScene）と同じく重大度も渡す
    attempt = executeStep(RECIPE_EP01, attempt, params, classifyStepChoice(step, mat, op))
  })
  return attempt
}

function withMistakes(mistakes: Partial<Record<number, [MaterialId, OperationId]>>) {
  const choices = PERFECT_CHOICES.map(
    (choice, idx) => mistakes[idx] ?? choice,
  ) as Array<[MaterialId, OperationId]>
  return runSteps(choices)
}

function scoreOf(choices: Array<[MaterialId, OperationId]>) {
  return evaluateRecipe(RECIPE_EP01, runSteps(choices)).restorationScore
}

function gradeOf(choices: Array<[MaterialId, OperationId]>) {
  return executeTreatment(runSteps(choices), RECIPE_EP01).fate.grade
}

const PERFECT_CHOICES: Array<[MaterialId, OperationId]> = [
  ['Phosphoric', 'add_standard'],
  ['water', 'add_standard'],
  ['none', 'heat_warm'],
  ['none', 'wait_standard'],
  ['none', 'filter_standard'],
]

describe('CounterScene 手動調合（材料・操作選択）', () => {
  it('材料選択肢にレシピ内とレシピ外の材料が含まれる', () => {
    const inRecipe = MATERIAL_OPTIONS.filter((m) => m.inRecipe)
    const outOfRecipe = MATERIAL_OPTIONS.filter((m) => !m.inRecipe)

    expect(inRecipe.map((m) => m.id)).toEqual(['Phosphoric', 'water', 'none'])
    expect(outOfRecipe.map((m) => m.id)).toEqual(['HCl', 'Citric', 'baking_soda'])
    expect(OPERATION_OPTIONS.length).toBeGreaterThanOrEqual(6)
  })

  it('全5ステップを正しい材料と操作で実行すると PERFECT になりガルドの反応が PERFECT 分岐になる', () => {
    const attempt = runSteps(PERFECT_CHOICES)
    expect(attempt.mistakeCount).toBe(0)

    const result = executeTreatment(attempt, RECIPE_EP01)
    expect(result.fate.grade).toBe('PERFECT')
    expect(getLiquidColorForMistakes(attempt.mistakeCount)).toBe(0x22c55e)

    const nodes = getPostDeliveryNodes(result.fate.grade, 'ep01')
    expect(nodes.pd01.text).toContain('本当に同じ剣か？')
  })

  it('レシピ外の材料を選ぶとミスになり、1回ミスで GOOD 分岐になる', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['HCl', 'add_standard'],
      ...PERFECT_CHOICES.slice(1),
    ]
    const attempt = runSteps(choices)
    expect(attempt.mistakeCount).toBe(1)

    const result = executeTreatment(attempt, RECIPE_EP01)
    expect(result.fate.grade).toBe('GOOD')
    expect(getLiquidColorForMistakes(attempt.mistakeCount)).not.toBe(0x22c55e)

    const nodes = getPostDeliveryNodes(result.fate.grade, 'ep01')
    expect(nodes.pd01.text).toContain('これなら実戦で使える')
  })

  it('加熱ステップで不要な材料を追加したり高温を選んだりするとミスになり、2回ミスで PARTIAL 分岐になる', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Phosphoric', 'add_strong'],
      ['water', 'add_standard'],
      ['baking_soda', 'heat_warm'],
      ['none', 'wait_standard'],
      ['none', 'filter_standard'],
    ]
    const attempt = runSteps(choices)
    expect(attempt.mistakeCount).toBe(2)

    const result = executeTreatment(attempt, RECIPE_EP01)
    expect(result.fate.grade).toBe('PARTIAL')

    const nodes = getPostDeliveryNodes(result.fate.grade, 'ep01')
    expect(nodes.pd01.text).toContain('まだ深いところの錆が残ってるな')
  })

  it('3回以上ミスすると完成状態が変わり DAMAGED 分岐になる', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Citric', 'add_standard'],
      ['baking_soda', 'add_standard'],
      ['none', 'heat_hot'],
      ['none', 'filter_standard'],
      ['none', 'wait_standard'],
    ]
    const attempt = runSteps(choices)
    expect(attempt.mistakeCount).toBe(5)

    const result = executeTreatment(attempt, RECIPE_EP01)
    expect(result.fate.grade).toBe('DAMAGED')
    expect(getLiquidColorForMistakes(attempt.mistakeCount)).toBe(0x991b1b)

    const nodes = getPostDeliveryNodes(result.fate.grade, 'ep01')
    expect(nodes.pd01.text).toContain('親父の形見が、台無しだ')
  })
})

describe('重大度分類 classifyStepChoice', () => {
  it('正解の選択は correct', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'Phosphoric', 'add_standard')).toBe('correct')
    expect(classifyStepChoice(RECIPE_EP01.steps[2], 'none', 'heat_warm')).toBe('correct')
  })

  it('正しい材料を濃いめで入れるのは minor', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'Phosphoric', 'add_strong')).toBe('minor')
    expect(classifyStepChoice(RECIPE_EP01.steps[1], 'water', 'add_strong')).toBe('minor')
  })

  it('塩酸の使用と高温加熱は critical', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'HCl', 'add_standard')).toBe('critical')
    expect(classifyStepChoice(RECIPE_EP01.steps[2], 'none', 'heat_hot')).toBe('critical')
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'Phosphoric', 'heat_hot')).toBe('critical')
  })

  it('それ以外のミスは major', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'Citric', 'add_standard')).toBe('major')
    expect(classifyStepChoice(RECIPE_EP01.steps[2], 'baking_soda', 'heat_warm')).toBe('major')
    expect(classifyStepChoice(RECIPE_EP01.steps[3], 'none', 'filter_standard')).toBe('major')
  })
})

describe('重大度で重み付けしたグレード境界', () => {
  it('軽微なミス1回（手順1を濃いめ）はスコア85で PERFECT のまま', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Phosphoric', 'add_strong'],
      ...PERFECT_CHOICES.slice(1),
    ]
    expect(scoreOf(choices)).toBe(85)
    expect(gradeOf(choices)).toBe('PERFECT')
  })

  it('軽微なミス2回はスコア70で GOOD', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Phosphoric', 'add_strong'],
      ['water', 'add_strong'],
      ...PERFECT_CHOICES.slice(2),
    ]
    expect(scoreOf(choices)).toBe(70)
    expect(gradeOf(choices)).toBe('GOOD')
  })

  it('通常ミス1回はスコア65で GOOD', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Citric', 'add_standard'],
      ...PERFECT_CHOICES.slice(1),
    ]
    expect(scoreOf(choices)).toBe(65)
    expect(gradeOf(choices)).toBe('GOOD')
  })

  it('危険ミス1回（塩酸）はスコア55で GOOD', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['HCl', 'add_standard'],
      ...PERFECT_CHOICES.slice(1),
    ]
    expect(scoreOf(choices)).toBe(55)
    expect(gradeOf(choices)).toBe('GOOD')
  })

  it('危険ミス2回はスコア10で DAMAGED', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['HCl', 'add_standard'],
      ['water', 'add_standard'],
      ['none', 'heat_hot'],
      ['none', 'wait_standard'],
      ['none', 'filter_standard'],
    ]
    expect(scoreOf(choices)).toBe(10)
    expect(gradeOf(choices)).toBe('DAMAGED')
  })

  it('危険ミス1回＋通常ミス1回はスコア20で DAMAGED', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['HCl', 'add_standard'],
      ['Citric', 'add_standard'],
      ...PERFECT_CHOICES.slice(2),
    ]
    expect(scoreOf(choices)).toBe(20)
    expect(gradeOf(choices)).toBe('DAMAGED')
  })

  it('mistakeCount は重大度によらず非正解ステップ数を数える', () => {
    const attempt = withMistakes({ 0: ['Phosphoric', 'add_strong'], 2: ['none', 'heat_hot'] })
    expect(attempt.mistakeCount).toBe(2)
    expect(attempt.completedSteps[0].severity).toBe('minor')
    expect(attempt.completedSteps[2].severity).toBe('critical')
  })
})
