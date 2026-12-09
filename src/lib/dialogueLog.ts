/**
 * dialogueLog.ts — 会話ログ（バックログ）のモデル
 *
 * VA-11 Hall-A 風の「ログ」機能のための、表示済み会話の記録モデル。
 * 会話が1行表示されるたびに記録し、エピソード（日）が始まるたびに
 * 区切りを差し込む。ログはページセッションの間だけ保持され
 * （リロードで消える）、エピソードをまたいで蓄積される。
 *
 * 描画は CounterScene 側の責務で、ここは記録と整形だけを持つ。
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

/** ログ内容の最大スクロール量（内容が表示領域に収まる場合は 0） */
export function getLogMaxScroll(contentHeight: number, viewHeight: number): number {
  return Math.max(0, contentHeight - viewHeight)
}

/** スクロール量を表示可能な範囲 [0, maxScroll] に収める */
export function clampLogScroll(scrollY: number, contentHeight: number, viewHeight: number): number {
  return Math.min(Math.max(0, scrollY), getLogMaxScroll(contentHeight, viewHeight))
}

/**
 * ログを閉じた直後、会話進行入力を抑止するガード時間 (ms)。
 *
 * 「閉じる」ボタンの pointerdown は、シーン全体の pointerdown
 * ハンドラより先に処理される。そのため閉じた瞬間に logOpen が
 * false へ戻り、同じクリックが会話進行ハンドラにも届いて会話が
 * 1行進んでしまう。閉じた時刻からこの時間内は会話進行入力を
 * 無視することで、閉じるクリックの漏れを防ぐ。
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
