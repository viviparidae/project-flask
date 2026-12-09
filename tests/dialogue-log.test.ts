import { describe, expect, it } from 'vitest'
import {
  appendLogLine,
  appendLogSeparator,
  armAdvanceSuppress,
  clampLogPageIndex,
  countWrappedLines,
  createAdvanceGate,
  createDialogueLog,
  formatLogEntry,
  getLogEntryBlockHeight,
  getLogInitialPageIndex,
  getLogEntryLineCount,
  isLogCloseGuardActive,
  LOG_CLOSE_GUARD_MS,
  measureLogTextWidthPx,
  paginateLogEntries,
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
 * - ナレーションは名前なし、発話は「名前：本文」で表示する
 * - エピソード（日）が始まるたびに「―― N日目 ――」の区切りを差し込む
 * - ログはエピソードをまたいで蓄積される（ページセッション中保持）
 * - 表示はページ分割方式：表示領域に収まるページへ分割し、現在の
 *   ページだけを描画する（マスク／スクロールには依存しない）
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

describe('ログの折り返し見積もり', () => {
  it('全角は 20px、半角は 10px、半角スペースは 6px で測る', () => {
    expect(measureLogTextWidthPx('あ')).toBe(20)
    expect(measureLogTextWidthPx('a')).toBe(10)
    expect(measureLogTextWidthPx('あa ')).toBe(36)
    expect(measureLogTextWidthPx('')).toBe(0)
  })

  it('全角文字列は幅に収まる文字数で折り返される', () => {
    expect(countWrappedLines('ああ', 40)).toBe(1) // 2文字 × 20px = 40 でちょうど収まる
    expect(countWrappedLines('あああ', 40)).toBe(2)
    expect(countWrappedLines('あああああ', 40)).toBe(3)
  })

  it('英単語は途中で割らず、スペース位置で折り返す', () => {
    expect(countWrappedLines('hello world', 110)).toBe(1) // 50 + 6 + 50 = 106
    expect(countWrappedLines('hello world', 55)).toBe(2) // 'hello' / 'world'
  })

  it('幅を超える英単語単体は文字単位で割る', () => {
    expect(countWrappedLines('abcdefghij', 30)).toBe(4) // 3文字 × 3行 + 1文字
  })

  it('改行コードは強制改行として数える', () => {
    expect(countWrappedLines('あ\nあ', 1000)).toBe(2)
    expect(countWrappedLines('', 100)).toBe(1)
  })

  it('エントリの行数とブロック高（本文＋間隔）', () => {
    // 1行の発話： 24 + 10 = 34
    expect(getLogEntryLineCount(line('あ'), 1000)).toBe(1)
    expect(getLogEntryBlockHeight(line('あ'), 1000)).toBe(34)
    // 区切り： 上間隔 6 + 24 + 下間隔 16 = 46
    expect(getLogEntryBlockHeight(separator('―― 1日目 ――'), 1000)).toBe(46)
    // 折り返して2行になる発話： 48 + 10 = 58
    expect(getLogEntryBlockHeight(line('あああ'), 40)).toBe(58)
  })
})

describe('ログのページ分割', () => {
  it('空のログは空の1ページになる', () => {
    const pages = paginateLogEntries([], 1000, 500)
    expect(pages).toEqual([{ entryIndices: [], heightPx: 0 }])
    expect(getLogInitialPageIndex(pages.length)).toBe(0)
  })

  it('ちょうど表示領域の高さに収まる場合は1ページに収まる（境界値）', () => {
    // 1行エントリのブロック高は 34。2件で 68 = viewHeight と一致
    const pages = paginateLogEntries([line('あ'), line('い')], 1000, 68)
    expect(pages).toHaveLength(1)
    expect(pages[0].entryIndices).toEqual([0, 1])
    expect(pages[0].heightPx).toBe(68)
  })

  it('1行はみ出すエントリは次のページへ送られる（境界値）', () => {
    // 幅 100 → 1行5文字。10文字の行は2行（ブロック高 58）
    const entries = [line('あ'), line('ああああああああああ')]
    const pages = paginateLogEntries(entries, 100, 68)
    expect(pages).toHaveLength(2)
    expect(pages[0].entryIndices).toEqual([0])
    expect(pages[1].entryIndices).toEqual([1])
    expect(pages[1].heightPx).toBe(58)
  })

  it('複数ページでも順序と全件カバーが保たれる', () => {
    const entries = [line('あ'), line('い'), line('う'), line('え'), line('お')]
    const pages = paginateLogEntries(entries, 1000, 68) // 1ページ2件まで
    expect(pages.map((p) => p.entryIndices)).toEqual([[0, 1], [2, 3], [4]])
    expect(pages.flatMap((p) => p.entryIndices)).toEqual([0, 1, 2, 3, 4])
  })

  it('1件だけで表示領域を超えるエントリは単独ページになる', () => {
    const pages = paginateLogEntries([line('あああ')], 40, 30) // ブロック高 58 > 30
    expect(pages).toHaveLength(1)
    expect(pages[0].entryIndices).toEqual([0])
    expect(pages[0].heightPx).toBe(58)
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
    expect(clampLogPageIndex(3, 3)).toBe(2)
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
