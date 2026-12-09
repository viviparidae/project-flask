import { describe, expect, it } from 'vitest'
import {
  appendLogLine,
  appendLogSeparator,
  armAdvanceSuppress,
  clampLogPageIndex,
  createAdvanceGate,
  createDialogueLog,
  formatLogEntry,
  getLogEntryBlockHeightFromMeasured,
  getLogInitialPageIndex,
  isLogCloseGuardActive,
  LOG_CLOSE_GUARD_MS,
  LOG_ENTRY_GAP_PX,
  LOG_SEPARATOR_BOTTOM_GAP_PX,
  LOG_SEPARATOR_TOP_GAP_PX,
  paginateLogHeights,
  tryAdvanceThroughGate,
  type DialogueLogEntry,
} from '../src/lib/dialogueLog'
import { ep01Story } from '../src/lib/dialogueEngine'
import { getEpisodeDayLabel } from '../src/lib/episodes'

/**
 * [会話ログ（バックログ）のモデル仕様] 2026-12-09 ユーザー要望
 * 「会話のログを見れるようにして」。
 *
 * - 会話が1行表示されるたびに、その行をログへ記録する（表示順＝記録順）
 * - 本文は逐語的に記録・表示する（行頭のダッシュ等の記号も落とさない）
 * - ナレーションは名前なし、発話は「名前：本文」で表示する
 * - エピソード（日）が始まるたびに「―― N日目 ――」の区切りを差し込む
 * - ログはエピソードをまたいで蓄積される（ページセッション中保持）
 * - 表示はページ分割方式：表示領域に収まるページへ分割し、現在の
 *   ページだけを描画する（マスク／スクロールには依存しない）
 * - ページ分割の高さは見積もらない。シーン側が実 Text で実測した
 *   ブロック高を、高さベースの分割器（paginateLogHeights）へ渡す
 * - 会話進行はゲートキーパーを通し、ログ開閉クリックの余波を
 *   消費型フラグで1回だけ飲み込む
 */

const line = (text: string, speakerName: string | null = null): DialogueLogEntry => ({
  kind: 'line',
  speakerName,
  text,
})
const separator = (label: string): DialogueLogEntry => ({ kind: 'separator', label })

describe('会話ログの記録', () => {
  it('表示した順に記録される', () => {
    const log = createDialogueLog()
    appendLogLine(log, { speaker: 'gard', speakerName: 'ガルド', text: '一行目' })
    appendLogLine(log, { speaker: '錬金術師', speakerName: '（錬金術師）', text: '二行目' })
    appendLogLine(log, { speaker: 'narrator', speakerName: '——', text: '三行目' })

    expect(log.entries).toHaveLength(3)
    expect(log.entries.map((e) => (e.kind === 'line' ? e.text : ''))).toEqual([
      '一行目',
      '二行目',
      '三行目',
    ])
  })

  it('ナレーションは名前なし（null）として記録される', () => {
    const log = createDialogueLog()
    appendLogLine(log, { speaker: 'narrator', speakerName: '——', text: '地の文' })

    const entry = log.entries[0] as Extract<DialogueLogEntry, { kind: 'line' }>
    expect(entry.speakerName).toBeNull()
  })

  it('実際の Ep.1 会話データでも名前付けが正しい', () => {
    const log = createDialogueLog()
    appendLogLine(log, ep01Story.s01) // narrator
    appendLogLine(log, ep01Story.s03) // gard

    const [first, second] = log.entries as Extract<DialogueLogEntry, { kind: 'line' }>[]
    expect(first.speakerName).toBeNull()
    expect(second.speakerName).toBe('ガルド')
    expect(second.text).toBe(ep01Story.s03.text)
  })

  it('行頭のダッシュも含め、本文は逐語的に記録・表示される', () => {
    const log = createDialogueLog()
    // ナレーション（行頭 ―――）：プレフィックスなしで一字も落とさない
    appendLogLine(log, {
      speaker: 'narrator',
      speakerName: '——',
      text: '―――その夜、港は静まり返っていた。',
    })
    // 実データの行頭ダッシュ行（Ep.1 s08）も原文どおり保持する
    appendLogLine(log, ep01Story.s08)

    const [narration, real] = log.entries as Extract<DialogueLogEntry, { kind: 'line' }>[]
    expect(formatLogEntry(narration)).toBe('―――その夜、港は静まり返っていた。')
    expect(real.text).toBe(ep01Story.s08.text)
    expect(real.text.startsWith('——')).toBe(true)
    expect(formatLogEntry(real)).toBe(`（錬金術師）：${ep01Story.s08.text}`)
  })

  it('エピソードをまたいで蓄積され、区切りが間に差し込まれる', () => {
    const log = createDialogueLog()
    appendLogSeparator(log, `―― ${getEpisodeDayLabel('ep01')} ――`)
    appendLogLine(log, { speaker: 'gard', speakerName: 'ガルド', text: '1日目の行' })
    appendLogSeparator(log, `―― ${getEpisodeDayLabel('ep02')} ――`)
    appendLogLine(log, { speaker: 'nara', speakerName: 'ナーラ', text: '2日目の行' })

    expect(log.entries.map((e) => e.kind)).toEqual(['separator', 'line', 'separator', 'line'])
    expect(log.entries[0]).toEqual({ kind: 'separator', label: '―― 1日目 ――' })
    expect(log.entries[2]).toEqual({ kind: 'separator', label: '―― 2日目 ――' })
  })
})

describe('会話ログの表示整形', () => {
  it('発話は「名前：本文」になる', () => {
    expect(formatLogEntry({ kind: 'line', speakerName: 'ガルド', text: '頼みがある' })).toBe(
      'ガルド：頼みがある',
    )
  })

  it('ナレーションは本文のみ（名前プレフィックスなし）', () => {
    expect(formatLogEntry({ kind: 'line', speakerName: null, text: '夕風が吹き込んだ' })).toBe(
      '夕風が吹き込んだ',
    )
  })

  it('区切りはラベルそのまま', () => {
    expect(formatLogEntry({ kind: 'separator', label: '―― 2日目 ――' })).toBe('―― 2日目 ――')
  })
})

describe('エピソードの日ラベル', () => {
  it('話数から「N日目」が引ける', () => {
    expect(getEpisodeDayLabel('ep01')).toBe('1日目')
    expect(getEpisodeDayLabel('ep02')).toBe('2日目')
    expect(getEpisodeDayLabel('ep03')).toBe('3日目')
  })
})

describe('実測高からブロック高を求める', () => {
  it('通常エントリは実測高＋下間隔', () => {
    expect(getLogEntryBlockHeightFromMeasured(line('あ'), 20)).toBe(20 + LOG_ENTRY_GAP_PX)
    // 複数行に折り返された実測高も、そのまま素通しされる
    expect(getLogEntryBlockHeightFromMeasured(line('長い本文'), 68)).toBe(68 + LOG_ENTRY_GAP_PX)
  })

  it('区切りは実測高＋上間隔＋下間隔', () => {
    expect(getLogEntryBlockHeightFromMeasured(separator('―― 1日目 ――'), 20)).toBe(
      LOG_SEPARATOR_TOP_GAP_PX + 20 + LOG_SEPARATOR_BOTTOM_GAP_PX,
    )
  })
})

describe('ログのページ分割（実測高ベース）', () => {
  it('空の入力は空の1ページになる', () => {
    const pages = paginateLogHeights([], 500)
    expect(pages).toEqual([{ entryIndices: [], heightPx: 0 }])
    expect(getLogInitialPageIndex(pages.length)).toBe(0)
  })

  it('ちょうど表示領域の高さに収まる場合は1ページに収まる（境界値）', () => {
    const pages = paginateLogHeights([34, 34], 68)
    expect(pages).toHaveLength(1)
    expect(pages[0].entryIndices).toEqual([0, 1])
    expect(pages[0].heightPx).toBe(68)
  })

  it('1px はみ出すブロックは次のページへ送られる（境界値）', () => {
    const pages = paginateLogHeights([34, 35], 68)
    expect(pages).toHaveLength(2)
    expect(pages[0].entryIndices).toEqual([0])
    expect(pages[0].heightPx).toBe(34)
    expect(pages[1].entryIndices).toEqual([1])
    expect(pages[1].heightPx).toBe(35)
  })

  it('複数ページでも順序と全件カバーが保たれる', () => {
    const pages = paginateLogHeights([34, 34, 34, 34, 34], 68) // 1ページ2件まで
    expect(pages.map((p) => p.entryIndices)).toEqual([[0, 1], [2, 3], [4]])
    expect(pages.flatMap((p) => p.entryIndices)).toEqual([0, 1, 2, 3, 4])
  })

  it('1件だけで表示領域を超えるブロックは単独ページになる', () => {
    const pages = paginateLogHeights([58], 30)
    expect(pages).toHaveLength(1)
    expect(pages[0].entryIndices).toEqual([0])
    expect(pages[0].heightPx).toBe(58)
  })

  it('大きなブロックが混ざっても、前後はそれぞれ独立したページに収まる', () => {
    const pages = paginateLogHeights([20, 100, 20], 50)
    expect(pages.map((p) => p.entryIndices)).toEqual([[0], [1], [2]])
    expect(pages.map((p) => p.heightPx)).toEqual([20, 100, 20])
  })

  it('開いたときは最終ページ（最新の行）が初期ページになる', () => {
    expect(getLogInitialPageIndex(1)).toBe(0)
    expect(getLogInitialPageIndex(3)).toBe(2)
    expect(getLogInitialPageIndex(0)).toBe(0)
  })

  it('ページ番号は範囲内に収まる（境界値）', () => {
    expect(clampLogPageIndex(-1, 3)).toBe(0)
    expect(clampLogPageIndex(0, 3)).toBe(0)
    expect(clampLogPageIndex(2, 3)).toBe(2)
    expect(clampLogPageIndex(5, 0)).toBe(0)
  })
})

describe('会話進行のゲートキーパー', () => {
  it('通常時は進行できる', () => {
    const gate = createAdvanceGate()
    expect(tryAdvanceThroughGate(gate, false)).toBe(true)
  })

  it('ログ表示中は進行できず、フラグは消費されない', () => {
    const gate = createAdvanceGate()
    armAdvanceSuppress(gate)
    expect(tryAdvanceThroughGate(gate, true)).toBe(false)
    expect(gate.suppressNext).toBe(true)
  })

  it('武装されたフラグはちょうど1回だけ進行を飲み込む', () => {
    const gate = createAdvanceGate()
    armAdvanceSuppress(gate)
    expect(tryAdvanceThroughGate(gate, false)).toBe(false)
    expect(gate.suppressNext).toBe(false)
    // 次の（意図した）入力は通常どおり進める
    expect(tryAdvanceThroughGate(gate, false)).toBe(true)
  })

  it('開く→閉じるの一連の余波はそれぞれ1回ずつ飲み込まれる', () => {
    const gate = createAdvanceGate()
    // 開くクリックの余波：開いた直後は logOpen = true で遮断される
    armAdvanceSuppress(gate)
    expect(tryAdvanceThroughGate(gate, true)).toBe(false)
    // 閉じるクリックの余波：logOpen = false に戻っているがフラグで飲み込む
    armAdvanceSuppress(gate)
    expect(tryAdvanceThroughGate(gate, false)).toBe(false)
    // 以後の意図したクリックは進む
    expect(tryAdvanceThroughGate(gate, false)).toBe(true)
  })
})

describe('ログを閉じた直後のガード（保険）', () => {
  it('ガード時間は 250ms', () => {
    expect(LOG_CLOSE_GUARD_MS).toBe(250)
  })

  it('未記録（closedAt = 0）はガード外', () => {
    expect(isLogCloseGuardActive(0, 1000)).toBe(false)
  })

  it('閉じた直後からガード時間内はガード中（境界値）', () => {
    expect(isLogCloseGuardActive(1000, 1000)).toBe(true)
    expect(isLogCloseGuardActive(1000, 1000 + LOG_CLOSE_GUARD_MS - 1)).toBe(true)
  })

  it('ガード時間を過ぎたらガード外（境界値）', () => {
    expect(isLogCloseGuardActive(1000, 1000 + LOG_CLOSE_GUARD_MS)).toBe(false)
    expect(isLogCloseGuardActive(1000, 1000 + LOG_CLOSE_GUARD_MS + 1)).toBe(false)
  })

  it('時計が巻き戻った場合（now < closedAt）はガード外', () => {
    expect(isLogCloseGuardActive(1000, 999)).toBe(false)
  })
})
