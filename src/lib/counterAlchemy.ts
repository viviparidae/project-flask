import type { RecipeStep, StepSeverity } from "./recipeEngine"

export type MaterialId =
  | "Phosphoric"
  | "water"
  | "HCl"
  | "Citric"
  | "baking_soda"
  | "safflower"
  | "acetate_buffer"
  | "alum"
  | "iron_powder"
  | "sulfur"
  | "none"

/** 操作の第1層：動詞 */
export type VerbId = "add" | "heat" | "soak" | "filter"

/** 操作の第2層：条件（動詞ごとに属する） */
export type OperationId =
  | "add_light"
  | "add_standard"
  | "add_strong"
  | "heat_cold"
  | "heat_warm"
  | "heat_hot"
  | "soak_quick"
  | "soak_standard"
  | "filter_rough"
  | "filter_careful"

export type MaterialOption = {
  id: MaterialId
  label: string
  inRecipe: boolean
}

export type VerbOption = {
  id: VerbId
  label: string
}

export type ConditionOption = {
  id: OperationId
  verb: VerbId
  label: string
}

export const MATERIAL_OPTIONS: MaterialOption[] = [
  { id: "Phosphoric", label: "リン酸 (H₃PO₄)", inRecipe: true },
  { id: "water", label: "蒸留水", inRecipe: true },
  { id: "HCl", label: "塩酸 (HCl)", inRecipe: false },
  { id: "Citric", label: "クエン酸", inRecipe: false },
  { id: "baking_soda", label: "重曹（炭酸水素Na）", inRecipe: false },
  { id: "none", label: "なし（追加しない）", inRecipe: true },
]

/** エピソード2（ナーラの染料調合）の材料選択肢 */
export const MATERIAL_OPTIONS_EP02: MaterialOption[] = [
  { id: "safflower", label: "ベニバナ色素抽出液", inRecipe: true },
  { id: "acetate_buffer", label: "酢酸緩衝液", inRecipe: true },
  { id: "alum", label: "明礬媒染剤", inRecipe: true },
  { id: "water", label: "蒸留水", inRecipe: false },
  { id: "HCl", label: "塩酸 (HCl)", inRecipe: false },
  { id: "baking_soda", label: "重曹（炭酸水素Na）", inRecipe: false },
]

/** エピソード3（化合：鉄と硫黄の実演）の材料選択肢 */
export const MATERIAL_OPTIONS_EP03: MaterialOption[] = [
  { id: "iron_powder", label: "鉄粉", inRecipe: true },
  { id: "sulfur", label: "硫黄", inRecipe: true },
  { id: "HCl", label: "塩酸 (HCl)", inRecipe: false },
  { id: "baking_soda", label: "重曹（炭酸水素Na）", inRecipe: false },
  { id: "Citric", label: "クエン酸", inRecipe: false },
  { id: "water", label: "蒸留水", inRecipe: false },
]

export const VERB_OPTIONS: VerbOption[] = [
  { id: "add", label: "入れる" },
  { id: "heat", label: "加熱する" },
  { id: "soak", label: "浸透させる" },
  { id: "filter", label: "濾過する" },
]

export const CONDITION_OPTIONS: Record<VerbId, ConditionOption[]> = {
  add: [
    { id: "add_light", verb: "add", label: "薄め" },
    { id: "add_standard", verb: "add", label: "標準" },
    { id: "add_strong", verb: "add", label: "濃いめ" },
  ],
  heat: [
    { id: "heat_cold", verb: "heat", label: "低温" },
    { id: "heat_warm", verb: "heat", label: "中温" },
    { id: "heat_hot", verb: "heat", label: "高温" },
  ],
  soak: [
    { id: "soak_quick", verb: "soak", label: "短時間" },
    { id: "soak_standard", verb: "soak", label: "標準時間" },
  ],
  filter: [
    { id: "filter_rough", verb: "filter", label: "急いで" },
    { id: "filter_careful", verb: "filter", label: "丁寧に" },
  ],
}

export const ALL_CONDITION_OPTIONS: ConditionOption[] = [
  ...CONDITION_OPTIONS.add,
  ...CONDITION_OPTIONS.heat,
  ...CONDITION_OPTIONS.soak,
  ...CONDITION_OPTIONS.filter,
]

export function verbOfOperation(operation: OperationId): VerbId {
  return ALL_CONDITION_OPTIONS.find((o) => o.id === operation)!.verb
}

/** 「手順を実行」を押した時点でまだ選ばれていない選択層 */
export type MissingSelection = "verb" | "material" | "condition"

/**
 * 実行に必要な選択のうち、最初に欠けているものを返す（すべて揃っていれば null）。
 * 判定順は画面の並び（操作 → 材料 → 条件）に合わせる。
 * 材料は動詞が「入れる」のときだけ必須。それ以外は自動で「追加しない」になる。
 */
export function getMissingSelection(
  verb: VerbId | null,
  material: MaterialId | null,
  operation: OperationId | null,
): MissingSelection | null {
  if (verb === null) return "verb"
  if (verb === "add" && material === null) return "material"
  if (operation === null) return "condition"
  return null
}

/** サマリー表示用の結合ラベル（例: 入れる（標準）） */
export function operationLabel(operation: OperationId): string {
  const cond = ALL_CONDITION_OPTIONS.find((o) => o.id === operation)!
  const verb = VERB_OPTIONS.find((v) => v.id === cond.verb)!
  return `${verb.label}（${cond.label}）`
}

/**
 * プレイヤーが選択した材料と操作（動詞＋条件）を recipeEngine.executeStep 用のパラメータへ変換する。
 * レシピ外材料や不要な材料の投入、操作・条件の誤りは不正解パラメータとして表現する。
 */
export function buildStepPlayerParams(
  step: RecipeStep,
  material: MaterialId,
  operation: OperationId,
): Record<string, string> {
  if (step.actionType === "add_reagent") {
    switch (operation) {
      case "add_standard": {
        // 正解の材料を「標準」で入れた場合は、その手順が指定する濃度になる
        // （Ep.1 蒸留水手順の "adjusted"、Ep.2 の "extracted" / "ph4-5" など手順固有の指定に対応）
        if (material === step.correctParams.reagent) {
          return { reagent: material, concentration: step.correctParams.concentration ?? "standard" }
        }
        const concentration = material === "water" ? "adjusted" : "standard"
        return { reagent: material, concentration }
      }
      case "add_strong":
        return { reagent: material, concentration: "strong" }
      case "add_light":
        return { reagent: material, concentration: "light" }
      default:
        return { reagent: material, operation }
    }
  }

  // heat / wait / filter ステップでは材料を追加しない（"none"）のが正解
  if (material !== "none") {
    return { unexpectedReagent: material, operation }
  }

  switch (operation) {
    case "heat_cold":
      return { temperature: "cold" }
    case "heat_warm":
      // 「中温」は文字通り warm を指す（Ep.3 の点火手順では正解が高温のため、
      // 手順指定に引きずられると中温まで正解になってしまう）
      return { temperature: "warm" }
    case "heat_hot":
      return { temperature: "hot" }
    case "soak_quick":
      return { duration: "quick" }
    case "soak_standard":
      return { duration: step.correctParams.duration ?? "standard" }
    case "filter_rough":
      return { filtration: "rough" }
    case "filter_careful":
      return { filtration: step.correctParams.filtration ?? "standard" }
    default:
      return { operation }
  }
}

/**
 * プレイヤーの選択を重大度に分類する。
 * - correct: 正解パラメータと一致
 * - minor: 正しい材料を「濃いめ」または「薄め」で入れただけの軽微な逸脱（濃度が1段ずれただけ）
 * - critical: 塩酸の使用、または正解条件でない高温加熱（危険なミス）。
 *   高温が正解の手順（Ep.3 の点火）では高温は correct になり得る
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
  if (isCorrect) return "correct"
  if (material === "HCl") return "critical"
  // 高温加熱が危険なのは、その手順の正解温度が高温でない場合に限る
  if (operation === "heat_hot" && step.correctParams.temperature !== "hot") return "critical"
  if (
    step.actionType === "add_reagent" &&
    (operation === "add_strong" || operation === "add_light") &&
    material === step.correctParams.reagent
  ) {
    return "minor"
  }
  return "major"
}

/** 内部のミス数に応じたフラスコ液体の色（画面に品質文字は出さない） */
export function getLiquidColorForMistakes(mistakeCount: number): number {
  if (mistakeCount <= 0) return 0x22c55e
  if (mistakeCount === 1) return 0x84cc16
  if (mistakeCount === 2) return 0xd97706
  return 0x991b1b
}
