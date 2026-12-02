import Phaser from 'phaser'
import { GameState } from '../state/GameState'
import {
  RECIPE_EP01,
  type Recipe,
  type RecipeAttempt,
  createEmptyAttempt,
  executeStep,
} from '../../lib/recipeEngine'
import { executeTreatment, type TreatmentResult } from '../../lib/treatmentEngine'
import {
  ep01Story,
  type DialogueNode,
  getPostDeliveryNodes,
  getInitialPostDeliveryNodeId,
  getRevisitNodes,
  initialDialogueState,
} from '../../lib/dialogueEngine'
import {
  MATERIAL_OPTIONS,
  OPERATION_OPTIONS,
  buildStepPlayerParams,
  getLiquidColorForMistakes,
  type MaterialId,
  type OperationId,
} from '../../lib/counterAlchemy'

// ────────────────────────────────────────
// カウンター画面のフェーズ
// ────────────────────────────────────────
type CounterPhase =
  | 'dialogue'       // 依頼人との会話
  | 'recipe'         // レシピ表示・手順実行
  | 'postDelivery'   // 納品後の反応会話

const MOOD_COLOR: Record<string, string> = {
  neutral: '#7a8a9a',
  sad: '#7090b8',
  tense: '#f87171',
  hopeful: '#65e6ad',
  analytical: '#8bcfef',
  angry: '#f87171',
  grateful: '#4ade80',
  disappointed: '#facc15',
}

/** カウンター画面 — VA-11 Hall-A 風：会話と調合を同じ画面で完結 */
export class CounterScene extends Phaser.Scene {
  // ステート
  private state!: GameState
  private phase: CounterPhase = 'dialogue'
  private dialogueState = { ...initialDialogueState }
  private postDeliveryNodes: Record<string, DialogueNode> = {}
  private currentOutcomeGrade: string = ''
  private revisitShown = false
  private revisitHasGald = true
  private recipe: Recipe = RECIPE_EP01
  private attempt: RecipeAttempt = createEmptyAttempt()
  private treatmentResult!: TreatmentResult
  private isTyping = false
  private selectedMaterial: MaterialId | null = null
  private selectedOperation: OperationId | null = null
  private isExecutingStep = false

  // UI 参照
  private bgImage!: Phaser.GameObjects.Image
  private characterContainer!: Phaser.GameObjects.Container
  private wallNotes!: Phaser.GameObjects.Container
  private charImage!: Phaser.GameObjects.Image
  private counterStrip!: Phaser.GameObjects.Image
  private galdArrived = false
  private speakerNameText!: Phaser.GameObjects.Text
  private messageText!: Phaser.GameObjects.Text
  private messageWindow!: Phaser.GameObjects.Graphics
  private nextButton!: Phaser.GameObjects.Container
  private nextButtonText!: Phaser.GameObjects.Text

  // レシピ・調合 UI
  private recipePanel!: Phaser.GameObjects.Container
  private reactorPanel!: Phaser.GameObjects.Container
  private vesselContainer!: Phaser.GameObjects.Container
  private liquidGraphics!: Phaser.GameObjects.Graphics
  private stepTitleText!: Phaser.GameObjects.Text
  private selectionSummaryText!: Phaser.GameObjects.Text
  private materialButtons = new Map<MaterialId, { draw: (selected: boolean, hover: boolean) => void }>()
  private operationButtons = new Map<OperationId, { draw: (selected: boolean, hover: boolean) => void }>()
  private executeButton!: Phaser.GameObjects.Container
  private resetButton!: Phaser.GameObjects.Container
  private bubbles: { x: number; y: number; r: number; speed: number; alpha: number }[] = []
  private bubbleTimer?: Phaser.Time.TimerEvent

  constructor() {
    super({ key: 'CounterScene' })
  }

  init(data: { gameState: GameState }) {
    this.state = data.gameState || (this.game.registry.get('gameState') as GameState)
    // 初期化
    this.phase = 'dialogue'
    this.dialogueState = { ...initialDialogueState }
    this.attempt = createEmptyAttempt()
    this.postDeliveryNodes = {}
    this.currentOutcomeGrade = ''
    this.revisitShown = false
    this.revisitHasGald = true
    this.selectedMaterial = null
    this.selectedOperation = null
    this.isExecutingStep = false
  }

  create() {
    const { width, height } = this.scale
    const safeT = this.state?.safeArea?.top ?? 0
    const safeB = this.state?.safeArea?.bottom ?? 0
    const safeL = this.state?.safeArea?.left ?? 0
    const safeR = this.state?.safeArea?.right ?? 0

    // 背景（ドット絵アセット、PCエンジン512色に量子化済み）
    this.textures.get('bg-tent').setFilter(Phaser.Textures.FilterMode.NEAREST)
    this.textures.get('char-gard').setFilter(Phaser.Textures.FilterMode.NEAREST)
    this.bgImage = this.add.image(0, 0, 'bg-tent').setOrigin(0, 0)
    this.bgImage.setDisplaySize(width, height)

    // 壁の貼り紙（解いた問題のレシピカード＋次の問題用の空白紙。納品後にフェードイン）
    this.wallNotes = this.add.container(0, 0)
    const paperW = 92
    const paperH = 118
    const paper1X = safeL + 84
    const paper1Y = safeT + 168
    const paper1 = this.add.graphics()
    paper1.fillStyle(0xe9dfc8, 1)
    paper1.fillRect(paper1X, paper1Y, paperW, paperH)
    paper1.lineStyle(1, 0x8a7a5c, 0.8)
    paper1.strokeRect(paper1X, paper1Y, paperW, paperH)
    paper1.fillStyle(0xb0402f, 1)
    paper1.fillCircle(paper1X + paperW / 2, paper1Y + 7, 4)
    paper1.lineStyle(1, 0x9a8a70, 0.9)
    for (let i = 0; i < 4; i++) {
      const lineY = paper1Y + 48 + i * 16
      paper1.beginPath()
      paper1.moveTo(paper1X + 10, lineY)
      paper1.lineTo(paper1X + paperW - 10 - (i % 2) * 14, lineY)
      paper1.strokePath()
    }
    const paper1Title = this.add.text(paper1X + paperW / 2, paper1Y + 16, '古剣の錆落とし', {
      fontSize: '11px',
      color: '#5a4a38',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5, 0)
    const paper2X = paper1X + paperW + 16
    const paper2Y = paper1Y + 14
    const paper2 = this.add.graphics()
    paper2.fillStyle(0xdfd4ba, 1)
    paper2.fillRect(0, 0, paperW, paperH)
    paper2.lineStyle(1, 0x8a7a5c, 0.8)
    paper2.strokeRect(0, 0, paperW, paperH)
    paper2.fillStyle(0xb0402f, 1)
    paper2.fillCircle(paperW / 2, 7, 4)
    paper2.setPosition(paper2X, paper2Y)
    paper2.setRotation(-0.04)
    this.wallNotes.add([paper1, paper1Title, paper2])
    this.wallNotes.setAlpha(0)
    this.wallNotes.setVisible(false)

    // キャラクター表示（ガルド立ち絵＋カウンター前面ストリップで腰を隠す）
    this.galdArrived = false
    this.characterContainer = this.add.container(0, 0)
    this.charImage = this.add.image(width * 0.6, 640, 'char-gard').setOrigin(0.5, 1)
    this.charImage.setDisplaySize(470, 470)
    this.charImage.setVisible(false)
    this.counterStrip = this.add.image(0, 640, 'bg-tent').setOrigin(0, 0)
    this.counterStrip.setCrop(0, 320, 640, 40)
    this.counterStrip.setDisplaySize(width, 80)
    this.characterContainer.add([this.charImage, this.counterStrip])

    // テキストウィンドウ（文字の読みやすさ用、半透明の暗色パネル）
    this.messageWindow = this.add.graphics()
    const winX = safeL + 56
    const winY = height - safeB - 256
    const winW = width - safeL - safeR - 112
    const winH = height - safeB - 14 - winY
    this.messageWindow.fillStyle(0x0b0b16, 0.82)
    this.messageWindow.fillRoundedRect(winX, winY, winW, winH, 12)
    this.messageWindow.lineStyle(1, 0xffffff, 0.18)
    this.messageWindow.strokeRoundedRect(winX, winY, winW, winH, 12)

    // 発言者名
    this.speakerNameText = this.add.text(safeL + 76, height - safeB - 244, '', {
      fontSize: '26px',
      color: '#c49060',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0, 0)

    // メッセージウィンドウ（下部、VA-11 風・左揃えで1文字ずつ表示）
    const windowY = height - safeB - 210
    const msgX = safeL + 76
    const msgWidth = width - safeL - safeR - 152
    this.messageText = this.add.text(msgX, windowY, '', {
      fontSize: '24px',
      color: '#e0e0e0',
      fontFamily: 'system-ui, sans-serif',
      lineSpacing: 4,
      wordWrap: { width: msgWidth },
      align: 'left',
    }).setOrigin(0, 0)

    // 次へボタン（右下、VA-11 風の小さめボタン）
    this.nextButton = this.createNextButton()
    this.positionNextButton()

    // レシピパネル（初期非表示）
    this.createRecipePanel()

    // リアクターパネル（初期非表示）
    this.createReactorPanel()

    // 最初の会話を表示
    this.showCurrentDialogueNode()

    // リサイズ対応
    this.scale.on('resize', this.onResize, this)

    // クリック/タップで次へ
    this.input.on('pointerdown', this.handlePointerDown, this)

    // キーボードショートカット
    this.input.keyboard?.on('keydown-SPACE', () => this.handlePointerDown())
    this.input.keyboard?.on('keydown-ENTER', () => this.handlePointerDown())
  }

  // ────────────────────────────────────────
  // 背景描画（カウンター風：暗いバーの雰囲気）
  // ────────────────────────────────────────

  // ────────────────────────────────────────
  // 次へボタン（VA-11 風：小さめ、右下）
  // ────────────────────────────────────────
  private createNextButton(): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0)

    const bg = this.add.graphics()
    bg.fillStyle(0x2d6a4f, 0.9)
    bg.fillRoundedRect(-70, -22, 140, 44, 10)
    bg.lineStyle(1.5, 0x4ade80, 0.5)
    bg.strokeRoundedRect(-70, -22, 140, 44, 10)

    this.nextButtonText = this.add.text(0, 0, '次へ', {
      fontSize: '17px',
      color: '#ffffff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5)

    container.add([bg, this.nextButtonText])
    container.setSize(140, 44)

    const hitArea = new Phaser.Geom.Rectangle(-70, -22, 140, 44)
    container.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains)
      .on('pointerdown', () => {
        container.setAlpha(0.7)
      })
      .on('pointerup', () => {
        container.setAlpha(1)
      })
      .on('pointerout', () => {
        container.setAlpha(1)
      })

    return container
  }

  private positionNextButton() {
    const { width, height } = this.scale
    const safeB = this.state?.safeArea?.bottom ?? 0
    const safeR = this.state?.safeArea?.right ?? 0
    // テキストウィンドウの右下の内側に収める (ウィンドウ右端 -56, 下端 -14 が基準)
    this.nextButton.setPosition(width - safeR - 142, height - safeB - 48)
  }

  // ────────────────────────────────────────
  // レシピパネル（右側、材料と手順のみ表示）
  // ────────────────────────────────────────
  private createRecipePanel() {
    const { width, height } = this.scale
    const safeR = this.state?.safeArea?.right ?? 0
    const safeT = this.state?.safeArea?.top ?? 0

    const panelW = 340
    const panelX = width - safeR - panelW - 16
    const panelY = safeT + 20
    const panelH = height - safeT - 20 - 160 // ボタン分を空ける

    this.recipePanel = this.add.container(panelX, panelY)
    this.recipePanel.setVisible(false)

    const bg = this.add.graphics()
    bg.fillStyle(0x0d0a1a, 0.95)
    bg.fillRoundedRect(0, 0, panelW, panelH, 12)
    bg.lineStyle(1.5, 0x3a2d4a, 0.8)
    bg.strokeRoundedRect(0, 0, panelW, panelH, 12)
    this.recipePanel.add(bg)

    // ヘッダー
    const headerBg = this.add.graphics()
    headerBg.fillStyle(0x1a1030, 0.9)
    headerBg.fillRoundedRect(0, 0, panelW, 40, { tl: 12, tr: 12, bl: 0, br: 0 })
    this.recipePanel.add(headerBg)

    const headerText = this.add.text(panelW / 2, 20, 'RECIPE', {
      fontSize: '16px',
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5)
    this.recipePanel.add(headerText)

    // レシピ名
    const nameText = this.add.text(16, 52, this.recipe.name, {
      fontSize: '14px',
      color: '#ffd700',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      wordWrap: { width: panelW - 32 },
    })
    this.recipePanel.add(nameText)

    // 目標化合物
    const compoundText = this.add.text(16, 78, this.recipe.compound, {
      fontSize: '11px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'italic',
      wordWrap: { width: panelW - 32 },
    })
    this.recipePanel.add(compoundText)

    // 来歴（前職の記憶をにじませる一行）
    if (this.recipe.origin) {
      const originText = this.add.text(16, 100, this.recipe.origin, {
        fontSize: '11px',
        color: '#a08b62',
        fontFamily: 'system-ui, sans-serif',
        fontStyle: 'italic',
        // 日本語は空白で折り返せないため advanced wrap でパネル幅に収める
        wordWrap: { width: panelW - 32, useAdvancedWrap: true },
      })
      this.recipePanel.add(originText)
    }

    // 区切り
    let curY = 140
    const sep1 = this.add.graphics()
    sep1.lineStyle(1, 0x3a2d4a, 0.6)
    sep1.beginPath()
    sep1.moveTo(16, curY)
    sep1.lineTo(panelW - 16, curY)
    sep1.strokePath()
    this.recipePanel.add(sep1)
    curY += 10

    // 材料
    const ingredientsTitle = this.add.text(16, curY, 'INGREDIENTS', {
      fontSize: '12px',
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.recipePanel.add(ingredientsTitle)
    curY += 22

    this.recipe.ingredients.forEach((ingredient) => {
      const ingText = this.add.text(24, curY, '▸ ' + ingredient, {
        fontSize: '12px',
        color: '#cbd5e1',
        fontFamily: 'system-ui, sans-serif',
        wordWrap: { width: panelW - 48 },
      })
      this.recipePanel.add(ingText)
      curY += 22
    })

    // 区切り
    curY += 6
    const sep2 = this.add.graphics()
    sep2.lineStyle(1, 0x3a2d4a, 0.6)
    sep2.beginPath()
    sep2.moveTo(16, curY)
    sep2.lineTo(panelW - 16, curY)
    sep2.strokePath()
    this.recipePanel.add(sep2)
    curY += 10

    // 手順（理由なし、ラベルのみ）
    const stepsTitle = this.add.text(16, curY, 'PROCEDURE', {
      fontSize: '12px',
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.recipePanel.add(stepsTitle)
    curY += 22

    this.recipe.steps.forEach((step, idx) => {
      const isCurrent = idx === this.attempt.currentStepIndex
      const isCompleted = idx < this.attempt.currentStepIndex
      const stepColor = isCurrent ? '#65e6ad' : isCompleted ? '#86efac' : '#cbd5e1'
      const prefix = isCurrent ? '▶ ' : isCompleted ? '✓ ' : '  '

      const stepText = this.add.text(24, curY, `${prefix}${idx + 1}. ${step.label}`, {
        fontSize: '12px',
        color: stepColor,
        fontFamily: 'system-ui, sans-serif',
        fontStyle: isCurrent ? 'bold' : 'normal',
        wordWrap: { width: panelW - 48 },
      })
      this.recipePanel.add(stepText)
      curY += 22
    })
  }

  // ────────────────────────────────────────
  // リアクターパネル（中央、フラスク・液体アニメーション）
  // ────────────────────────────────────────
  private createReactorPanel() {
    const { width, height } = this.scale
    const safeT = this.state?.safeArea?.top ?? 0
    const safeB = this.state?.safeArea?.bottom ?? 0
    const safeL = this.state?.safeArea?.left ?? 0
    const safeR = this.state?.safeArea?.right ?? 0

    const panelW = width - safeL - safeR - 380 // レシピパネル分を引く
    const panelX = safeL + 16
    const panelY = safeT + 20
    const panelH = height - safeT - safeB - 80

    this.reactorPanel = this.add.container(panelX, panelY)
    this.reactorPanel.setVisible(false)

    // パネル枠
    const bg = this.add.graphics()
    bg.fillStyle(0x0f0a1a, 0.95)
    bg.fillRoundedRect(0, 0, panelW, panelH, 12)
    bg.lineStyle(1.5, 0x2d2040, 0.8)
    bg.strokeRoundedRect(0, 0, panelW, panelH, 12)
    this.reactorPanel.add(bg)

    // ヘッダー
    const headerBg = this.add.graphics()
    headerBg.fillStyle(0x1a1030, 0.9)
    headerBg.fillRoundedRect(0, 0, panelW, 40, { tl: 12, tr: 12, bl: 0, br: 0 })
    this.reactorPanel.add(headerBg)

    const headerText = this.add.text(panelW / 2, 20, 'REACTOR', {
      fontSize: '16px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5)
    this.reactorPanel.add(headerText)

    // 現在の手順表示
    const stepAreaY = 52
    const stepAreaH = 56
    const stepBg = this.add.graphics()
    stepBg.fillStyle(0x151028, 0.9)
    stepBg.fillRoundedRect(16, stepAreaY, panelW - 32, stepAreaH, 10)
    stepBg.lineStyle(1, 0x3a2d4a, 0.5)
    stepBg.strokeRoundedRect(16, stepAreaY, panelW - 32, stepAreaH, 10)
    this.reactorPanel.add(stepBg)

    this.stepTitleText = this.add.text(panelW / 2, stepAreaY + stepAreaH / 2, '', {
      fontSize: '17px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: panelW - 64 },
    }).setOrigin(0.5)
    this.reactorPanel.add(this.stepTitleText)

    // 材料・操作選択エリア（左右に配置、中央にフラスコ）
    const choiceTopY = stepAreaY + stepAreaH + 14
    const colW = 260
    const rowH = 38
    const rowGap = 6

    this.materialButtons.clear()
    this.operationButtons.clear()

    const matTitle = this.add.text(20, choiceTopY, 'MATERIAL', {
      fontSize: '12px',
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.reactorPanel.add(matTitle)

    MATERIAL_OPTIONS.forEach((opt, idx) => {
      const btnY = choiceTopY + 20 + idx * (rowH + rowGap)
      const { container, draw } = this.createChoiceButton(20, btnY, colW, rowH, opt.label, 0xff6ec7, () => {
        if (this.isExecutingStep || this.attempt.currentStepIndex >= this.recipe.steps.length) return
        this.selectedMaterial = opt.id
        this.refreshChoiceButtons()
        this.updateActionButton()
      })
      this.reactorPanel.add(container)
      this.materialButtons.set(opt.id, { draw })
    })

    const opTitle = this.add.text(panelW - 20 - colW, choiceTopY, 'OPERATION', {
      fontSize: '12px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.reactorPanel.add(opTitle)

    OPERATION_OPTIONS.forEach((opt, idx) => {
      const btnY = choiceTopY + 20 + idx * (rowH + rowGap)
      const { container, draw } = this.createChoiceButton(panelW - 20 - colW, btnY, colW, rowH, opt.label, 0x6effff, () => {
        if (this.isExecutingStep || this.attempt.currentStepIndex >= this.recipe.steps.length) return
        this.selectedOperation = opt.id
        this.refreshChoiceButtons()
        this.updateActionButton()
      })
      this.reactorPanel.add(container)
      this.operationButtons.set(opt.id, { draw })
    })

    // フラスコ / シェイカー（中央）
    const vesselW = 110
    const vesselH = 170
    const centerX = panelW / 2
    const centerY = choiceTopY + 112

    this.vesselContainer = this.add.container(centerX, centerY)
    this.reactorPanel.add(this.vesselContainer)

    // フラスコ外枠
    const glass = this.add.graphics()
    glass.fillStyle(0xffffff, 0.03)
    glass.fillRoundedRect(-vesselW / 2, -vesselH / 2, vesselW, vesselH, 14)
    glass.lineStyle(2, 0x6effff, 0.3)
    glass.strokeRoundedRect(-vesselW / 2, -vesselH / 2, vesselW, vesselH, 14)

    // ガラスハイライト
    glass.lineStyle(1.5, 0xffffff, 0.15)
    glass.beginPath()
    glass.moveTo(-vesselW / 2 + 8, -vesselH / 2 + 16)
    glass.lineTo(-vesselW / 2 + 8, vesselH / 2 - 16)
    glass.strokePath()

    // 栓
    glass.fillStyle(0x2d2040, 1)
    glass.fillRoundedRect(-20, -vesselH / 2 - 10, 40, 12, 5)
    glass.lineStyle(1, 0x6effff, 0.4)
    glass.strokeRoundedRect(-20, -vesselH / 2 - 10, 40, 12, 5)
    this.vesselContainer.add(glass)

    // 液体グラフィックス
    this.liquidGraphics = this.add.graphics()
    this.vesselContainer.add(this.liquidGraphics)

    // 選択中サマリー（中央フラスコ下）
    this.selectionSummaryText = this.add.text(centerX, centerY + vesselH / 2 + 22, '', {
      fontSize: '12px',
      color: '#cbd5e1',
      fontFamily: 'system-ui, sans-serif',
      align: 'center',
      lineSpacing: 6,
      wordWrap: { width: 260 },
    }).setOrigin(0.5, 0)
    this.reactorPanel.add(this.selectionSummaryText)

    // 下部アクションボタン
    const btnY = panelH - 60
    this.resetButton = this.createActionButton(20, btnY, 130, 44, 'RESET', '#641b1b', () => this.resetTreatment())
    this.reactorPanel.add(this.resetButton)

    this.executeButton = this.createActionButton(panelW - 20 - 260, btnY, 260, 44, 'EXECUTE STEP', '#059669', () => this.executeNextStep())
    this.reactorPanel.add(this.executeButton)
  }

  private createChoiceButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    accentColor: number,
    onClick: () => void,
  ): { container: Phaser.GameObjects.Container; draw: (selected: boolean, hover: boolean) => void } {
    const container = this.add.container(x, y)
    const bg = this.add.graphics()
    let isSelected = false

    const draw = (selected: boolean, hover: boolean) => {
      isSelected = selected
      bg.clear()
      bg.fillStyle(selected ? 0x261a45 : 0x151028, hover ? 0.98 : 0.9)
      bg.fillRoundedRect(0, 0, w, h, 8)
      bg.lineStyle(
        selected ? 2 : 1,
        selected ? accentColor : hover ? 0x94a3b8 : 0x3a2d4a,
        selected ? 0.95 : 0.7,
      )
      bg.strokeRoundedRect(0, 0, w, h, 8)
    }
    draw(false, false)
    container.add(bg)

    const text = this.add.text(12, h / 2, label, {
      fontSize: '13px',
      color: '#e2e8f0',
      fontFamily: 'system-ui, sans-serif',
    }).setOrigin(0, 0.5)
    container.add(text)

    container.setSize(w, h)
    const hit = new Phaser.Geom.Rectangle(w / 2, h / 2, w, h)
    container.setInteractive(hit, Phaser.Geom.Rectangle.Contains)
      .on('pointerdown', () => {
        onClick()
      })
      .on('pointerover', () => draw(isSelected, true))
      .on('pointerout', () => draw(isSelected, false))

    return { container, draw }
  }

  private refreshChoiceButtons() {
    this.materialButtons.forEach((btn, id) => {
      btn.draw(this.selectedMaterial === id, false)
    })
    this.operationButtons.forEach((btn, id) => {
      btn.draw(this.selectedOperation === id, false)
    })
    const matLabel = MATERIAL_OPTIONS.find((m) => m.id === this.selectedMaterial)?.label ?? '未選択'
    const opLabel = OPERATION_OPTIONS.find((o) => o.id === this.selectedOperation)?.label ?? '未選択'
    this.selectionSummaryText.setText(`材料: ${matLabel}\n操作: ${opLabel}`)
  }

  private createActionButton(x: number, y: number, w: number, h: number, label: string, colorHex: string, onClick: () => void): Phaser.GameObjects.Container {
    const container = this.add.container(x, y)
    const bg = this.add.graphics()
    const colorInt = parseInt(colorHex.replace('#', ''), 16)

    const drawBtn = (hover: boolean) => {
      bg.clear()
      bg.fillStyle(colorInt, hover ? 0.95 : 0.85)
      bg.fillRoundedRect(0, 0, w, h, 8)
      bg.lineStyle(1.5, hover ? 0xffffff : 0x4ade80, hover ? 0.7 : 0.4)
      bg.strokeRoundedRect(0, 0, w, h, 8)
    }
    drawBtn(false)
    container.add(bg)

    const text = this.add.text(w / 2, h / 2, label, {
      fontSize: '14px',
      color: '#ffffff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5)
    container.add(text)

    container.setSize(w, h)
    const hit = new Phaser.Geom.Rectangle(w / 2, h / 2, w, h)
    container.setInteractive(hit, Phaser.Geom.Rectangle.Contains)
      .on('pointerdown', () => {
        container.setScale(0.97)
        onClick()
      })
      .on('pointerup', () => {
        container.setScale(1)
        drawBtn(false)
      })
      .on('pointerover', () => drawBtn(true))
      .on('pointerout', () => {
        container.setScale(1)
        drawBtn(false)
      })

    return container
  }

  // ────────────────────────────────────────
  // 会話表示（タイプライター効果）
  // ────────────────────────────────────────
  private showCurrentDialogueNode() {
    const nodes = this.phase === 'postDelivery' ? this.postDeliveryNodes : ep01Story
    const node = nodes[this.dialogueState.nodeId]
    if (!node) return

    // ガルド登場後は立ち絵を表示
    if (node.speakerName === 'ガルド') this.galdArrived = true
    const inAbsentRevisit = this.revisitShown && !this.revisitHasGald
    this.charImage.setVisible(!inAbsentRevisit && (this.phase === 'postDelivery' || this.galdArrived))

    // 発言者名
    this.speakerNameText.setText(node.speakerName)
    const color = MOOD_COLOR[node.mood] || '#7a8a9a'
    this.speakerNameText.setColor(color)

    // タイプライター効果でテキスト表示
    this.typewriterText(node.text)

    // ボタンテキスト更新
    this.nextButtonText.setText(node.nextNodeId === null ? '次へ →' : '次へ')
  }

  private typewriterText(fullText: string) {
    this.messageText.setText('')
    this.isTyping = true
    let charIndex = 0

    const timer = this.time.addEvent({
      delay: 15,
      repeat: fullText.length,
      callback: () => {
        if (charIndex < fullText.length) {
          this.messageText.setText(fullText.substring(0, charIndex + 1))
          charIndex++
        } else {
          this.isTyping = false
          timer.destroy()
        }
      },
    })
  }

  // ────────────────────────────────────────
  // ポインタダウン処理（フェーズごとに分岐）
  // ────────────────────────────────────────
  private handlePointerDown() {
    if (this.isTyping) {
      // タイプライター中は即座に全文表示
      const nodes = this.phase === 'postDelivery' ? this.postDeliveryNodes : ep01Story
      const node = nodes[this.dialogueState.nodeId]
      if (node) {
        this.messageText.setText(node.text)
        this.isTyping = false
      }
      return
    }

    switch (this.phase) {
      case 'dialogue':
        this.advanceDialogue()
        break
      case 'postDelivery':
        this.advancePostDelivery()
        break
      // recipe フェーズではボタンで操作
    }
  }

  private advanceDialogue() {
    const node = ep01Story[this.dialogueState.nodeId]
    if (!node) return

    if (node.nextNodeId === null) {
      // 会話完了 → レシピフェーズへ
      this.transitionToRecipe()
    } else {
      this.dialogueState.nodeId = node.nextNodeId
      this.showCurrentDialogueNode()
    }
  }

  private advancePostDelivery() {
    const node = this.postDeliveryNodes[this.dialogueState.nodeId]
    if (!node) return

    if (node.nextNodeId === null) {
      if (!this.revisitShown) {
        // 納品後会話完了 → 数日後の再訪シーンへ
        this.transitionToRevisit()
      } else {
        // 再訪シーン完了 → 終了（または最初に戻る）
        this.endPrototype()
      }
    } else {
      this.dialogueState.nodeId = node.nextNodeId
      this.showCurrentDialogueNode()
    }
  }

  private transitionToRevisit() {
    this.revisitShown = true
    this.postDeliveryNodes = getRevisitNodes(this.currentOutcomeGrade, 'ep01')
    this.revisitHasGald = Object.values(this.postDeliveryNodes).some((n) => n.speaker === 'gard')
    this.dialogueState.nodeId = 'rv01'
    this.showCurrentDialogueNode()
  }

  // ────────────────────────────────────────
  // フェーズ遷移
  // ────────────────────────────────────────
  private transitionToRecipe() {
    this.phase = 'recipe'
    this.recipePanel.setVisible(true)
    this.reactorPanel.setVisible(true)
    this.nextButton.setVisible(false)
    this.characterContainer.setVisible(false)
    this.speakerNameText.setVisible(false)
    this.messageText.setVisible(false)
    this.messageWindow.setVisible(false)

    this.updateRecipePanel()
    this.updateReactorPanel()

    // 泡アニメーション開始
    this.bubbleTimer = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => this.updateBubbles(),
    })
  }

  private transitionToPostDelivery(outcomeGrade: string) {
    this.phase = 'postDelivery'
    this.currentOutcomeGrade = outcomeGrade

    // 解いた問題のレシピカードが壁に貼られる（ロードマップの可視化）
    this.wallNotes.setVisible(true)
    this.tweens.add({
      targets: this.wallNotes,
      alpha: 1,
      duration: 900,
      ease: 'Sine.easeOut',
    })

    // レシピ・リアクターパネルを非表示
    this.recipePanel.setVisible(false)
    this.reactorPanel.setVisible(false)

    // 会話UIを表示
    this.nextButton.setVisible(true)
    this.characterContainer.setVisible(true)
    this.speakerNameText.setVisible(true)
    this.messageText.setVisible(true)
    this.messageWindow.setVisible(true)

    // 納品後会話ノードを取得
    this.postDeliveryNodes = getPostDeliveryNodes(outcomeGrade, 'ep01')
    this.dialogueState.nodeId = getInitialPostDeliveryNodeId(outcomeGrade)

    // キャラクターをガルドに
    this.galdArrived = true
    this.charImage.setVisible(true)

    this.showCurrentDialogueNode()
  }

  private endPrototype() {
    // プロトタイプ終了：最初からやり直せるようにする
    this.messageText.setText('—— プロトタイプ終了 ——\n\n画面をクリックで最初からやり直せます。')
    this.nextButtonText.setText('RESTART')
    this.nextButton.setVisible(true)
    this.characterContainer.setVisible(false)
    this.speakerNameText.setVisible(false)

    // 一度だけリセットハンドラを設定
    this.input.off('pointerdown', this.handlePointerDown, this)
    this.input.on('pointerdown', () => {
      this.scene.restart({ gameState: this.state })
    }, this)
  }

  // ────────────────────────────────────────
  // 調合実行
  // ────────────────────────────────────────
  private executeNextStep() {
    if (this.isExecutingStep) return

    if (this.attempt.currentStepIndex >= this.recipe.steps.length) {
      // 全手順完了 → 結果判定 → 納品後会話へ
      this.isExecutingStep = true
      this.finishTreatment()
      return
    }

    if (this.selectedMaterial === null || this.selectedOperation === null) {
      return
    }

    const currentStep = this.recipe.steps[this.attempt.currentStepIndex]
    const playerParams = buildStepPlayerParams(
      currentStep,
      this.selectedMaterial,
      this.selectedOperation,
    )

    this.isExecutingStep = true
    const baseVesselX = this.vesselContainer.x

    // 手順実行アニメーション
    this.tweens.add({
      targets: this.vesselContainer,
      x: { from: baseVesselX, to: baseVesselX + 10 },
      duration: 100,
      yoyo: true,
      repeat: 3,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.vesselContainer.x = baseVesselX
        this.attempt = executeStep(this.recipe, this.attempt, playerParams)
        this.selectedMaterial = null
        this.selectedOperation = null
        this.isExecutingStep = false
        this.updateRecipePanel()
        this.updateReactorPanel()

        // 全手順完了チェック
        if (this.attempt.currentStepIndex >= this.recipe.steps.length) {
          this.isExecutingStep = true
          this.time.delayedCall(800, () => this.finishTreatment())
        }
      },
    })
  }

  private finishTreatment() {
    this.treatmentResult = executeTreatment(this.attempt, this.recipe)
    const grade = this.treatmentResult.fate.grade
    this.transitionToPostDelivery(grade)
  }

  private resetTreatment() {
    this.tweens.killTweensOf(this.vesselContainer)
    this.attempt = createEmptyAttempt()
    this.selectedMaterial = null
    this.selectedOperation = null
    this.isExecutingStep = false
    this.updateRecipePanel()
    this.updateReactorPanel()

    const toast = this.add.text(this.scale.width / 2, this.scale.height / 2, 'RESET', {
      fontSize: '28px',
      color: '#f87171',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      backgroundColor: '#0a0a14',
      padding: { x: 24, y: 12 },
    }).setOrigin(0.5).setDepth(200)

    this.tweens.add({
      targets: toast,
      alpha: 0,
      y: toast.y - 50,
      duration: 800,
      onComplete: () => toast.destroy(),
    })
  }

  // ────────────────────────────────────────
  // UI 更新
  // ────────────────────────────────────────
  private updateRecipePanel() {
    // レシピパネルの手順表示を更新（理由は表示しない）
    this.recipePanel.destroy()
    this.createRecipePanel()
    this.recipePanel.setVisible(true)
  }

  private updateReactorPanel() {
    const currentStep = this.recipe.steps[this.attempt.currentStepIndex]
    const isComplete = this.attempt.currentStepIndex >= this.recipe.steps.length

    if (isComplete) {
      this.stepTitleText.setText('ALL STEPS COMPLETE')
      this.stepTitleText.setColor('#4ade80')
    } else if (currentStep) {
      this.stepTitleText.setText(`STEP ${currentStep.id + 1}: ${currentStep.label}`)
      this.stepTitleText.setColor('#6effff')
    }

    this.refreshChoiceButtons()
    this.updateLiquid()
    this.updateActionButton()
  }

  private updateLiquid() {
    const vesselW = 100
    const vesselH = 170

    const progressRatio = this.attempt.currentStepIndex / this.recipe.steps.length
    const fillRatio = 0.25 + progressRatio * 0.65

    const baseColor = getLiquidColorForMistakes(this.attempt.mistakeCount)

    const liquidH = vesselH * fillRatio
    const liquidY = vesselH / 2 - liquidH

    this.liquidGraphics.clear()

    // 液体グラデーション多層塗り
    const layers = 6
    const r = (baseColor >> 16) & 0xff
    const g = (baseColor >> 8) & 0xff
    const b = baseColor & 0xff

    for (let i = 0; i < layers; i++) {
      const lh = liquidH / layers
      const ly = liquidY + i * lh
      const factor = 0.5 + 0.5 * (i / (layers - 1))
      const c = Phaser.Display.Color.GetColor(
        Math.min(255, Math.round(r * factor)),
        Math.min(255, Math.round(g * factor)),
        Math.min(255, Math.round(b * factor))
      )
      this.liquidGraphics.fillStyle(c, 0.9)
      this.liquidGraphics.fillRoundedRect(
        -vesselW / 2 + 3,
        ly,
        vesselW - 6,
        lh + (i === layers - 1 ? 2 : 0),
        i === layers - 1 ? 10 : 0
      )
    }

    // 液面ハイライト
    this.liquidGraphics.fillStyle(0xffffff, 0.2)
    this.liquidGraphics.fillRect(-vesselW / 2 + 5, liquidY + 2, vesselW - 10, 3)

    // 泡
    this.liquidGraphics.fillStyle(0xffffff, 0.35)
    this.bubbles.forEach((bub) => {
      this.liquidGraphics.fillCircle(bub.x, bub.y, bub.r)
    })
  }

  private updateBubbles() {
    const vesselW = 85
    const vesselH = 170
    const liquidY = vesselH / 2 - vesselH * 0.7

    if (this.bubbles.length < 6 && Math.random() < 0.35) {
      this.bubbles.push({
        x: Phaser.Math.Between(-vesselW / 2 + 8, vesselW / 2 - 8),
        y: vesselH / 2 - 6,
        r: Phaser.Math.Between(2, 4),
        speed: Phaser.Math.FloatBetween(1.5, 3),
        alpha: 0.5,
      })
    }

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]
      b.y -= b.speed
      if (b.y <= liquidY + 3) {
        this.bubbles.splice(i, 1)
      }
    }

    if (this.liquidGraphics) {
      this.updateLiquid()
    }
  }

  private updateActionButton() {
    const isComplete = this.attempt.currentStepIndex >= this.recipe.steps.length
    const isReady = isComplete || (this.selectedMaterial !== null && this.selectedOperation !== null)
    const btn = this.executeButton
    if (!btn) return

    const text = btn.list.find((obj) => obj instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text
    const bg = btn.list.find((obj) => obj instanceof Phaser.GameObjects.Graphics) as Phaser.GameObjects.Graphics

    btn.setAlpha(isReady ? 1 : 0.45)

    if (isComplete) {
      if (text) text.setText('DELIVER')
      if (bg) {
        bg.clear()
        bg.fillStyle(0x059669, 0.95)
        bg.fillRoundedRect(0, 0, btn.width, btn.height, 8)
        bg.lineStyle(2, 0x4ade80, 0.8)
        bg.strokeRoundedRect(0, 0, btn.width, btn.height, 8)
      }
    } else {
      if (text) text.setText('EXECUTE STEP')
      if (bg) {
        bg.clear()
        bg.fillStyle(0x059669, 0.85)
        bg.fillRoundedRect(0, 0, btn.width, btn.height, 8)
        bg.lineStyle(1.5, 0x4ade80, 0.4)
        bg.strokeRoundedRect(0, 0, btn.width, btn.height, 8)
      }
    }
  }

  private onResize(gameSize: Phaser.Structs.Size) {
    this.state?.updateSafeArea(gameSize.width, gameSize.height)
    this.bgImage.setDisplaySize(gameSize.width, gameSize.height)
    this.positionNextButton()
    // パネル位置も再計算が必要だが、プロトタイプでは省略
  }

  shutdown() {
    this.scale.off('resize', this.onResize, this)
    this.input.off('pointerdown', this.handlePointerDown, this)
    this.input.keyboard?.removeAllListeners()
    if (this.bubbleTimer) {
      this.bubbleTimer.destroy()
    }
  }
}