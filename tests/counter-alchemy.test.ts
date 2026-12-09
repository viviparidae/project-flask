import { describe, expect, it } from 'vitest'
import {
  MATERIAL_OPTIONS,
  VERB_OPTIONS,
  CONDITION_OPTIONS,
  ALL_CONDITION_OPTIONS,
  buildStepPlayerParams,
  classifyStepChoice,
  getMissingSelection,
  getLiquidColorForMistakes,
  operationLabel,
  verbOfOperation,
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
  ['none', 'soak_standard'],
  ['none', 'filter_careful'],
]

describe('CounterScene 手動調合（材料・操作選択）', () => {
  it('材料選択肢にレシピ内とレシピ外の材料が含まれる', () => {
    const inRecipe = MATERIAL_OPTIONS.filter((m) => m.inRecipe)
    const outOfRecipe = MATERIAL_OPTIONS.filter((m) => !m.inRecipe)

    expect(inRecipe.map((m) => m.id)).toEqual(['Phosphoric', 'water', 'none'])
    expect(outOfRecipe.map((m) => m.id)).toEqual(['HCl', 'Citric', 'baking_soda'])
  })

  it('操作は動詞4種と動詞ごとの条件（計10通り）で構成される', () => {
    expect(VERB_OPTIONS.map((v) => v.id)).toEqual(['add', 'heat', 'soak', 'filter'])
    expect(CONDITION_OPTIONS.add.map((c) => c.id)).toEqual(['add_light', 'add_standard', 'add_strong'])
    expect(CONDITION_OPTIONS.heat.map((c) => c.id)).toEqual(['heat_cold', 'heat_warm', 'heat_hot'])
    expect(CONDITION_OPTIONS.soak.map((c) => c.id)).toEqual(['soak_quick', 'soak_standard'])
    expect(CONDITION_OPTIONS.filter.map((c) => c.id)).toEqual(['filter_rough', 'filter_careful'])
    expect(ALL_CONDITION_OPTIONS.length).toBe(10)
    expect(verbOfOperation('soak_standard')).toBe('soak')
    expect(operationLabel('add_standard')).toBe('入れる（標準）')
    expect(operationLabel('filter_careful')).toBe('濾過する（丁寧に）')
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
      ['none', 'soak_standard'],
      ['none', 'filter_careful'],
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
      ['none', 'filter_careful'],
      ['none', 'soak_standard'],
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
    expect(classifyStepChoice(RECIPE_EP01.steps[3], 'none', 'filter_careful')).toBe('major')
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
      ['none', 'soak_standard'],
      ['none', 'filter_careful'],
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

describe('動詞×条件のパラメータマッピング buildStepPlayerParams', () => {
  it('入れる系: 薄め→light / 標準→standard（蒸留水は adjusted）/ 濃いめ→strong', () => {
    const addStep = RECIPE_EP01.steps[0]
    const waterStep = RECIPE_EP01.steps[1]
    expect(buildStepPlayerParams(addStep, 'Phosphoric', 'add_light')).toEqual({ reagent: 'Phosphoric', concentration: 'light' })
    expect(buildStepPlayerParams(addStep, 'Phosphoric', 'add_standard')).toEqual({ reagent: 'Phosphoric', concentration: 'standard' })
    expect(buildStepPlayerParams(addStep, 'Phosphoric', 'add_strong')).toEqual({ reagent: 'Phosphoric', concentration: 'strong' })
    expect(buildStepPlayerParams(waterStep, 'water', 'add_standard')).toEqual({ reagent: 'water', concentration: 'adjusted' })
  })

  it('加熱系: 低温→cold / 中温→warm / 高温→hot', () => {
    const heatStep = RECIPE_EP01.steps[2]
    expect(buildStepPlayerParams(heatStep, 'none', 'heat_cold')).toEqual({ temperature: 'cold' })
    expect(buildStepPlayerParams(heatStep, 'none', 'heat_warm')).toEqual({ temperature: 'warm' })
    expect(buildStepPlayerParams(heatStep, 'none', 'heat_hot')).toEqual({ temperature: 'hot' })
  })

  it('浸透系: 短時間→quick / 標準時間→standard', () => {
    const waitStep = RECIPE_EP01.steps[3]
    expect(buildStepPlayerParams(waitStep, 'none', 'soak_quick')).toEqual({ duration: 'quick' })
    expect(buildStepPlayerParams(waitStep, 'none', 'soak_standard')).toEqual({ duration: 'standard' })
  })

  it('濾過系: 急いで→rough / 丁寧に→standard', () => {
    const filterStep = RECIPE_EP01.steps[4]
    expect(buildStepPlayerParams(filterStep, 'none', 'filter_rough')).toEqual({ filtration: 'rough' })
    expect(buildStepPlayerParams(filterStep, 'none', 'filter_careful')).toEqual({ filtration: 'standard' })
  })

  it('非追加ステップへの材料投入は unexpectedReagent として表現される（lib レベルでは引き続き可能）', () => {
    expect(buildStepPlayerParams(RECIPE_EP01.steps[2], 'baking_soda', 'heat_warm')).toEqual({ unexpectedReagent: 'baking_soda', operation: 'heat_warm' })
  })
})

describe('新規の外し条件の重大度', () => {
  it('正しい材料を薄めで入れるのは minor', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[0], 'Phosphoric', 'add_light')).toBe('minor')
    expect(classifyStepChoice(RECIPE_EP01.steps[1], 'water', 'add_light')).toBe('minor')
  })

  it('低温・短時間・急いでは major', () => {
    expect(classifyStepChoice(RECIPE_EP01.steps[2], 'none', 'heat_cold')).toBe('major')
    expect(classifyStepChoice(RECIPE_EP01.steps[3], 'none', 'soak_quick')).toBe('major')
    expect(classifyStepChoice(RECIPE_EP01.steps[4], 'none', 'filter_rough')).toBe('major')
  })

  it('薄め1回もスコア85で PERFECT のまま（濃いめと同じ軽微扱い）', () => {
    const choices: Array<[MaterialId, OperationId]> = [
      ['Phosphoric', 'add_light'],
      ...PERFECT_CHOICES.slice(1),
    ]
    expect(scoreOf(choices)).toBe(85)
    expect(gradeOf(choices)).toBe('PERFECT')
  })
})

describe('getMissingSelection（実行に欠けている選択）', () => {
  it('何も選んでいなければ操作（動詞）が欠けている', () => {
    expect(getMissingSelection(null, null, null)).toBe('verb')
  })

  it('「入れる」以外で条件未選択なら条件が欠けている', () => {
    expect(getMissingSelection('heat', null, null)).toBe('condition')
    expect(getMissingSelection('soak', null, null)).toBe('condition')
    expect(getMissingSelection('filter', null, null)).toBe('condition')
  })

  it('「入れる」で材料未選択なら、条件より先に材料が欠けている', () => {
    expect(getMissingSelection('add', null, null)).toBe('material')
    expect(getMissingSelection('add', null, 'add_standard')).toBe('material')
  })

  it('「入れる」で材料選択済み・条件未選択なら条件が欠けている', () => {
    expect(getMissingSelection('add', 'Phosphoric', null)).toBe('condition')
  })

  it('必要な選択が揃っていれば null（材料は「入れる」のときだけ必須）', () => {
    expect(getMissingSelection('add', 'Phosphoric', 'add_standard')).toBeNull()
    expect(getMissingSelection('heat', null, 'heat_warm')).toBeNull()
    expect(getMissingSelection('filter', null, 'filter_careful')).toBeNull()
  })
})
