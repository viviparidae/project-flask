/**
 * recipeEngine.ts — レシピ定義・ステップ実行エンジン
 *
 * 新設計: レシピカードに材料・手順・「なぜこの手順か」を提示し、
 * プレイヤーは手順を順番に実行するだけ。
 * 配合・濃度・温度の数値選択は UI から外す。
 */

// ────────────────────────────────────────
// レシピ手順の型
// ────────────────────────────────────────
export type RecipeStep = {
  /** 手順ID（順序） */
  id: number
  /** 表示用ラベル（例: "リン酸を加える"） */
  label: string
  /** なぜこの手順なのか（1行） */
  reason: string
  /** 正解のアクション種別（将来拡張用） */
  actionType: 'add_reagent' | 'heat' | 'wait' | 'filter'
  /** 正解パラメータ（レシピ記載内容） */
  correctParams: {
    reagent?: string
    concentration?: string
    temperature?: string
    duration?: string
    filtration?: string
  }
}

// ────────────────────────────────────────
// レシピ定義
// ────────────────────────────────────────
export type Recipe = {
  id: string
  name: string
  compound: string
  /** レシピの来歴（前職・前世をにじませる一行、任意） */
  origin?: string
  /** 材料リスト（表示用） */
  ingredients: string[]
  /** 手順リスト（順序通り実行） */
  steps: RecipeStep[]
  /** 危険な組み合わせ（事故判定） */
  isDangerous: (attempt: RecipeAttempt) => boolean
}

// ────────────────────────────────────────
// プレイヤーの試行状態（簡易版）
// ────────────────────────────────────────
export type StepSeverity = 'correct' | 'minor' | 'major' | 'critical'

export type RecipeAttempt = {
  /** 現在の手順インデックス（0-based） */
  currentStepIndex: number
  /** 完了済み手順の記録 */
  completedSteps: {
    stepId: number
    /** プレイヤーが選んだアクション（正解なら正解パラメータ、ミスなら別の値） */
    playerParams: Record<string, string>
    isCorrect: boolean
    /** ミスの重大度（未指定なら正解='correct'、ミス='major' として扱う） */
    severity?: StepSeverity
  }[]
  /** ミスした手順の数 */
  mistakeCount: number
}

// ────────────────────────────────────────
// 実行結果
// ────────────────────────────────────────
export type RecipeResult = {
  isComplete: boolean
  isAccident: boolean
  /** 品質段階: 'perfect' | 'good' | 'partial' | 'failed' */
  qualityTier: 'perfect' | 'good' | 'partial' | 'failed'
  /** 重大度で重み付けした修復スコア（0〜100） */
  restorationScore?: number
  /** 完了済み手順数 / 全手順数 */
  progress: { completed: number; total: number }
  /** ミスの詳細 */
  mistakes: { stepId: number; expected: string; actual: string; playerParams: Record<string, string> }[]
}

// ────────────────────────────────────────
// エピソード1 レシピ定義
// ────────────────────────────────────────
export const RECIPE_EP01: Recipe = {
  id: 'ep01-sword-restoration',
  name: '古剣 腐食除去処置',
  compound: 'リン酸洗浄液（pH 2〜3、温度 35〜45℃）',
  origin: '来歴：前の仕事先の工場で、配管の水垢落としに使っていた手順の応用',
  ingredients: [
    'リン酸 (H₃PO₄) — 標準濃度',
    '蒸留水 — 希釈用',
    '古剣（対象）',
    '耐熱ガラス容器',
    '濾過紙・漏斗',
  ],
  steps: [
    {
      id: 0,
      label: 'リン酸を標準濃度で準備する',
      reason: '塩化物錆に有効で、金属母材を傷めない濃度が標準濃度だから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'Phosphoric', concentration: 'standard' },
    },
    {
      id: 1,
      label: '蒸留水で希釈してpH 2〜3に調整する',
      reason: '強すぎると鉄を侵食し、弱すぎると錆が落ちないから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'water', concentration: 'adjusted' },
    },
    {
      id: 2,
      label: '中温（35〜45℃）で加温する',
      reason: '反応速度と安全性のバランスが取れる適温だから',
      actionType: 'heat',
      correctParams: { temperature: 'warm' },
    },
    {
      id: 3,
      label: '標準時間浸透させる',
      reason: '深部の塩化物錆まで届くには十分な時間が必要だから',
      actionType: 'wait',
      correctParams: { duration: 'standard' },
    },
    {
      id: 4,
      label: '丁寧に濾過して完成',
      reason: '不純物を取り除き、純度の高い洗浄液に仕上げるため',
      actionType: 'filter',
      correctParams: { filtration: 'standard' },
    },
  ],
  // 旧設計の危険条件（HCl + 濃め + 高温）をレシピ逸脱時の事故として残す
  isDangerous: (attempt) => false, // 新設計では手順実行なので事故判定は手順ミスで代替
}

// ────────────────────────────────────────
// エピソード2 レシピ定義（ナーラの染料調合）
// ────────────────────────────────────────
export const RECIPE_EP02: Recipe = {
  id: 'ep02-dye-mordant',
  name: '植物染料 媒染定着処理',
  compound: 'ベニバナ赤色素＋明礬媒染（pH 4〜5、温度 60〜70℃）',
  origin: '来歴：前の仕事先では、染色排水の色を「落とす」側だった——今は、色を「付ける」側か',
  ingredients: [
    'ベニバナ（紅花）色素抽出液',
    '明礬（ミョウバン）媒染剤',
    '酢酸緩衝液 — pH調整用',
    '絹布（対象）',
    '温度計付き加熱鍋',
  ],
  steps: [
    {
      id: 0,
      label: '色素抽出液を準備する',
      reason: 'ベニバナの赤色素（カルタミン）は水溶性で熱に弱いから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'safflower', concentration: 'extracted' },
    },
    {
      id: 1,
      label: '酢酸緩衝液でpH 4〜5に調整する',
      reason: '酸性側で色素が安定し、媒染反応が均一に進むから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'acetate_buffer', concentration: 'ph4-5' },
    },
    {
      id: 2,
      label: '明礬媒染剤を加える',
      reason: 'アルミニウムイオンが色素とキレート錯体を形成し、繊維に定着させるから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'alum', concentration: 'standard' },
    },
    {
      id: 3,
      label: '中温（60〜70℃）で加熱媒染する',
      reason: '媒染反応に必要な温度だが、沸騰させると色素が分解するから',
      actionType: 'heat',
      correctParams: { temperature: 'warm' },
    },
    {
      id: 4,
      label: '布を浸して冷却・水洗いして完成',
      reason: '冷却で錯体が安定し、未反応の媒染剤を除去するため',
      actionType: 'filter',
      correctParams: { filtration: 'rinse' },
    },
  ],
  isDangerous: (attempt) => false,
}

// ────────────────────────────────────────
// エピソード3 レシピ定義（化合：鉄と硫黄）
// ────────────────────────────────────────
export const RECIPE_EP03: Recipe = {
  id: 'ep03-iron-sulfur-combination',
  name: '鉄と硫黄の化合',
  compound: '粉末同士の化合反応（Fe ＋ S → FeS）',
  origin: '来歴：前の仕事先の新人研修で、最初に見せられた実験――粉が、別の物質になる瞬間。',
  ingredients: [
    '鉄粉',
    '硫黄',
    '耐熱容器',
    '磁石 — 反応前後の確認用',
  ],
  steps: [
    {
      id: 0,
      label: '鉄粉を量り取る',
      reason: '化合させる鉄の量が、すべての基準になるから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'iron_powder', concentration: 'standard' },
    },
    {
      id: 1,
      label: '硫黄を加える',
      reason: '硫黄が不足すれば鉄が残り、多すぎれば燃え残るから',
      actionType: 'add_reagent',
      correctParams: { reagent: 'sulfur', concentration: 'standard' },
    },
    {
      id: 2,
      label: 'よく混ぜ合わせ、硫黄を鉄粉全体に行き渡らせる',
      reason: '粉同士が触れ合っていないところでは、反応が進まないから',
      actionType: 'wait',
      correctParams: { duration: 'standard' },
    },
    {
      id: 3,
      label: '強火で一点を熱し、点火する。反応は熱を放ちながら自ら進む',
      reason: '化合の引き金には強い熱が要るが、点火すれば反応熱で自ら進むから',
      actionType: 'heat',
      correctParams: { temperature: 'hot' },
    },
    {
      id: 4,
      label: '反応が行き渡るのを待ち、冷めてから黒い塊を取り出す',
      reason: '熱が全体に回るまで待たないと、未反応の粉が残るから',
      actionType: 'wait',
      correctParams: { duration: 'standard' },
    },
  ],
  isDangerous: (attempt) => false,
}

// ────────────────────────────────────────
// レシピブック
// ────────────────────────────────────────
export type RecipeBook = {
  episode: string
  recipes: Recipe[]
}

export const RECIPE_BOOK_EP01: RecipeBook = {
  episode: 'ep01',
  recipes: [RECIPE_EP01],
}

export const RECIPE_BOOK_DAY1: RecipeBook = {
  episode: 'day1',
  recipes: [RECIPE_EP01, RECIPE_EP02, RECIPE_EP03],
}

// ────────────────────────────────────────
// 互換性のための旧型定義（段階的移行用）
// ────────────────────────────────────────
export type AcidChoice = 'HCl' | 'Citric' | 'Phosphoric'
export type AcidQuantity = 'small' | 'medium' | 'large'
export type ConcChoice = 'light' | 'standard' | 'strong'
export type ConcQuantity = 'low' | 'medium' | 'high'
export type TempChoice = 'cold' | 'warm' | 'hot'
export type TempQuantity = 'low' | 'medium' | 'high'
export type ProcChoice = 'quick' | 'standard'
export type ProcQuantity = 'basic' | 'advanced'

// 旧 RecipeAttempt（互換用）
export type LegacyRecipeAttempt = {
  acid: AcidChoice
  acidQty: AcidQuantity
  concentration: ConcChoice
  concentrationQty: ConcQuantity
  temperature: TempChoice
  temperatureQty: TempQuantity
  procedure: ProcChoice
  procedureQty: ProcQuantity
  reaction: ProcChoice
  filtration: ProcChoice
}

// 旧 MatchDetail（互換用）
export type MatchDetail = {
  acid: boolean
  concentration: boolean
  temperature: boolean
  procedure: boolean
  reaction: boolean
  filtration: boolean
}

// 旧 RecipeResult（互換用）
export type LegacyRecipeResult = {
  isAccident: boolean
  matchScore: number
  detail: MatchDetail
  grade: 'PERFECT' | 'GOOD' | 'PARTIAL' | 'FAIL' | 'ACCIDENT'
}

// ────────────────────────────────────────
// 表示用ラベル（互換用）
// ────────────────────────────────────────
export const ACID_LABELS: Record<AcidChoice, { short: string; long: string; note: string }> = {
  HCl: { short: '塩酸', long: '塩酸 (HCl)', note: '強力・速効。塩化物錆には悪作用の危険あり' },
  Citric: { short: 'クエン酸', long: 'クエン酸', note: '穏やか・安全。高温・高濃度でないと効果薄' },
  Phosphoric: { short: 'リン酸', long: 'リン酸 (H₃PO₄)', note: '塩化物錆に有効。副産物が少なく扱いやすい' },
}

export const CONC_LABELS: Record<ConcChoice, { short: string; note: string }> = {
  light: { short: '薄め', note: '安全だが効果が弱い' },
  standard: { short: '標準', note: 'バランスが良い' },
  strong: { short: '濃め', note: '効果は高いが侵食リスクあり' },
}

export const TEMP_LABELS: Record<TempChoice, { short: string; note: string }> = {
  cold: { short: '低温', note: '反応が遅い。深部の錆に届きにくい' },
  warm: { short: '中温', note: '適温。反応速度と安全性のバランス良' },
  hot: { short: '高温', note: '反応が速いが金属へのダメージ増加' },
}

export const PROC_LABELS: Record<ProcChoice, { short: string; note: string }> = {
  quick: { short: '短時間処置', note: '表面の錆のみ除去。深部に届かない可能性' },
  standard: { short: '標準処置', note: '十分な浸透時間。深部の錆まで対処可能' },
}

// ────────────────────────────────────────
// 空の試行状態作成（新設計）
// ────────────────────────────────────────
export function createEmptyAttempt(): RecipeAttempt {
  return {
    currentStepIndex: 0,
    completedSteps: [],
    mistakeCount: 0,
  }
}

// ────────────────────────────────────────
// 手順実行
// ────────────────────────────────────────
export function executeStep(
  recipe: Recipe,
  attempt: RecipeAttempt,
  playerParams: Record<string, string>,
  severity?: StepSeverity
): RecipeAttempt {
  const currentStep = recipe.steps[attempt.currentStepIndex]
  if (!currentStep) return attempt // 完了済み

  // 正解判定：プレイヤーの選択が正解パラメータと一致するか
  const isCorrect = Object.entries(currentStep.correctParams).every(
    ([key, expected]) => playerParams[key] === expected
  )

  const newAttempt: RecipeAttempt = {
    currentStepIndex: attempt.currentStepIndex + 1,
    completedSteps: [
      ...attempt.completedSteps,
      {
        stepId: currentStep.id,
        playerParams,
        isCorrect,
        severity: severity ?? (isCorrect ? 'correct' : 'major'),
      },
    ],
    mistakeCount: attempt.mistakeCount + (isCorrect ? 0 : 1),
  }

  return newAttempt
}

// ────────────────────────────────────────
// 完了判定・品質評価
// ────────────────────────────────────────
export function evaluateRecipe(recipe: Recipe, attempt: RecipeAttempt): RecipeResult {
  const totalSteps = recipe.steps.length
  const completed = attempt.completedSteps.length
  const mistakes = attempt.completedSteps.filter((s) => !s.isCorrect)

  // 重大度で重み付けした修復スコア（ミス件数ではなく内容で減点する）
  const SEVERITY_PENALTY: Record<StepSeverity, number> = {
    correct: 0,
    minor: 15,
    major: 35,
    critical: 45,
  }
  let penalty = 0
  for (const s of attempt.completedSteps) {
    if (s.isCorrect) continue
    penalty += SEVERITY_PENALTY[s.severity ?? 'major']
  }
  const restorationScore = Math.max(0, 100 - penalty)

  // judgeRestoration と同じ帯でスコアから品質段階を決める
  let qualityTier: RecipeResult['qualityTier'] = 'perfect'
  if (restorationScore >= 80) {
    qualityTier = 'perfect'
  } else if (restorationScore >= 55) {
    qualityTier = 'good'
  } else if (restorationScore >= 25) {
    qualityTier = 'partial'
  } else {
    qualityTier = 'failed'
  }

  const mistakeDetails = mistakes.map((m) => {
    const step = recipe.steps.find((s) => s.id === m.stepId)
    const expected = step ? JSON.stringify(step.correctParams) : 'unknown'
    return { stepId: m.stepId, expected, actual: JSON.stringify(m.playerParams), playerParams: m.playerParams }
  })

  return {
    isComplete: completed >= totalSteps,
    isAccident: false, // 新設計では事故は品質段階で表現
    qualityTier,
    restorationScore,
    progress: { completed, total: totalSteps },
    mistakes: mistakeDetails,
  }
}

// ────────────────────────────────────────
// 依頼カード情報（互換用）
// ────────────────────────────────────────
export const REQUEST_CARD = {
  name: RECIPE_EP01.name,
  compound: RECIPE_EP01.compound,
  hints: [
    '港町で長年保管 → 塩分による塩化物錆を含む',
    '塩化物錆に塩酸（HCl）を使うと錆が悪化する恐れ',
    '高炭素鋼は過熱に敏感 → 高温は避けたい',
    '深部の錆には標準時間の処置が必要',
  ],
}