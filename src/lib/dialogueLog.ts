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
 * ページ分割に使う高さは「見積もり」では決めない。文字幅モデルによる
 * 折り返し行数の推定は Phaser の実際の折り返しと一致せず、中間の
 * ページで次エントリに重なる不具合が出たため、シーン側がログ表示と
 * 同一設定の Text オブジェクトで各エントリの実高さを実測し、その
 * 実測値（＋ここで定義する間隔）を lib の高さベース分割器へ渡す。
 * 実測と描画が同一設定である限り、重なりは構造的に起こらない。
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
 * 本文は一切加工せず、ノードの文字列を逐語的に保存する
 * （行頭のダッシュ等の記号もそのまま残す）。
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
 * 本文には手を加えない（トリム等は行わない）。
 */
export function formatLogEntry(entry: DialogueLogEntry): string {
  if (entry.kind === 'separator') return entry.label
  return entry.speakerName ? `${entry.speakerName}：${entry.text}` : entry.text
}

// ────────────────────────────────────────
// エントリの縦方向レイアウト規則（間隔のみ lib で定義する）
//
// 高さそのものはここでは推定しない。シーン側がログ表示と同一設定の
// Phaser Text で各エントリ本文の実高さを実測し、以下の間隔を加えた
// 「ブロック高」をページ分割器へ渡す。
// ────────────────────────────────────────

/** 通常エントリの下に空ける間隔 (px) */
export const LOG_ENTRY_GAP_PX = 10
/** 区切りエントリの上に空ける間隔 (px) */
export const LOG_SEPARATOR_TOP_GAP_PX = 6
/** 区切りエントリの下に空ける間隔 (px) */
export const LOG_SEPARATOR_BOTTOM_GAP_PX = 16

/**
 * 実測した本文の高さから、ページ内でエントリ1件が占有する
 * 縦幅（ブロック高）を求める。本文ブロック＋前後の間隔を含む。
 */
export function getLogEntryBlockHeightFromMeasured(
  entry: DialogueLogEntry,
  measuredTextHeightPx: number,
): number {
  if (entry.kind === 'separator') {
    return LOG_SEPARATOR_TOP_GAP_PX + measuredTextHeightPx + LOG_SEPARATOR_BOTTOM_GAP_PX
  }
  return measuredTextHeightPx + LOG_ENTRY_GAP_PX
}

/** ページ内でのエントリ本文の描画開始オフセット (px)。区切りは上間隔の分だけ下げる */
export function getLogEntryTextOffsetYPx(entry: DialogueLogEntry): number {
  return entry.kind === 'separator' ? LOG_SEPARATOR_TOP_GAP_PX : 0
}

// ────────────────────────────────────────
// ページ分割（実測ブロック高ベース）
// ────────────────────────────────────────

/** ログの1ページ分（収録エントリのインデックス列と総高） */
export interface LogPage {
  entryIndices: number[]
  heightPx: number
}

/**
 * エントリごとのブロック高（実測済み）の列を、表示領域の高さに
 * 収まるページへ順序を保ったまま分割する。
 * - 1ページに収まるエントリは詰め込み、はみ出すエントリから次ページへ送る
 * - ちょうど表示領域の高さと一致する場合はそのページに収まる
 * - 1件だけで表示領域を超えるブロックは、単独で1ページを成す
 *   （無限ループ回避のための規則）
 * - 空の入力は「空の1ページ」を返す（ページ表示を 1 / 1 と扱える）
 */
export function paginateLogHeights(blockHeightsPx: number[], viewHeightPx: number): LogPage[] {
  if (blockHeightsPx.length === 0) return [{ entryIndices: [], heightPx: 0 }]
  const pages: LogPage[] = []
  let current: number[] = []
  let usedPx = 0
  blockHeightsPx.forEach((blockPx, index) => {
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
