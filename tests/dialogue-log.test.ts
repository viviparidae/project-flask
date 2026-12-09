import { describe, expect, it } from 'vitest'
import {
  appendLogLine,
  appendLogSeparator,
  clampLogScroll,
  createDialogueLog,
  formatLogEntry,
  getLogMaxScroll,
  isLogCloseGuardActive,
  LOG_CLOSE_GUARD_MS,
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
 */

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

describe('ログのスクロール範囲', () => {
  it('内容が表示領域に収まる場合はスクロール量 0', () => {
    expect(getLogMaxScroll(300, 500)).toBe(0)
    expect(clampLogScroll(100, 300, 500)).toBe(0)
  })

  it('内容がはみ出す場合は差分が最大スクロール量', () => {
    expect(getLogMaxScroll(900, 500)).toBe(400)
  })

  it('スクロール量は [0, maxScroll] に収まる（境界値）', () => {
    expect(clampLogScroll(-1, 900, 500)).toBe(0)
    expect(clampLogScroll(0, 900, 500)).toBe(0)
    expect(clampLogScroll(399, 900, 500)).toBe(399)
    expect(clampLogScroll(400, 900, 500)).toBe(400)
    expect(clampLogScroll(401, 900, 500)).toBe(400)
  })
})

describe('ログを閉じた直後のガード', () => {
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
