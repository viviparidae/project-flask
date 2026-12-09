/**
 * dialogueLog.ts — 会話ログ（バックログ）のモデル
 *
 * VA-11 Hall-A 風の「ログ」機能のための、表示済み会話の記録モデル。
 * 会話が1行表示されるたびに記録し、エピソード（日）が始まるたびに
 * 区切りを差し込む。ログはページセッションの間だけ保持され
 * （リロードで消える）、エピソードをまたいで蓄積される。
 *
 * 表示は「ページ分割（ページネーション）」方式：
 * ログ全体を、パネルの表示領域に収まるページ単位へ事前に分割し、
 * 描画側（CounterScene）は現在のページのエントリだけを実オブジェクト
 * として生成する。非表示ページのエントリはオブジェクト自体が存在
 * しないため、マスクやスクロールに頼らずとも、構造的にパネルの外へ
 * はみ出すことはない。
 *
 * また、会話進行入力の「ゲートキーパー」もここに置く：
 * ログを開く／閉じる操作のクリックは、ゲームオブジェクト側の
 * ハンドラの後にシーン全体の pointerdown ハンドラへも到達するため、
 * そのままでは会話が1行進んでしまう。開閉時に「次の進行入力を
 * 1回だけ飲み込む」フラグを仕込み、ゲートキーパーが消費することで、
 * 時刻（タイミング）に依存せず漏れを防ぐ。
 */

import type { DialogueNode } from './dialogueEngine'

export type DialogueLogEntry =
  | { kind: 'line'; speakerName: string | null; text: string }
  | { kind: 'separator'; label: string }

export interface DialogueLog {
  entries: DialogueLogEntry[]
}

export function createDialogueLog(): DialogueLog {
  return { entries: [] }
}

/**
 * 会話ノード1行分をログに記録する。
 * ナレーション（speaker === 'narrator'）は名前なし（speakerName: null）とし、
 * ログ表示では名前プレフィックスを付けない。
 */
export function appendLogLine(
  log: DialogueLog,
  node: Pick<DialogueNode, 'speaker' | 'speakerName' | 'text'>,
): void {
  log.entries.push({
    kind: 'line',
    speakerName: node.speaker === 'narrator' ? null : node.speakerName,
    text: node.text,
  })
}

/** エピソード開始時の区切り（例：「―― 2日目 ――」）を記録する */
export function appendLogSeparator(log: DialogueLog, label: string): void {
  log.entries.push({ kind: 'separator', label })
}

/**
 * ログ1件の表示文字列。
 * - 発話： 「名前：本文」
 * - ナレーション： 本文のみ
 * - 区切り： ラベルそのまま
 */
export function formatLogEntry(entry: DialogueLogEntry): string {
  if (entry.kind === 'separator') return entry.label
  return entry.speakerName ? `${entry.speakerName}：${entry.text}` : entry.text
}

// ────────────────────────────────────────
// ページ分割のための寸法モデル
//
// ログ表示のフォント metrics（CounterScene の描画と一致させる）：
// 本文 20px、行間（lineSpacing）4px → 1行の高さは 24px。
// Phaser の Text の実高さは n 行で 24n - 4 px になるため、
// ここでは行高を 24n と見積もる（常に実描画以上＝安全側）。
// ────────────────────────────────────────

/** ログ本文のフォントサイズ (px) */
export const LOG_FONT_SIZE_PX = 20
/** ログ本文の行間 (px) */
export const LOG_LINE_SPACING_PX = 4
/** ログ本文の1行分の高さ (px) */
export const LOG_LINE_HEIGHT_PX = LOG_FONT_SIZE_PX + LOG_LINE_SPACING_PX
/** 通常エントリの下に空ける間隔 (px) */
export const LOG_ENTRY_GAP_PX = 10
/** 区切りエントリの上に空ける間隔 (px) */
export const LOG_SEPARATOR_TOP_GAP_PX = 6
/** 区切りエントリの下に空ける間隔 (px) */
export const LOG_SEPARATOR_BOTTOM_GAP_PX = 16

/**
 * ログ表示フォントにおける1文字の占有幅 (px)。
 * 全角文字はフォントサイズと同幅、半角文字はその半分、
 * 半角スペースは 0.3 倍として見積もる（実描画より狭く見積もらない
 * 安全側の近似。日本語本文の大半は全角＝等幅で正確に一致する）。
 */
function logCharWidthPx(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0
  if (cp === 0x20) return LOG_FONT_SIZE_PX * 0.3
  if (
    (cp >= 0x1100 && cp <= 0x115f) || // ハングル字母
    (cp >= 0x2e80 && cp <= 0xa4cf) || // CJK 部首〜漢字・かな
    (cp >= 0xac00 && cp <= 0xd7a3) || // ハングル音節
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK 互換漢字
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK 互換形
    (cp >= 0xff00 && cp <= 0xff60) || // 全角英数・記号
    (cp >= 0xffe0 && cp <= 0xffe6) || // 全角記号
    cp === 0x2014 || // —（em dash）
    cp === 0x2015 || // ―（horizontal bar）
    cp >= 0x20000 // CJK 拡張 B 以降
  ) {
    return LOG_FONT_SIZE_PX
  }
  return LOG_FONT_SIZE_PX / 2
}

/** 文字列の表示幅 (px) の見積もり */
export function measureLogTextWidthPx(text: string): number {
  let width = 0
  for (const ch of text) width += logCharWidthPx(ch)
  return width
}

/**
 * '\n' を含まない1セグメントが、幅 maxWidthPx で何行に折り返されるか。
 * 英単語は途中で割らない（単語単体が幅を超える場合のみ文字単位で割る）。
 * 全角文字とスペースの直後は折り返し可能位置とする。
 */
function countSegmentLines(segment: string, maxWidthPx: number): number {
  const chars = [...segment]
  if (chars.length === 0) return 1
  const widths = chars.map(logCharWidthPx)
  const prefix: number[] = [0]
  for (const w of widths) prefix.push(prefix[prefix.length - 1] + w)
  const rangeWidth = (from: number, toExclusive: number) => prefix[toExclusive] - prefix[from]

  let lines = 1
  let lineStart = 0
  let lastBreak = -1 // 折り返し可能位置（この位置で改行できる＝次行の開始候補）
  let i = 0
  while (i < chars.length) {
    if (rangeWidth(lineStart, i + 1) > maxWidthPx && i > lineStart) {
      if (chars[i] === ' ') {
        // 行に収まらないスペース自体が改行位置になる（スペースは捨てる）
        lines++
        lineStart = i + 1
        lastBreak = -1
        i++
        continue
      }
      if (lastBreak > lineStart) {
        lines++
        lineStart = lastBreak
        while (lineStart < chars.length && chars[lineStart] === ' ') lineStart++
        lastBreak = -1
        continue // 同じ文字を新しい行で再評価する
      }
      // 折り返し可能位置がない（長い英単語など）→ 文字の直前で強制改行
      lines++
      lineStart = i
      lastBreak = -1
      continue
    }
    if (chars[i] === ' ' || logCharWidthPx(chars[i]) >= LOG_FONT_SIZE_PX) {
      lastBreak = i + 1
    }
    i++
  }
  return lines
}

/**
 * テキストが幅 maxWidthPx で折り返されたときの行数。
 * '\n' は強制改行として数える。
 */
export function countWrappedLines(text: string, maxWidthPx: number): number {
  if (maxWidthPx <= 0) return 1
  let total = 0
  for (const segment of text.split('\n')) {
    total += countSegmentLines(segment, maxWidthPx)
  }
  return total
}

/** エントリ1件の折り返し後の行数 */
export function getLogEntryLineCount(entry: DialogueLogEntry, viewWidthPx: number): number {
  return countWrappedLines(formatLogEntry(entry), viewWidthPx)
}

/**
 * エントリ1件がページ内で占有する縦幅 (px)。
 * 本文ブロック（行数 × 行高）＋前後の間隔を含む。
 * 実描画の高さ（24n - 4）より常に大きく見積もる安全側の値。
 */
export function getLogEntryBlockHeight(entry: DialogueLogEntry, viewWidthPx: number): number {
  const lines = getLogEntryLineCount(entry, viewWidthPx)
  if (entry.kind === 'separator') {
    return LOG_SEPARATOR_TOP_GAP_PX + lines * LOG_LINE_HEIGHT_PX + LOG_SEPARATOR_BOTTOM_GAP_PX
  }
  return lines * LOG_LINE_HEIGHT_PX + LOG_ENTRY_GAP_PX
}

/** ページ内でのエントリ本文の描画開始オフセット (px)。区切りは上間隔の分だけ下げる */
export function getLogEntryTextOffsetYPx(entry: DialogueLogEntry): number {
  return entry.kind === 'separator' ? LOG_SEPARATOR_TOP_GAP_PX : 0
}

// ────────────────────────────────────────
// ページ分割
// ────────────────────────────────────────

/** ログの1ページ分（収録エントリのインデックス列と総高） */
export interface LogPage {
  entryIndices: number[]
  heightPx: number
}

/**
 * ログ全体を表示領域（viewWidthPx × viewHeightPx）に収まるページへ
 * 順序を保ったまま分割する。
 * - 1ページに収まるエントリは詰め込み、はみ出すエントリから次ページへ送る
 * - ちょうど表示領域の高さと一致する場合はそのページに収まる
 * - 1件だけで表示領域を超えるエントリは、単独で1ページを成す
 *   （現実の会話行では起こらないが、無限ループ回避のための規則）
 * - 空のログは「空の1ページ」を返す（ページ表示を 1 / 1 と扱える）
 */
export function paginateLogEntries(
  entries: DialogueLogEntry[],
  viewWidthPx: number,
  viewHeightPx: number,
): LogPage[] {
  if (entries.length === 0) return [{ entryIndices: [], heightPx: 0 }]
  const pages: LogPage[] = []
  let current: number[] = []
  let usedPx = 0
  entries.forEach((entry, index) => {
    const blockPx = getLogEntryBlockHeight(entry, viewWidthPx)
    if (current.length > 0 && usedPx + blockPx > viewHeightPx) {
      pages.push({ entryIndices: current, heightPx: usedPx })
      current = []
      usedPx = 0
    }
    current.push(index)
    usedPx += blockPx
  })
  if (current.length > 0) pages.push({ entryIndices: current, heightPx: usedPx })
  return pages
}

/** ページ番号を [0, pageCount - 1] に収める（pageCount が 0 以下なら 0） */
export function clampLogPageIndex(pageIndex: number, pageCount: number): number {
  if (pageCount <= 0) return 0
  return Math.min(Math.max(0, pageIndex), pageCount - 1)
}

/** ログを開いたときに最初に表示するページ（最新の行がある最終ページ） */
export function getLogInitialPageIndex(pageCount: number): number {
  return clampLogPageIndex(pageCount - 1, pageCount)
}

// ────────────────────────────────────────
// 会話進行のゲートキーパー
//
// ログの開閉はゲームオブジェクト（Zone）の pointerdown で処理され、
// その後、同じクリックがシーン全体の pointerdown ハンドラにも到達する。
// 開閉のたびに「次の進行入力を1回だけ飲み込む」フラグを立てておき、
// 会話進行の入口をすべてこのゲートキーパーに集約することで、
// 時刻に依存せず、漏れたクリックを正確に1回だけ無効化する。
// ────────────────────────────────────────

/** 進行抑止フラグの状態 */
export interface AdvanceGate {
  suppressNext: boolean
}

export function createAdvanceGate(): AdvanceGate {
  return { suppressNext: false }
}

/** 次の進行入力を1回だけ飲み込むよう予約する（ログの開閉時に呼ぶ） */
export function armAdvanceSuppress(gate: AdvanceGate): void {
  gate.suppressNext = true
}

/**
 * 会話を進めてよいかを判定する。
 * - ログ表示中は常に不可（フラグは消費しない）
 * - 抑止フラグが立っている場合は消費して不可（ちょうど1回だけ飲み込む）
 * - それ以外は可
 */
export function tryAdvanceThroughGate(gate: AdvanceGate, logOpen: boolean): boolean {
  if (logOpen) return false
  if (gate.suppressNext) {
    gate.suppressNext = false
    return false
  }
  return true
}

// ────────────────────────────────────────
// ログを閉じた直後の時間ガード（保険として併用）
// ────────────────────────────────────────

/**
 * ログを閉じた直後、会話進行入力を抑止するガード時間 (ms)。
 * 主防御はゲートキーパーの消費型フラグで、これは保険。
 */
export const LOG_CLOSE_GUARD_MS = 250

/**
 * ログを閉じた時刻 closedAt からガード時間内かどうか。
 * closedAt が 0 以下（未記録）の場合と、時計が巻き戻った
 * （now < closedAt）場合はガード外として扱う。
 */
export function isLogCloseGuardActive(closedAt: number, now: number): boolean {
  if (closedAt <= 0) return false
  const elapsed = now - closedAt
  return elapsed >= 0 && elapsed < LOG_CLOSE_GUARD_MS
}
