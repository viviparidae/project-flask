import { describe, expect, it } from 'vitest'
import {
  MATERIAL_OPTIONS,
  OPERATION_OPTIONS,
  buildStepPlayerParams,
  getLiquidColorForMistakes,
  type MaterialId,
  type OperationId,
} from '../src/lib/counterAlchemy'
import { RECIPE_EP01, createEmptyAttempt, executeStep } from '../src/lib/recipeEngine'
import { executeTreatment } from '../src/lib/treatmentEngine'
import { getPostDeliveryNodes } from '../src/lib/dialogueEngine'

function runSteps(choices: Array<[MaterialId, OperationId]>) {
  let attempt = createEmptyAttempt()
  choices.forEach(([mat, op], idx) => {
    const step = RECIPE_EP01.steps[idx]
    const params = buildStepPlayerParams(step, mat, op)
    attempt = executeStep(RECIPE_EP01, attempt, params)
  })
  return attempt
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
