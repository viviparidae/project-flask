/**
 * episodes.ts — エピソード定義レジストリ
 *
 * CounterScene はこのレジストリ経由でエピソードごとのデータ
 * （本編会話・レシピ・材料選択肢・依頼人の立ち絵）を引く。
 * 新しいエピソードはここに1エントリ追加するだけで組み込める。
 */

import { RECIPE_EP01, RECIPE_EP02, type Recipe } from './recipeEngine'
import { ep01Story, ep02Story, type DialogueNode } from './dialogueEngine'
import { MATERIAL_OPTIONS, MATERIAL_OPTIONS_EP02, type MaterialOption } from './counterAlchemy'

export type EpisodeId = 'ep01' | 'ep02'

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
}

/** 未知のIDは Ep.1 にフォールバックする */
export function getEpisode(id: string | undefined | null): EpisodeDef {
  return id === 'ep02' ? EPISODES.ep02 : EPISODES.ep01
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

const EPISODE_ORDER: EpisodeId[] = ['ep01', 'ep02']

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
