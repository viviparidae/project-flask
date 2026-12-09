/**
 * episodes.ts — エピソード定義レジストリ
 *
 * CounterScene はこのレジストリ経由でエピソードごとのデータ
 * （本編会話・レシピ・材料選択肢・依頼人の立ち絵）を引く。
 * 新しいエピソードはここに1エントリ追加するだけで組み込める。
 */

import { RECIPE_EP01, RECIPE_EP02, RECIPE_EP03, type Recipe } from './recipeEngine'
import { ep01Story, ep02Story, ep03Story, type CharId, type DialogueNode } from './dialogueEngine'
import {
  MATERIAL_OPTIONS,
  MATERIAL_OPTIONS_EP02,
  MATERIAL_OPTIONS_EP03,
  type MaterialOption,
} from './counterAlchemy'

export type EpisodeId = 'ep01' | 'ep02' | 'ep03'

/** キャラクターID → 立ち絵テクスチャキー（差し替えはここだけ） */
export const CHAR_TEXTURES: Record<CharId, string> = {
  gard: 'char-gard',
  nara: 'char-naara',
  hans: 'char-hans',
  leo: 'char-leo',
}

/**
 * 会話ノードから表示すべき立ち絵テクスチャを決める。
 * - ノードに char 指定があればそれを優先する
 * - ハンス／レオの発話ノードでは、その話者の立ち絵にする
 * - それ以外（narrator／錬金術師）は現在の立ち絵を維持する
 */
export function portraitTextureForNode(node: DialogueNode, currentTexture: string): string {
  if (node.char) return CHAR_TEXTURES[node.char] ?? currentTexture
  if (node.speaker === 'hans') return CHAR_TEXTURES.hans
  if (node.speaker === 'leo') return CHAR_TEXTURES.leo
  return currentTexture
}

export type EpisodeDef = {
  id: EpisodeId
  /** このエピソードのレシピ */
  recipe: Recipe
  /** 本編会話ノード */
  story: Record<string, DialogueNode>
  /** 調合画面の材料選択肢 */
  materials: MaterialOption[]
  /** 依頼人の表示名（登場判定に使う） */
  clientName: string
  /** 依頼人の立ち絵テクスチャキー */
  characterTexture: string
}

export const EPISODES: Record<EpisodeId, EpisodeDef> = {
  ep01: {
    id: 'ep01',
    recipe: RECIPE_EP01,
    story: ep01Story,
    materials: MATERIAL_OPTIONS,
    clientName: 'ガルド',
    characterTexture: 'char-gard',
  },
  ep02: {
    id: 'ep02',
    recipe: RECIPE_EP02,
    story: ep02Story,
    materials: MATERIAL_OPTIONS_EP02,
    clientName: 'ナーラ',
    characterTexture: 'char-naara',
  },
  ep03: {
    id: 'ep03',
    recipe: RECIPE_EP03,
    story: ep03Story,
    materials: MATERIAL_OPTIONS_EP03,
    clientName: 'ハンス',
    characterTexture: 'char-hans',
  },
}

/** 未知のIDは Ep.1 にフォールバックする */
export function getEpisode(id: string | undefined | null): EpisodeDef {
  if (id && id in EPISODES) return EPISODES[id as EpisodeId]
  return EPISODES.ep01
}

// ────────────────────────────────────────
// エピソード終了画面のボタン定義
//
// 終了画面の操作はボタン限定とする。会話はクリックで読み進める作りのため、
// 終了画面でも「ボタン以外をクリックしたら最初から」が有効だと、
// 読み進める勢いのクリックで意図せず Ep.1 からやり直しになり、
// Ep.1 が永遠に繰り返される事故になる（2026-12-09 ユーザー報告）。
// CounterScene.endPrototype はここの定義にあるボタンだけを描画し、
// ボタン以外のクリックには一切反応しない。
// ────────────────────────────────────────
export type EndScreenButtonId = 'next' | 'restart'

export interface EndScreenButtonDef {
  id: EndScreenButtonId
  /** ボタンのラベル */
  label: string
  /** このボタンを押したときに開始するエピソード */
  targetEpisodeId: EpisodeId
  /** プライマリ（強調表示）かどうか */
  primary: boolean
}

const EPISODE_ORDER: EpisodeId[] = ['ep01', 'ep02', 'ep03']

/** 終了画面のタイトル（最終話は「プロトタイプ終了」、それ以外は「N日目 終了」） */
export function getEndScreenTitle(episodeId: EpisodeId): string {
  const index = EPISODE_ORDER.indexOf(episodeId)
  const isLast = index === EPISODE_ORDER.length - 1
  return isLast ? '—— プロトタイプ終了 ——' : '—— ' + (index + 1) + '日目 終了 ——'
}

/** 終了画面に並べるボタン。次話がある場合のみ「次の日へ」を含む */
export function getEndScreenButtons(episodeId: EpisodeId): EndScreenButtonDef[] {
  const index = EPISODE_ORDER.indexOf(episodeId)
  const nextId = EPISODE_ORDER[index + 1]
  const buttons: EndScreenButtonDef[] = []
  if (nextId) {
    buttons.push({ id: 'next', label: '次の日へ', targetEpisodeId: nextId, primary: true })
  }
  buttons.push({ id: 'restart', label: '最初からやり直す', targetEpisodeId: 'ep01', primary: false })
  return buttons
}

/**
 * 終了画面が表示されてから入力を受け付けるまでの時間（ms）。
 * 会話はクリックで読み進める作りのため、終了画面が出た直後のクリックは
 * 読み進める勢いが滑り込んだものとして無視する（オーバーシュート対策）。
 */
export const END_SCREEN_INPUT_LOCKOUT_MS = 900

/** 終了画面の表示開始からの経過時間がロックアウト中かどうか */
export function isEndScreenInputLocked(elapsedMs: number): boolean {
  return elapsedMs < END_SCREEN_INPUT_LOCKOUT_MS
}

/** 終了画面ボタンの画面内レイアウト（座標はゲーム内座標） */
export interface EndScreenButtonLayout {
  def: EndScreenButtonDef
  /** ボタン中心の座標 */
  centerX: number
  centerY: number
  /** 見た目のサイズ */
  width: number
  /** 見た目の高さ */
  height: number
  /** ヒットエリアを見た目の四方に広げる量 */
  hitPadding: number
  /** ラベルのフォントサイズ(px) */
  labelFontSize: number
  /** 見た目の矩形 */
  rect: { left: number; top: number; right: number; bottom: number }
}

function makeEndScreenLayout(
  def: EndScreenButtonDef,
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  hitPadding: number,
  labelFontSize: number,
): EndScreenButtonLayout {
  return {
    def,
    centerX,
    centerY,
    width,
    height,
    hitPadding,
    labelFontSize,
    rect: {
      left: centerX - width / 2,
      top: centerY - height / 2,
      right: centerX + width / 2,
      bottom: centerY + height / 2,
    },
  }
}

/**
 * 終了画面のボタンレイアウト。
 *
 * 2026-12-09 追報告「『次の日へ』を押してもガルド（Ep.1）が来る」への対策。
 * 旧レイアウトは2ボタンを横並び（間隔48px）にしていたため、スマホの
 * 実表示（FIT で約0.3倍）では間隔が実質14px程度しかなく、タップ位置の
 * わずかなずれや WebView の座標ずれで「最初からやり直す」を誤タップし得た。
 * - 「次の日へ」は画面中央に単独で大きく置く
 * - 「最初からやり直す」は右下隅の小ボタンにしてプライマリから大きく離す
 * - ボタンが1つだけ（最終話）の場合は中央に大きく置く
 */
export function getEndScreenButtonLayout(
  buttons: EndScreenButtonDef[],
  width: number,
  height: number,
): EndScreenButtonLayout[] {
  return buttons.map((def) => {
    if (def.id === 'restart' && buttons.length > 1) {
      // セカンダリ：右下隅の小ボタン（プライマリから十分に離す）
      const w = 240
      const h = 56
      return makeEndScreenLayout(def, width - 24 - w / 2, height - 24 - h / 2, w, h, 12, 20)
    }
    // プライマリ（または単独ボタン）：画面中央に大きく
    return makeEndScreenLayout(def, width / 2, height * 0.44, 340, 72, 16, 26)
  })
}
