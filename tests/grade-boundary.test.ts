import { describe, expect, it } from "vitest"
import { judgeRestoration } from "../src/lib/fateEngine"
import {
  buildStepPlayerParams,
  classifyStepChoice,
  type MaterialId,
  type OperationId,
} from "../src/lib/counterAlchemy"
import { RECIPE_EP01, createEmptyAttempt, executeStep } from "../src/lib/recipeEngine"
import { executeTreatment } from "../src/lib/treatmentEngine"

function runSteps(choices: Array<[MaterialId, OperationId]>) {
  let attempt = createEmptyAttempt()
  choices.forEach(([mat, op], idx) => {
    const step = RECIPE_EP01.steps[idx]
    const params = buildStepPlayerParams(step, mat, op)
    attempt = executeStep(RECIPE_EP01, attempt, params, classifyStepChoice(step, mat, op))
  })
  return attempt
}

const PERFECT_CHOICES: Array<[MaterialId, OperationId]> = [
  ["Phosphoric", "add_standard"],
  ["water", "add_standard"],
  ["none", "heat_warm"],
  ["none", "wait_standard"],
  ["none", "filter_standard"],
]

describe("グレード境界値（境界・境界+1・境界-1）", () => {
  // judgeRestoration の境界: PERFECT>=80, GOOD>=55, PARTIAL>=25
  it("80 の境界: 81=PERFECT, 80=PERFECT, 79=GOOD", () => {
    expect(judgeRestoration(81, false).grade).toBe("PERFECT")
    expect(judgeRestoration(80, false).grade).toBe("PERFECT")
    expect(judgeRestoration(79, false).grade).toBe("GOOD")
  })

  it("55 の境界: 56=GOOD, 55=GOOD, 54=PARTIAL", () => {
    expect(judgeRestoration(56, false).grade).toBe("GOOD")
    expect(judgeRestoration(55, false).grade).toBe("GOOD")
    expect(judgeRestoration(54, false).grade).toBe("PARTIAL")
  })

  it("25 の境界: 26=PARTIAL, 25=PARTIAL, 24=DAMAGED", () => {
    expect(judgeRestoration(26, false).grade).toBe("PARTIAL")
    expect(judgeRestoration(25, false).grade).toBe("PARTIAL")
    expect(judgeRestoration(24, false).grade).toBe("DAMAGED")
  })

  it("副産物ハザードはスコアに関係なく DAMAGED", () => {
    expect(judgeRestoration(100, true).grade).toBe("DAMAGED")
  })

  // 実プレイで到達可能なスコアのうち、各境界の内側・外側に最も近いもの
  it("到達可能スコア 85 (境界80の内側) = PERFECT / 70 (外側) = GOOD", () => {
    const s85 = runSteps([
      ["Phosphoric", "add_strong"],
      ...PERFECT_CHOICES.slice(1),
    ])
    expect(executeTreatment(s85, RECIPE_EP01).recipeResult.restorationScore).toBe(85)
    expect(executeTreatment(s85, RECIPE_EP01).fate.grade).toBe("PERFECT")

    const s70 = runSteps([
      ["Phosphoric", "add_strong"],
      ["water", "add_strong"],
      ...PERFECT_CHOICES.slice(2),
    ])
    expect(executeTreatment(s70, RECIPE_EP01).recipeResult.restorationScore).toBe(70)
    expect(executeTreatment(s70, RECIPE_EP01).fate.grade).toBe("GOOD")
  })

  it("到達可能スコア 30 (境界25の内側) = PARTIAL / 25 ちょうど = PARTIAL", () => {
    const s30 = runSteps([
      ["Citric", "add_standard"],
      ["water", "add_standard"],
      ["baking_soda", "heat_warm"],
      ["none", "wait_standard"],
      ["none", "filter_standard"],
    ])
    expect(executeTreatment(s30, RECIPE_EP01).recipeResult.restorationScore).toBe(30)
    expect(executeTreatment(s30, RECIPE_EP01).fate.grade).toBe("PARTIAL")

    const s25 = runSteps([
      ["Phosphoric", "add_strong"],
      ["water", "add_strong"],
      ["none", "heat_hot"],
      ["none", "wait_standard"],
      ["none", "filter_standard"],
    ])
    expect(executeTreatment(s25, RECIPE_EP01).recipeResult.restorationScore).toBe(25)
    expect(executeTreatment(s25, RECIPE_EP01).fate.grade).toBe("PARTIAL")
  })
})
