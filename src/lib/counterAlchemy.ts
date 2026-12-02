import type { RecipeStep, StepSeverity } from './recipeEngine'

export type MaterialId =
  | 'Phosphoric'
  | 'water'
  | 'HCl'
  | 'Citric'
  | 'baking_soda'
  | 'none'

export type OperationId =
  | 'add_standard'
  | 'add_strong'
  | 'heat_warm'
  | 'heat_hot'
  | 'wait_standard'
  | 'filter_standard'

export type MaterialOption = {
  id: MaterialId
  label: string
  inRecipe: boolean
}

export type OperationOption = {
  id: OperationId
  label: string
}

export const MATERIAL_OPTIONS: MaterialOption[] = [
  { id: 'Phosphoric', label: 'リン酸 (H₃PO₄)', inRecipe: true },
  { id: 'water', label: '蒸留水', inRecipe: true },
  { id: 'HCl', label: '塩酸 (HCl)', inRecipe: false },
  { id: 'Citric', label: 'クエン酸', inRecipe: false },
  { id: 'baking_soda', label: '重曹（炭酸水素Na）', inRecipe: false },
  { id: 'none', label: 'なし（追加しない）', inRecipe: true },
]

export const OPERATION_OPTIONS: OperationOption[] = [
  { id: 'add_standard', label: '入れる（標準）' },
  { id: 'add_strong', label: '入れる（濃め）' },
  { id: 'heat_warm', label: '加熱する（中温）' },
  { id: 'heat_hot', label: '加熱する（高温）' },
  { id: 'wait_standard', label: '混ぜる・浸透' },
  { id: 'filter_standard', label: '濾過する' },
]

/**
 * プレイヤーが選択した材料と操作を recipeEngine.executeStep 用のパラメータへ変換する。
 * レシピ外材料や不要な材料の投入、操作・条件の誤りは不正解パラメータとして表現する。
 */
export function buildStepPlayerParams(
  step: RecipeStep,
  material: MaterialId,
  operation: OperationId,
): Record<string, string> {
  if (step.actionType === 'add_reagent') {
    if (operation === 'add_standard') {
      // 蒸留水ステップの正解パラメータ concentration: 'adjusted' に対応
      const concentration = material === 'water' ? 'adjusted' : 'standard'
      return { reagent: material, concentration }
    }
    if (operation === 'add_strong') {
      return { reagent: material, concentration: 'strong' }
    }
    return { reagent: material, operation }
  }

  // heat / wait / filter ステップでは材料を追加しない（'none'）のが正解
  if (material !== 'none') {
    return { unexpectedReagent: material, operation }
  }

  switch (operation) {
    case 'heat_warm':
      return { temperature: 'warm' }
    case 'heat_hot':
      return { temperature: 'hot' }
    case 'wait_standard':
      return { duration: 'standard' }
    case 'filter_standard':
      return { filtration: 'standard' }
    default:
      return { operation }
  }
}

/**
 * プレイヤーの選択を重大度に分類する。
 * - correct: 正解パラメータと一致
 * - minor: 正しい材料を「濃いめ」で入れただけの軽微な逸脱
 * - critical: 塩酸の使用、または高温加熱（依頼時の警告に反する危険なミス）
 * - major: それ以外のミス
 */
export function classifyStepChoice(
  step: RecipeStep,
  material: MaterialId,
  operation: OperationId,
): StepSeverity {
  const params = buildStepPlayerParams(step, material, operation)
  const isCorrect = Object.entries(step.correctParams).every(
    ([key, expected]) => params[key] === expected,
  )
  if (isCorrect) return 'correct'
  if (material === 'HCl' || operation === 'heat_hot') return 'critical'
  if (
    step.actionType === 'add_reagent' &&
    operation === 'add_strong' &&
    material === step.correctParams.reagent
  ) {
    return 'minor'
  }
  return 'major'
}

/** 内部のミス数に応じたフラスコ液体の色（画面に品質文字は出さない） */
export function getLiquidColorForMistakes(mistakeCount: number): number {
  if (mistakeCount <= 0) return 0x22c55e
  if (mistakeCount === 1) return 0x84cc16
  if (mistakeCount === 2) return 0xd97706
  return 0x991b1b
}
