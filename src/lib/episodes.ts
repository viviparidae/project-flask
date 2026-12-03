/**
 * episodes.ts — エピソード定義レジストリ
 *
 * CounterScene はこのレジストリ経由でエピソードごとのデータ
 * （本編会話・レシピ・材料選択肢・依頼人の立ち絵・再訪の有無）を引く。
 * 新しいエピソードはここに1エントリ追加するだけで組み込める。
 */

import { RECIPE_EP01, RECIPE_EP02, type Recipe } from './recipeEngine'
import { ep01Story, ep02Story, type DialogueNode, type Speaker } from './dialogueEngine'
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
  /** 依頼人の話者ID */
  clientSpeaker: Speaker
  /** 依頼人の立ち絵テクスチャキー */
  characterTexture: string
  /** 納品後に再訪シーンがあるか */
  hasRevisit: boolean
}

export const EPISODES: Record<EpisodeId, EpisodeDef> = {
  ep01: {
    id: 'ep01',
    recipe: RECIPE_EP01,
    story: ep01Story,
    materials: MATERIAL_OPTIONS,
    clientName: 'ガルド',
    clientSpeaker: 'gard',
    characterTexture: 'char-gard',
    hasRevisit: true,
  },
  ep02: {
    id: 'ep02',
    recipe: RECIPE_EP02,
    story: ep02Story,
    materials: MATERIAL_OPTIONS_EP02,
    clientName: 'ナーラ',
    clientSpeaker: 'nara',
    characterTexture: 'char-naara',
    hasRevisit: false,
  },
}

/** 未知のIDは Ep.1 にフォールバックする */
export function getEpisode(id: string | undefined | null): EpisodeDef {
  return id === 'ep02' ? EPISODES.ep02 : EPISODES.ep01
}
