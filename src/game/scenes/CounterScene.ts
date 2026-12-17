import Phaser from 'phaser'
import { GameState } from '../state/GameState'
import {
  type Recipe,
  type RecipeAttempt,
  createEmptyAttempt,
  executeStep,
} from '../../lib/recipeEngine'
import { executeTreatment, type TreatmentResult } from '../../lib/treatmentEngine'
import {
  type DialogueNode,
  getPostDeliveryNodes,
  getInitialPostDeliveryNodeId,
  initialDialogueState,
} from '../../lib/dialogueEngine'
import { EPISODES, GAME_TITLE_LABEL, getEpisode, getEpisodeDayLabel, getEndScreenButtons, getEndScreenButtonLayout, getEndScreenTitle, getTitleScreenButtonLayout, portraitTextureForNode, END_SCREEN_INPUT_LOCKOUT_MS, isEndScreenInputLocked, type EndScreenButtonDef, type EpisodeDef, type EpisodeId } from '../../lib/episodes'
import {
  appendLogLine,
  appendLogSeparator,
  armAdvanceSuppress,
  clampLogPageIndex,
  createAdvanceGate,
  createDialogueLog,
  formatLogEntry,
  getLogEntryBlockHeightFromMeasured,
  getLogEntryTextOffsetYPx,
  getLogInitialPageIndex,
  isLogCloseGuardActive,
  paginateLogHeights,
  tryAdvanceThroughGate,
  type AdvanceGate,
  type DialogueLog,
  type DialogueLogEntry,
  type LogPage,
} from '../../lib/dialogueLog'
import {
  VERB_OPTIONS,
  CONDITION_OPTIONS,
  ALL_CONDITION_OPTIONS,
  buildStepPlayerParams,
  classifyStepChoice,
  getMissingSelection,
  getLiquidColorForMistakes,
  operationLabel,
  type MaterialId,
  type MissingSelection,
  type OperationId,
  type VerbId,
} from '../../lib/counterAlchemy'

// ────────────────────────────────────────
// カウンター画面のフェーズ
// ────────────────────────────────────────
type CounterPhase =
  | 'title'          // タイトル画面（エピソード選択）
  | 'dialogue'       // 依頼人との会話
  | 'recipe'         // レシピ表示・手順実行
  | 'postDelivery'   // 納品後の反応会話
  | 'ended'          // エピソード終了画面（操作はボタン限定）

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

/** レシピパネルの幅（リアクター側の幅計算と共有する） */
const RECIPE_PANEL_W = 520

/** カウンター画面 — VA-11 Hall-A 風：会話と調合を同じ画面で完結 */
export class CounterScene extends Phaser.Scene {
  // ステート
  private state!: GameState
  private phase: CounterPhase = 'dialogue'
  private dialogueState = { ...initialDialogueState }
  private postDeliveryNodes: Record<string, DialogueNode> = {}
  private currentOutcomeGrade: string = ''
  private episode: EpisodeDef = EPISODES.ep01
  private episodeId: EpisodeId = 'ep01'
  /** 現在表示中の立ち絵テクスチャ（会話ノード単位で切り替わる） */
  private portraitTexture: string = EPISODES.ep01.characterTexture
  private recipe: Recipe = EPISODES.ep01.recipe
  private attempt: RecipeAttempt = createEmptyAttempt()
  private treatmentResult!: TreatmentResult
  private isTyping = false
  private selectedMaterial: MaterialId | null = null
  private selectedVerb: VerbId | null = null
  private selectedOperation: OperationId | null = null
  private isExecutingStep = false
  private endScreenShownAt = 0

  // 会話ログ（ページセッション中は保持する。init では消さない）
  private dialogueLog: DialogueLog = createDialogueLog()
  private logOpen = false
  private logButton?: Phaser.GameObjects.Container
  private logOverlay?: Phaser.GameObjects.Container
  private logPageContent?: Phaser.GameObjects.Container
  private logPages: LogPage[] = []
  private logBlockHeights: number[] = []
  private logPageIndex = 0
  private logPageLabel?: Phaser.GameObjects.Text
  private logPrevVisual?: Phaser.GameObjects.Container
  private logNextVisual?: Phaser.GameObjects.Container
  private logPrevZone?: Phaser.GameObjects.Zone
  private logNextZone?: Phaser.GameObjects.Zone
  private advanceGate: AdvanceGate = createAdvanceGate()
  private logViewX = 0
  private logViewY = 0
  private logViewW = 0
  private logViewH = 0
  private logClosedAt = 0
  private typewriterTimer?: Phaser.Time.TimerEvent

  // UI 参照
  private bgImage!: Phaser.GameObjects.Image
  private characterContainer!: Phaser.GameObjects.Container
  private charImage!: Phaser.GameObjects.Image
  private counterStrip!: Phaser.GameObjects.Image
  private clientArrived = false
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
  private materialButtons = new Map<MaterialId, { container: Phaser.GameObjects.Container; draw: (selected: boolean, hover: boolean) => void }>()
  private verbButtons = new Map<VerbId, { draw: (selected: boolean, hover: boolean) => void }>()
  private conditionButtons = new Map<OperationId, { container: Phaser.GameObjects.Container; draw: (selected: boolean, hover: boolean) => void }>()
  private conditionHintText?: Phaser.GameObjects.Text
  private guidanceText?: Phaser.GameObjects.Text
  private guidanceTimer?: Phaser.Time.TimerEvent
  private executeButton!: Phaser.GameObjects.Container
  private resetButton!: Phaser.GameObjects.Container
  private bubbles: { x: number; y: number; r: number; speed: number; alpha: number }[] = []
  private bubbleTimer?: Phaser.Time.TimerEvent

  constructor() {
    super({ key: 'CounterScene' })
  }

  init(data: { gameState: GameState; episodeId?: EpisodeId }) {
    this.state = data.gameState || (this.game.registry.get('gameState') as GameState)
    // episodeId 指定あり → そのエピソードを開始。
    // 未指定（起動直後／終了画面で「エピソード選択にもどる」）→ タイトル画面。
    // タイトル中は this.episode に Ep.1 を仮置きする（create の素材参照用）。
    this.episode = getEpisode(data?.episodeId)
    this.episodeId = this.episode.id
    this.portraitTexture = this.episode.characterTexture
    this.recipe = this.episode.recipe
    // エピソード開始時は会話ログに日の区切りを差し込む。
    // ログ本体はページセッション中保持するのでここでは消さない。
    // （タイトル画面への遷移では episodeId が未指定のため差し込まない）
    if (data?.episodeId) {
      appendLogSeparator(this.dialogueLog, `―― ${getEpisodeDayLabel(this.episodeId)} ――`)
    }
    this.logOpen = false
    this.logClosedAt = 0
    this.logOverlay = undefined
    this.logPageContent = undefined
    this.logPages = []
    this.logPageIndex = 0
    // 初期化
    this.phase = data?.episodeId ? 'dialogue' : 'title'
    this.dialogueState = { ...initialDialogueState }
    this.attempt = createEmptyAttempt()
    this.postDeliveryNodes = {}
    this.currentOutcomeGrade = ''
    this.selectedMaterial = null
    this.selectedVerb = null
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
    this.textures.get(this.episode.characterTexture).setFilter(Phaser.Textures.FilterMode.NEAREST)
    this.bgImage = this.add.image(0, 0, 'bg-tent').setOrigin(0, 0)
    this.bgImage.setDisplaySize(width, height)

    // キャラクター表示（依頼人立ち絵＋カウンター前面ストリップで腰を隠す）
    this.clientArrived = false
    this.characterContainer = this.add.container(0, 0)
    this.charImage = this.add.image(width * 0.6, 640, this.episode.characterTexture).setOrigin(0.5, 1)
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
      // 日本語は空白で折り返せないため advanced wrap（basic では長い文が右端からはみ出す）
      wordWrap: { width: msgWidth, useAdvancedWrap: true },
      align: 'left',
    }).setOrigin(0, 0)

    // 次へボタン（右下、VA-11 風の小さめボタン）
    this.nextButton = this.createNextButton()
    this.positionNextButton()

    // ログボタン（右上、会話フェーズのみ表示）
    this.logButton = this.createLogButton()
    this.updateLogButtonVisibility()

    // レシピパネル（初期非表示）
    this.createRecipePanel()

    // リアクターパネル（初期非表示）
    this.createReactorPanel()

    if (this.phase === 'title') {
      // タイトル画面（エピソード選択）を表示
      this.showTitleScreen()
    } else {
      // 最初の会話を表示
      this.showCurrentDialogueNode()
    }

    // リサイズ対応
    this.scale.on('resize', this.onResize, this)

    // クリック/タップで次へ
    this.input.on('pointerdown', this.handlePointerDown, this)

    // キーボードショートカット
    this.input.keyboard?.on('keydown-SPACE', () => this.handlePointerDown())
    this.input.keyboard?.on('keydown-ENTER', () => this.handlePointerDown())

    // 会話ログのページ送り入力（ログ表示中のみ有効）
    this.input.on('wheel', this.onLogWheel, this)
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
  // 会話ログ（バックログ）
  //
  // 会話フェーズ（本編・納品後）の右上に「ログ」ボタンを出し、
  // 表示済みの会話を時系列で振り返れるようにする。表示はページ
  // 分割方式（現在のページのエントリだけを生成する）で、開いた
  // 直後は最新の行がある最終ページを表示する。ページ送りは
  // 「前へ」「次へ」ボタンとホイール。開いている間は会話の進行
  // 入力を受け付けない（handlePointerDown のゲートキーパーが
  // logOpen を見て遮断し、開閉クリックの余波も1回だけ飲み込む）。
  // ログの記録・分割モデルは lib/dialogueLog 側。
  // ────────────────────────────────────────
  private createLogButton(): Phaser.GameObjects.Container {
    const { width } = this.scale
    const safeT = this.state?.safeArea?.top ?? 0
    const safeR = this.state?.safeArea?.right ?? 0
    const w = 104
    const h = 44
    const cx = width - safeR - 16 - w / 2
    const cy = safeT + 14 + h / 2

    const container = this.add.container(cx, cy)
    const bg = this.add.graphics()
    bg.fillStyle(0x1c2230, 0.92)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 10)
    bg.lineStyle(1.5, 0x64748b, 0.8)
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 10)
    const label = this.add.text(0, 0, 'ログ', {
      fontSize: '20px',
      color: '#e0e0e0',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5)
    container.add([bg, label])

    // ヒット判定は見た目より少し大きい Zone で受ける（終了画面と同じ方式）。
    // 表示/非表示は updateLogButtonVisibility で Zone の有効/無効と連動させる。
    const zone = this.add.zone(cx, cy, w + 16, h + 16)
    zone.setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.logOpen) return
        container.setAlpha(0.7)
        this.time.delayedCall(120, () => container.setAlpha(1))
        this.openLog()
      })
    container.setData('hitZone', zone)

    return container
  }

  private updateLogButtonVisibility() {
    if (!this.logButton) return
    const show = (this.phase === 'dialogue' || this.phase === 'postDelivery') && !this.logOpen
    this.logButton.setVisible(show)
    const zone = this.logButton.getData('hitZone') as Phaser.GameObjects.Zone | undefined
    if (zone) {
      if (show) zone.setInteractive({ useHandCursor: true })
      else zone.disableInteractive()
    }
  }

  private openLog() {
    if (this.logOpen) return
    if (this.phase !== 'dialogue' && this.phase !== 'postDelivery') return

    // タイプライター中なら全文表示に確定させてから開く。
    // 閉じて戻ったときは、その行が表示済み（全文表示）の状態になる。
    if (this.isTyping) {
      const nodes = this.phase === 'postDelivery' ? this.postDeliveryNodes : this.episode.story
      const node = nodes[this.dialogueState.nodeId]
      if (node) this.messageText.setText(node.text)
      this.isTyping = false
      this.typewriterTimer?.destroy()
      this.typewriterTimer = undefined
    }

    // 開くクリックの余波（シーン全体ハンドラへの到達）を
    // ゲートキーパーに1回だけ飲み込ませる
    armAdvanceSuppress(this.advanceGate)
    this.logOpen = true
    this.buildLogView()
    this.updateLogButtonVisibility()
  }

  private buildLogView() {
    const { width, height } = this.scale
    const panelX = 64
    const panelY = 44
    const panelW = width - panelX * 2
    const panelH = height - panelY * 2
    const headerH = 60
    const footerH = 56
    const padX = 28
    this.logViewX = panelX + padX
    this.logViewW = panelW - padX * 2
    this.logViewY = panelY + headerH
    this.logViewH = panelH - headerH - footerH

    const overlay = this.add.container(0, 0)
    this.logOverlay = overlay

    // 暗幕＋パネル本体（背後の会話が透けないよう、パネルは不透明、
    // 暗幕も濃いめにする）
    const bg = this.add.graphics()
    bg.fillStyle(0x05050c, 0.85)
    bg.fillRect(0, 0, width, height)
    bg.fillStyle(0x0d0d1a, 1)
    bg.fillRoundedRect(panelX, panelY, panelW, panelH, 12)
    bg.lineStyle(1.5, 0x64748b, 0.7)
    bg.strokeRoundedRect(panelX, panelY, panelW, panelH, 12)
    overlay.add(bg)

    // 見出し
    const title = this.add.text(panelX + padX, panelY + 16, '会話ログ', {
      fontSize: '24px',
      color: '#ffd700',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    })
    overlay.add(title)

    // ページ分割（マスク／フィルタ／スクロールは使わない。
    // 現在のページのエントリだけを実オブジェクトとして生成する
    // ので、非表示エントリは存在せず、構造的にはみ出し得ない。
    // 高さは文字幅モデルで見積もらず、各エントリを実測して決める）
    this.logBlockHeights = this.measureLogBlockHeights()
    this.logPages = paginateLogHeights(this.logBlockHeights, this.logViewH)
    this.logPageIndex = getLogInitialPageIndex(this.logPages.length)

    // 閉じるボタン（見た目＋Zone。パネル右上に置く）
    const closeW = 110
    const closeH = 40
    const closeCx = panelX + panelW - padX - closeW / 2
    const closeCy = panelY + 30
    const closeVisual = this.add.container(closeCx, closeCy)
    const closeBg = this.add.graphics()
    closeBg.fillStyle(0x2d6a4f, 1)
    closeBg.fillRoundedRect(-closeW / 2, -closeH / 2, closeW, closeH, 10)
    closeBg.lineStyle(1.5, 0x4ade80, 0.9)
    closeBg.strokeRoundedRect(-closeW / 2, -closeH / 2, closeW, closeH, 10)
    const closeLabel = this.add.text(0, 0, '閉じる', {
      fontSize: '20px',
      color: '#ffffff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5)
    closeVisual.add([closeBg, closeLabel])
    overlay.add(closeVisual)
    const closeZone = this.add.zone(closeCx, closeCy, closeW + 16, closeH + 16)
    closeZone.setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.closeLog())
    overlay.add(closeZone)

    // ページ送りボタン＋ページ表示（フッター帯）
    const footerCy = panelY + panelH - footerH / 2
    const prev = this.createLogNavButton(panelX + padX + 55, footerCy, '前へ')
    this.logPrevVisual = prev.visual
    this.logPrevZone = prev.zone
    prev.zone.on('pointerdown', () => this.turnLogPage(-1))
    overlay.add([prev.visual, prev.zone])
    const next = this.createLogNavButton(panelX + panelW - padX - 55, footerCy, '次へ')
    this.logNextVisual = next.visual
    this.logNextZone = next.zone
    next.zone.on('pointerdown', () => this.turnLogPage(1))
    overlay.add([next.visual, next.zone])
    this.logPageLabel = this.add.text(panelX + panelW / 2, footerCy, '', {
      fontSize: '20px',
      color: '#e0e0e0',
      fontFamily: 'system-ui, sans-serif',
    }).setOrigin(0.5)
    overlay.add(this.logPageLabel)

    this.renderLogPage()
  }

  /** ページ送りボタンの見た目＋ヒット判定 Zone を作る */
  private createLogNavButton(
    cx: number,
    cy: number,
    label: string,
  ): { visual: Phaser.GameObjects.Container; zone: Phaser.GameObjects.Zone } {
    const w = 110
    const h = 40
    const visual = this.add.container(cx, cy)
    const bg = this.add.graphics()
    bg.fillStyle(0x1c2230, 1)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 10)
    bg.lineStyle(1.5, 0x64748b, 0.9)
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 10)
    const labelText = this.add.text(0, 0, label, {
      fontSize: '20px',
      color: '#ffffff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5)
    visual.add([bg, labelText])
    const zone = this.add.zone(cx, cy, w + 16, h + 16)
    zone.setInteractive({ useHandCursor: true })
    return { visual, zone }
  }

  /** ログのエントリ本文に使う Text スタイル（実測と描画で共有し、寸法を一致させる） */
  private logEntryTextStyle(entry: DialogueLogEntry): Phaser.Types.GameObjects.Text.TextStyle {
    const isSeparator = entry.kind === 'separator'
    return {
      fontSize: '20px',
      color: isSeparator ? '#ffd700' : '#e0e0e0',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: isSeparator ? 'bold' : 'normal',
      lineSpacing: 4,
      wordWrap: { width: this.logViewW, useAdvancedWrap: true },
    }
  }

  /**
   * 各エントリの実描画ブロック高を実測する。
   * 文字幅モデルによる行数見積もりは Phaser の実際の折り返しと
   * 一致せず、中間ページで次エントリに重なる不具合が出たため、
   * ログ表示と同一設定の Text を実際に生成して高さを測る。
   * 測定用 Text はその場で破棄し、描画は renderLogPage が同じ
   * 設定で作り直す（同一設定である限り寸法は一致し、重ならない）。
   */
  private measureLogBlockHeights(): number[] {
    return this.dialogueLog.entries.map((entry) => {
      const probe = this.add.text(0, 0, formatLogEntry(entry), this.logEntryTextStyle(entry))
      const heightPx = probe.height
      probe.destroy()
      return getLogEntryBlockHeightFromMeasured(entry, heightPx)
    })
  }

  /** 現在のページのエントリだけを描画し直す（他ページは生成しない） */
  private renderLogPage() {
    this.logPageContent?.destroy()
    const content = this.add.container(this.logViewX, this.logViewY)
    this.logPageContent = content
    this.logOverlay?.add(content)

    const page = this.logPages[this.logPageIndex]
    let y = 0
    if (page) {
      for (const index of page.entryIndices) {
        const entry = this.dialogueLog.entries[index]
        const isSeparator = entry.kind === 'separator'
        const text = this.add.text(
          0,
          y + getLogEntryTextOffsetYPx(entry),
          formatLogEntry(entry),
          this.logEntryTextStyle(entry),
        )
        if (isSeparator) {
          text.setOrigin(0.5, 0)
          text.setX(this.logViewW / 2)
        }
        content.add(text)
        y += this.logBlockHeights[index]
      }
    }

    const total = this.logPages.length
    this.logPageLabel?.setText(`${this.logPageIndex + 1} / ${total}`)
    this.refreshLogNavButton(this.logPrevVisual, this.logPrevZone, this.logPageIndex > 0)
    this.refreshLogNavButton(this.logNextVisual, this.logNextZone, this.logPageIndex < total - 1)
  }

  /** ページ送りボタンの有効／無効（見た目の減光と Zone の活性）を切り替える */
  private refreshLogNavButton(
    visual: Phaser.GameObjects.Container | undefined,
    zone: Phaser.GameObjects.Zone | undefined,
    enabled: boolean,
  ) {
    if (visual) visual.setAlpha(enabled ? 1 : 0.35)
    if (zone) {
      if (enabled) zone.setInteractive({ useHandCursor: true })
      else zone.disableInteractive()
    }
  }

  /** ページを前後に送る（範囲外は現在ページに留まる） */
  private turnLogPage(delta: number) {
    if (!this.logOpen) return
    const next = clampLogPageIndex(this.logPageIndex + delta, this.logPages.length)
    if (next === this.logPageIndex) return
    this.logPageIndex = next
    this.renderLogPage()
  }

  private closeLog() {
    if (!this.logOpen) return
    this.logOpen = false
    // この閉じるクリック自体が、後続のシーン全体 pointerdown ハンドラへ
    // 届いて会話を進めてしまわないよう、ゲートキーパーに1回分の
    // 抑止を仕込む（時刻に依存しない消費型フラグ）。時間ガードも
    // 保険として併用する。
    armAdvanceSuppress(this.advanceGate)
    this.logClosedAt = this.time.now
    this.logOverlay?.destroy()
    this.logOverlay = undefined
    this.logPageContent = undefined
    this.logPageLabel = undefined
    this.logPrevVisual = undefined
    this.logNextVisual = undefined
    this.logPrevZone = undefined
    this.logNextZone = undefined
    this.logPages = []
    this.logBlockHeights = []
    this.updateLogButtonVisibility()
  }

  // ログ表示中のホイールはページ送りに使う
  private onLogWheel(
    _pointer: Phaser.Input.Pointer,
    _gameObjects: Phaser.GameObjects.GameObject[],
    _deltaX: number,
    deltaY: number,
  ) {
    if (!this.logOpen) return
    if (deltaY > 0) this.turnLogPage(1)
    else if (deltaY < 0) this.turnLogPage(-1)
  }

  // ────────────────────────────────────────
  // レシピパネル（右側、材料と手順のみ表示）
  // ────────────────────────────────────────
  private createRecipePanel() {
    // 本文 24px で収まるか実測しながら組み立てる（収まらなければ一段下げて組み直す）
    for (const size of [24, 22, 20]) {
      const overflow = this.buildRecipePanel(size)
      if (overflow <= 0) break
      this.recipePanel.destroy()
    }
  }

  /** レシピパネルを組み立て、内容がはみ出す量（px）を返す（0以下なら収まっている） */
  private buildRecipePanel(bodySize: number): number {
    const { width, height } = this.scale
    const safeR = this.state?.safeArea?.right ?? 0
    const safeT = this.state?.safeArea?.top ?? 0
    const safeB = this.state?.safeArea?.bottom ?? 0

    const panelW = RECIPE_PANEL_W
    const panelX = width - safeR - panelW - 16
    const panelY = safeT + 12
    const panelH = height - safeT - safeB - 24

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

    const headerText = this.add.text(panelW / 2, 20, 'レシピ', {
      fontSize: `${bodySize + 2}px`,
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5)
    this.recipePanel.add(headerText)

    // 以降は各テキストの実測の高さで積み上げる（折り返し行数に左右されない）
    let curY = 46

    // レシピ名
    const nameText = this.add.text(16, curY, this.recipe.name, {
      fontSize: `${bodySize}px`,
      color: '#ffd700',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      wordWrap: { width: panelW - 32 },
    })
    this.recipePanel.add(nameText)
    curY += nameText.height + 5

    // 目標化合物
    const compoundText = this.add.text(16, curY, this.recipe.compound, {
      fontSize: `${bodySize}px`,
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'italic',
      lineSpacing: 4,
      wordWrap: { width: panelW - 32 },
    })
    this.recipePanel.add(compoundText)
    curY += compoundText.height + 5

    // 来歴（前職の記憶をにじませる一行。脚注扱いで 16px）
    if (this.recipe.origin) {
      const originText = this.add.text(16, curY, this.recipe.origin, {
        fontSize: '16px',
        color: '#a08b62',
        fontFamily: 'system-ui, sans-serif',
        fontStyle: 'italic',
        lineSpacing: 2,
        // 日本語は空白で折り返せないため advanced wrap でパネル幅に収める
        wordWrap: { width: panelW - 32, useAdvancedWrap: true },
      })
      this.recipePanel.add(originText)
      curY += originText.height + 8
    }

    // 区切り
    const drawSeparator = (y: number) => {
      const sep = this.add.graphics()
      sep.lineStyle(1, 0x3a2d4a, 0.6)
      sep.beginPath()
      sep.moveTo(16, y)
      sep.lineTo(panelW - 16, y)
      sep.strokePath()
      this.recipePanel.add(sep)
    }
    curY += 4
    drawSeparator(curY)
    curY += 8

    // 材料
    const ingredientsTitle = this.add.text(16, curY, '材料一覧', {
      fontSize: `${bodySize + 2}px`,
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.recipePanel.add(ingredientsTitle)
    curY += ingredientsTitle.height + 4

    this.recipe.ingredients.forEach((ingredient) => {
      const ingText = this.add.text(24, curY, '▸ ' + ingredient, {
        fontSize: `${bodySize}px`,
        color: '#cbd5e1',
        fontFamily: 'system-ui, sans-serif',
        wordWrap: { width: panelW - 48 },
      })
      this.recipePanel.add(ingText)
      curY += ingText.height + 2
    })

    // 区切り
    curY += 4
    drawSeparator(curY)
    curY += 8

    // 手順（理由なし、ラベルのみ）
    const stepsTitle = this.add.text(16, curY, '手順', {
      fontSize: `${bodySize + 2}px`,
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.recipePanel.add(stepsTitle)
    curY += stepsTitle.height + 4

    this.recipe.steps.forEach((step, idx) => {
      const isCurrent = idx === this.attempt.currentStepIndex
      const isCompleted = idx < this.attempt.currentStepIndex
      const stepColor = isCurrent ? '#65e6ad' : isCompleted ? '#86efac' : '#cbd5e1'
      const prefix = isCurrent ? '▶ ' : isCompleted ? '✓ ' : '  '

      const stepText = this.add.text(24, curY, `${prefix}${idx + 1}. ${step.label}`, {
        fontSize: `${bodySize}px`,
        color: stepColor,
        fontFamily: 'system-ui, sans-serif',
        fontStyle: isCurrent ? 'bold' : 'normal',
        lineSpacing: 4,
        wordWrap: { width: panelW - 48 },
      })
      this.recipePanel.add(stepText)
      curY += stepText.height + 2
    })

    // 内容の下端がパネル下端（10px の余白を確保）を超えた量を返す
    return curY - (panelH - 10)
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

    const panelW = width - safeL - safeR - (RECIPE_PANEL_W + 40) // レシピパネル分を引く
    const panelX = safeL + 16
    const panelY = safeT + 12
    const panelH = height - safeT - safeB - 24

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

    const headerText = this.add.text(panelW / 2, 20, '調合', {
      fontSize: '26px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5)
    this.reactorPanel.add(headerText)

    // 現在の手順表示
    const stepAreaY = 48
    const stepAreaH = 68
    const stepBg = this.add.graphics()
    stepBg.fillStyle(0x151028, 0.9)
    stepBg.fillRoundedRect(16, stepAreaY, panelW - 32, stepAreaH, 10)
    stepBg.lineStyle(1, 0x3a2d4a, 0.5)
    stepBg.strokeRoundedRect(16, stepAreaY, panelW - 32, stepAreaH, 10)
    this.reactorPanel.add(stepBg)

    this.stepTitleText = this.add.text(panelW / 2, stepAreaY + stepAreaH / 2, '', {
      fontSize: '24px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      align: 'center',
      lineSpacing: 4,
      wordWrap: { width: panelW - 64 },
    }).setOrigin(0.5)
    this.reactorPanel.add(this.stepTitleText)

    // ── 選択エリア（上から 操作 → 材料 → 条件 の順に選ぶ） ──
    const rowH = 42
    const rowGap = 6

    this.materialButtons.clear()
    this.verbButtons.clear()
    this.conditionButtons.clear()

    // 第1層：操作（動詞）— 横一列
    const verbTitle = this.add.text(20, 124, '操作', {
      fontSize: '26px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.reactorPanel.add(verbTitle)

    const verbLayout: Array<{ x: number; w: number }> = [
      { x: 20, w: 128 },
      { x: 154, w: 152 },
      { x: 312, w: 176 },
      { x: 494, w: 152 },
    ]
    VERB_OPTIONS.forEach((opt, idx) => {
      const { x, w } = verbLayout[idx]
      const { container, draw } = this.createChoiceButton(x, 156, w, rowH, opt.label, 0x6effff, () => {
        if (this.isExecutingStep || this.attempt.currentStepIndex >= this.recipe.steps.length) return
        if (this.selectedVerb !== opt.id) {
          this.selectedVerb = opt.id
          // 動詞を変えたら条件はリセット。「入れる」以外では材料も解除する
          this.selectedOperation = null
          if (opt.id !== 'add') this.selectedMaterial = null
        }
        this.refreshChoiceButtons()
        this.updateActionButton()
      })
      this.reactorPanel.add(container)
      this.verbButtons.set(opt.id, { draw })
    })

    // 第2層：材料（2列×3行）— 動詞が「入れる」のときだけ選択可能
    const matTitle = this.add.text(20, 206, '材料', {
      fontSize: '26px',
      color: '#ff6ec7',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.reactorPanel.add(matTitle)

    this.episode.materials.forEach((opt, idx) => {
      const colX = idx % 2 === 0 ? 20 : 278
      const btnY = 238 + Math.floor(idx / 2) * (rowH + rowGap)
      const { container, draw } = this.createChoiceButton(colX, btnY, 250, rowH, opt.label, 0xff6ec7, () => {
        if (this.isExecutingStep || this.attempt.currentStepIndex >= this.recipe.steps.length) return
        if (this.selectedVerb !== 'add') return
        this.selectedMaterial = opt.id
        this.refreshChoiceButtons()
        this.updateActionButton()
      })
      this.reactorPanel.add(container)
      this.materialButtons.set(opt.id, { container, draw })
    })

    // 第3層：条件 — 選んだ動詞の条件だけを表示する
    const condTitle = this.add.text(20, 386, '条件', {
      fontSize: '26px',
      color: '#6effff',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 1,
    })
    this.reactorPanel.add(condTitle)

    this.conditionHintText = this.add.text(20, 426, '操作を選ぶと条件が表示されます', {
      fontSize: '20px',
      color: '#64748b',
      fontFamily: 'system-ui, sans-serif',
    })
    this.reactorPanel.add(this.conditionHintText)

    ALL_CONDITION_OPTIONS.forEach((opt) => {
      const slot = CONDITION_OPTIONS[opt.verb].findIndex((o) => o.id === opt.id)
      const btnX = 20 + slot * 158
      const { container, draw } = this.createChoiceButton(btnX, 418, 150, rowH, opt.label, 0x6effff, () => {
        if (this.isExecutingStep || this.attempt.currentStepIndex >= this.recipe.steps.length) return
        this.selectedOperation = opt.id
        this.refreshChoiceButtons()
        this.updateActionButton()
      })
      container.setVisible(false)
      this.reactorPanel.add(container)
      this.conditionButtons.set(opt.id, { container, draw })
    })

    // 選択中サマリー（条件エリアの下、パネル全幅の帯に2行で表示）
    this.selectionSummaryText = this.add.text(panelW / 2, 466, '', {
      fontSize: '24px',
      color: '#cbd5e1',
      fontFamily: 'system-ui, sans-serif',
      align: 'center',
      lineSpacing: 2,
      wordWrap: { width: 400 },
    }).setOrigin(0.5, 0)
    this.reactorPanel.add(this.selectionSummaryText)

    // 未選択で「手順を実行」を押したときの案内。サマリーと同じ位置・大きさで一時表示し、
    // レイアウトは変えない（表示中はサマリーを隠す）
    this.guidanceText = this.add.text(panelW / 2, 466, '', {
      fontSize: '24px',
      color: '#fbbf24',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 400 },
    }).setOrigin(0.5, 0)
    this.guidanceText.setVisible(false)
    this.reactorPanel.add(this.guidanceText)

    // フラスコ / シェイカー（中央）
    const vesselW = 110
    const vesselH = 170
    const centerX = panelW - 75
    const centerY = 306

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

    // 下部アクションボタン
    const btnY = panelH - 70
    this.resetButton = this.createActionButton(20, btnY, 150, 56, 'やり直し', '#641b1b', () => this.resetTreatment())
    this.reactorPanel.add(this.resetButton)

    this.executeButton = this.createActionButton(panelW - 20 - 300, btnY, 300, 56, '手順を実行', '#059669', () => this.executeNextStep())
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

    const text = this.add.text(16, h / 2, label, {
      fontSize: '24px',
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
    this.clearGuidance()
    // 材料は動詞が「入れる」のときだけ有効。それ以外は淡く表示して選べない
    const materialEnabled = this.selectedVerb === 'add'
    this.materialButtons.forEach((btn, id) => {
      btn.container.setAlpha(materialEnabled ? 1 : 0.35)
      btn.draw(materialEnabled && this.selectedMaterial === id, false)
    })
    this.verbButtons.forEach((btn, id) => {
      btn.draw(this.selectedVerb === id, false)
    })
    this.conditionButtons.forEach((btn, id) => {
      const cond = ALL_CONDITION_OPTIONS.find((o) => o.id === id)!
      btn.container.setVisible(this.selectedVerb !== null && cond.verb === this.selectedVerb)
      btn.draw(this.selectedOperation === id, false)
    })
    if (this.conditionHintText) {
      this.conditionHintText.setVisible(this.selectedVerb === null)
    }
    const matLabel = this.selectedVerb === 'add'
      ? (this.episode.materials.find((m) => m.id === this.selectedMaterial)?.label ?? '未選択')
      : '追加しない'
    const opLabel = this.selectedOperation
      ? operationLabel(this.selectedOperation)
      : this.selectedVerb
        ? `${VERB_OPTIONS.find((v) => v.id === this.selectedVerb)!.label}（条件未選択）`
        : '未選択'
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
      fontSize: '24px',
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
    const nodes = this.phase === 'postDelivery' ? this.postDeliveryNodes : this.episode.story
    const node = nodes[this.dialogueState.nodeId]
    if (!node) return

    // 表示を開始する行を会話ログに記録する（表示中の行もログに含める）
    appendLogLine(this.dialogueLog, node)

    // 立ち絵の切り替え（ノードの char 指定／話者で決まる。Ep.1/Ep.2 では変化なし）
    const texture = portraitTextureForNode(node, this.portraitTexture)
    if (texture !== this.portraitTexture) {
      this.portraitTexture = texture
      this.charImage.setTexture(texture)
      this.textures.get(texture).setFilter(Phaser.Textures.FilterMode.NEAREST)
    }

    // 依頼人（または同行者）登場後は立ち絵を表示
    if (
      node.char ||
      node.speaker === 'hans' ||
      node.speaker === 'leo' ||
      node.speakerName === this.episode.clientName
    ) {
      this.clientArrived = true
    }
    this.charImage.setVisible(this.phase === 'postDelivery' || this.clientArrived)

    // 発言者名
    this.speakerNameText.setText(node.speakerName)
    const color = MOOD_COLOR[node.mood] || '#7a8a9a'
    this.speakerNameText.setColor(color)

    // ウィンドウに収まるようフォントサイズを調整してから表示
    this.fitMessageFont(node.text)

    // タイプライター効果でテキスト表示
    this.typewriterText(node.text)

    // ボタンテキスト更新
    this.nextButtonText.setText(node.nextNodeId === null ? '次へ →' : '次へ')
  }

  /**
   * 本文がテキストウィンドウの高さに収まるようフォントサイズを段階的に下げる。
   * ウィンドウ下端は height - safeB - 14、本文下に 8px の余白を確保する。
   * ノードごとに 24px から測り直すので、次のノードでは自動的に 24px に戻る。
   */
  private fitMessageFont(fullText: string) {
    const { height } = this.scale
    const safeB = this.state?.safeArea?.bottom ?? 0
    const maxTextHeight = height - safeB - 14 - 8 - this.messageText.y
    for (const size of [24, 22, 20, 18]) {
      this.messageText.setFontSize(size)
      this.messageText.setText(fullText)
      if (this.messageText.height <= maxTextHeight) break
    }
    this.messageText.setText('')
  }

  private typewriterText(fullText: string) {
    this.messageText.setText('')
    this.isTyping = true
    this.typewriterTimer?.destroy()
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
          if (this.typewriterTimer === timer) this.typewriterTimer = undefined
        }
      },
    })
    this.typewriterTimer = timer
  }

  // ────────────────────────────────────────
  // ポインタダウン処理（フェーズごとに分岐）
  // ────────────────────────────────────────
  private handlePointerDown() {
    // 会話進行の入口はこのゲートキーパーに集約する：
    // ログ表示中は進めない。ログの開閉をしたクリックの余波は、
    // 消費型フラグで正確に1回だけ飲み込む。
    if (!tryAdvanceThroughGate(this.advanceGate, this.logOpen)) return
    // 保険：ログを閉じた直後のガード時間内も進めない
    if (isLogCloseGuardActive(this.logClosedAt, this.time.now)) return

    if (this.isTyping) {
      // タイプライター中は即座に全文表示
      const nodes = this.phase === 'postDelivery' ? this.postDeliveryNodes : this.episode.story
      const node = nodes[this.dialogueState.nodeId]
      if (node) {
        this.messageText.setText(node.text)
        this.isTyping = false
        this.typewriterTimer?.destroy()
        this.typewriterTimer = undefined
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
    const node = this.episode.story[this.dialogueState.nodeId]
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
      // 納品後会話完了 → 終了画面へ
      this.endPrototype()
    } else {
      this.dialogueState.nodeId = node.nextNodeId
      this.showCurrentDialogueNode()
    }
  }

  // ────────────────────────────────────────
  // フェーズ遷移
  // ────────────────────────────────────────
  private transitionToRecipe() {
    this.phase = 'recipe'
    this.updateLogButtonVisibility()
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
    this.postDeliveryNodes = getPostDeliveryNodes(outcomeGrade, this.episodeId)
    this.dialogueState.nodeId = getInitialPostDeliveryNodeId(outcomeGrade)

    // キャラクター（依頼人）を表示（立ち絵は依頼人から再開する）
    this.clientArrived = true
    this.portraitTexture = this.episode.characterTexture
    this.charImage.setTexture(this.portraitTexture)
    this.charImage.setVisible(true)

    this.updateLogButtonVisibility()
    this.showCurrentDialogueNode()
  }

  private endPrototype() {
    // エピソード終了画面
    // 操作はボタン限定にする：会話はクリックで読み進める作りのため、
    // 終了画面でも画面クリックで再開できると、読み進める勢いのクリックで
    // 意図せず Ep.1 からやり直しになり、Ep.1 が繰り返される事故になる
    this.phase = 'ended'
    this.endScreenShownAt = this.time.now
    this.messageText.setFontSize(24)
    this.updateLogButtonVisibility()
    this.nextButton.setVisible(false)
    this.characterContainer.setVisible(false)
    this.speakerNameText.setVisible(false)

    // 通常の進行ハンドラを外す（終了画面ではボタン以外を押しても何も起きない）
    this.input.off('pointerdown', this.handlePointerDown, this)

    const buttons = getEndScreenButtons(this.episodeId)
    const hasNext = buttons.some((b) => b.id === 'next')
    const guide = hasNext
      ? '「次の日へ」で翌日の依頼へ進めます。\n「エピソード選択にもどる」でタイトル画面へ戻れます。'
      : '「エピソード選択にもどる」でタイトル画面へ戻れます。'
    this.messageText.setText(`${getEndScreenTitle(this.episodeId)}\n\n${guide}`)

    this.createEndScreenButtons(buttons)
  }

  // ────────────────────────────────────────
  // タイトル画面（エピソード選択）
  //
  // 起動直後と、終了画面で「エピソード選択にもどる」を押したときに表示。
  // ボタンの定義・レイアウトは lib 側（getTitleScreenButtonLayout）。
  // 発火は pointerdown（押した瞬間）、ヒット判定は見た目と分離した
  // Zone で行う（終了画面と同じ方式）。ここでは入力ロックアウトは不要。
  // ────────────────────────────────────────
  private showTitleScreen() {
    const { width, height } = this.scale

    // 会話用 UI は隠す（レシピ／リアクターパネルは初期状態で非表示）
    this.characterContainer.setVisible(false)
    this.messageWindow.setVisible(false)
    this.speakerNameText.setVisible(false)
    this.messageText.setVisible(false)
    this.nextButton.setVisible(false)

    // 背景の上に薄い暗幕を敷いて文字を読みやすくする
    const overlay = this.add.graphics()
    overlay.fillStyle(0x0b0b16, 0.62)
    overlay.fillRect(0, 0, width, height)

    // 見出し
    this.add.text(width / 2, height * 0.18, GAME_TITLE_LABEL, {
      fontSize: '44px',
      color: '#ffd700',
      fontFamily: 'system-ui, sans-serif',
      fontStyle: 'bold',
      letterSpacing: 4,
    }).setOrigin(0.5)

    this.add.text(width / 2, height * 0.18 + 58, 'エピソードを選んでください', {
      fontSize: '20px',
      color: '#cbd5e1',
      fontFamily: 'system-ui, sans-serif',
    }).setOrigin(0.5)

    // エピソード選択ボタン
    const layout = getTitleScreenButtonLayout(width, height)
    layout.forEach(({ episodeId, label, centerX, centerY, width: w, height: h, hitPadding, labelFontSize }) => {
      // 見た目（操作対象にはしない）
      const visual = this.add.container(centerX, centerY)
      const bg = this.add.graphics()
      bg.fillStyle(0x2d6a4f, 1)
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12)
      bg.lineStyle(2, 0x4ade80, 0.9)
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12)
      const labelText = this.add.text(0, 0, label, {
        fontSize: `${labelFontSize}px`,
        color: '#ffffff',
        fontFamily: 'system-ui, sans-serif',
        fontStyle: 'bold',
      }).setOrigin(0.5)
      visual.add([bg, labelText])

      // ヒット判定専用の Zone（見た目より一回り大きく、見た目の手前に置く）
      const zone = this.add.zone(centerX, centerY, w + hitPadding * 2, h + hitPadding * 2)
      zone.setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          visual.setAlpha(0.7)
          this.scene.restart({ gameState: this.state, episodeId })
        })
    })
  }

  // 終了画面専用ボタン群（ボタン以外の場所は反応しない）
  // レイアウトは lib 側（getEndScreenButtonLayout）で定義する：
  // 「次の日へ」は画面中央に単独で大きく、「エピソード選択にもどる」は
  // 右下隅の小ボタンに分離する。横並びだとタップ位置のずれで隅のボタンを
  // 誤って押し得るため、両者を近づけない（2026-12-09 追報告への対策）。
  // 発火は pointerdown（押した瞬間）。ヒットエリアは見た目より広げる。
  //
  // ヒット判定は見た目（Graphics＋Text のコンテナ）とは分離した Zone で
  // 行う。Zone は見た目より一回り大きく、表示リストでも見た目の後
  // （手前）に置く。旧実装はコンテナ自体を操作対象にしていたが、中央の
  // 「次の日へ」だけ当たり判定が不安定という報告があったため、判定専用の
  // オブジェクトに分離して確実に受けるようにした。
  //
  // また、終了画面が出てから END_SCREEN_INPUT_LOCKOUT_MS の間は入力を
  // 一切受け付けない（その間ボタンは薄く表示）。納品後会話をクリックで
  // 読み進める勢いが終了画面に滑り込み、「次へ」ボタンがあった右下の
  // 「エピソード選択にもどる」を誤って押すオーバーシュート事故への対策。
  private createEndScreenButtons(buttons: EndScreenButtonDef[]) {
    const { width, height } = this.scale
    const layout = getEndScreenButtonLayout(buttons, width, height)
    const visuals: Phaser.GameObjects.Container[] = []

    layout.forEach(({ def, centerX, centerY, width: w, height: h, hitPadding, labelFontSize }) => {
      // 見た目（操作対象にはしない）
      const visual = this.add.container(centerX, centerY)

      const bg = this.add.graphics()
      if (def.primary) {
        bg.fillStyle(0x2d6a4f, 1)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12)
        bg.lineStyle(2, 0x4ade80, 0.9)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12)
      } else {
        bg.fillStyle(0x1c2230, 1)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12)
        bg.lineStyle(2, 0x64748b, 0.9)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12)
      }

      const label = this.add.text(0, 0, def.label, {
        fontSize: `${labelFontSize}px`,
        color: def.primary ? '#ffffff' : '#cbd5e1',
        fontFamily: 'system-ui, sans-serif',
        fontStyle: 'bold',
      }).setOrigin(0.5)

      visual.add([bg, label])
      // ロックアウト中は薄く表示し、解除時に通常の明るさへ戻す
      visual.setAlpha(0.45)
      visuals.push(visual)

      // ヒット判定専用の Zone（見た目より一回り大きく、見た目の手前に置く）
      const zone = this.add.zone(centerX, centerY, w + hitPadding * 2, h + hitPadding * 2)
      zone.setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          // ロックアウト中は、読み進める勢いのクリックとして無視する
          if (isEndScreenInputLocked(this.time.now - this.endScreenShownAt)) return
          visual.setAlpha(0.7)
          if (def.targetEpisodeId) {
            this.scene.restart({ gameState: this.state, episodeId: def.targetEpisodeId })
          } else {
            // episodeId 未指定で再起動するとタイトル画面になる
            this.scene.restart({ gameState: this.state })
          }
        })
    })

    // ロックアウト解除：ボタンを通常の明るさに戻す
    this.time.delayedCall(END_SCREEN_INPUT_LOCKOUT_MS, () => {
      visuals.forEach((visual) => visual.setAlpha(1))
    })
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

    const missing = getMissingSelection(this.selectedVerb, this.selectedMaterial, this.selectedOperation)
    if (missing !== null) {
      this.showGuidance(missing)
      return
    }

    // 材料を使うのは動詞が「入れる」のときだけ。それ以外は自動で「追加しない」
    const effectiveMaterial: MaterialId = this.selectedVerb === 'add' ? this.selectedMaterial! : 'none'

    const currentStep = this.recipe.steps[this.attempt.currentStepIndex]
    // ここでは getMissingSelection が null（＝全選択済み）であることを確認済み
    const playerParams = buildStepPlayerParams(
      currentStep,
      effectiveMaterial,
      this.selectedOperation!,
    )
    const severity = classifyStepChoice(
      currentStep,
      effectiveMaterial,
      this.selectedOperation!,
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
        this.attempt = executeStep(this.recipe, this.attempt, playerParams, severity)
        this.selectedMaterial = null
        this.selectedVerb = null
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
    this.selectedVerb = null
    this.selectedOperation = null
    this.isExecutingStep = false
    this.updateRecipePanel()
    this.updateReactorPanel()

    const toast = this.add.text(this.scale.width / 2, this.scale.height / 2, 'やり直し', {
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
      this.stepTitleText.setText('全手順完了')
      this.stepTitleText.setColor('#4ade80')
    } else if (currentStep) {
      this.stepTitleText.setText(`手順${currentStep.id + 1}：${currentStep.label}`)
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

  /** 未選択のまま「手順を実行」が押されたとき、欠けている選択をサマリー位置に一時表示する */
  private showGuidance(missing: MissingSelection) {
    if (!this.guidanceText) return
    const messages: Record<MissingSelection, string> = {
      verb: '操作を選んでください',
      material: '材料を選んでください',
      condition: '条件を選んでください',
    }
    this.guidanceText.setText(messages[missing])
    this.guidanceText.setVisible(true)
    this.selectionSummaryText.setVisible(false)
    this.guidanceTimer?.destroy()
    this.guidanceTimer = this.time.delayedCall(1800, () => this.clearGuidance())
  }

  private clearGuidance() {
    this.guidanceTimer?.destroy()
    this.guidanceTimer = undefined
    this.guidanceText?.setVisible(false)
    this.selectionSummaryText?.setVisible(true)
  }

  private updateActionButton() {
    const isComplete = this.attempt.currentStepIndex >= this.recipe.steps.length
    const isReady = isComplete || (
      this.selectedVerb !== null &&
      this.selectedOperation !== null &&
      (this.selectedVerb !== 'add' || this.selectedMaterial !== null)
    )
    const btn = this.executeButton
    if (!btn) return

    const text = btn.list.find((obj) => obj instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text
    const bg = btn.list.find((obj) => obj instanceof Phaser.GameObjects.Graphics) as Phaser.GameObjects.Graphics

    btn.setAlpha(isReady ? 1 : 0.45)

    if (isComplete) {
      if (text) text.setText('納品する')
      if (bg) {
        bg.clear()
        bg.fillStyle(0x059669, 0.95)
        bg.fillRoundedRect(0, 0, btn.width, btn.height, 8)
        bg.lineStyle(2, 0x4ade80, 0.8)
        bg.strokeRoundedRect(0, 0, btn.width, btn.height, 8)
      }
    } else {
      if (text) text.setText('手順を実行')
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
    this.input.off('wheel', this.onLogWheel, this)
    this.input.keyboard?.removeAllListeners()
    if (this.typewriterTimer) {
      this.typewriterTimer.destroy()
    }
    if (this.bubbleTimer) {
      this.bubbleTimer.destroy()
    }
    if (this.guidanceTimer) {
      this.guidanceTimer.destroy()
    }
  }
}