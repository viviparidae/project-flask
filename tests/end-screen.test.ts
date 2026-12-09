import { describe, expect, it } from 'vitest'
import {
  getEndScreenButtons,
  getEndScreenTitle,
  type EpisodeId,
} from '../src/lib/episodes'

/**
 * [終了画面のボタン仕様] 2026-12-09 のユーザー報告「Ep.1 が永遠に
 * 繰り返される」への対策。終了画面の操作はボタン限定とし、
 * ボタン定義を lib 側で固定する。
 *
 * - Ep.1 終了画面：「次の日へ」(Ep.2 へ・プライマリ) と
 *   「最初からやり直す」(Ep.1 へ・セカンダリ) の2ボタン
 * - Ep.2 終了画面：「最初からやり直す」(Ep.1 へ) の1ボタン
 * - 画面の他の場所のクリックに対応するアクションは定義に存在しない
 *   （CounterScene.endPrototype はこの定義のボタンだけを描画し、
 *    通常の進行ハンドラを外す）
 */

describe('終了画面のボタン定義', () => {
  it('Ep.1 は「次の日へ」と「最初からやり直す」の2ボタン', () => {
    const buttons = getEndScreenButtons('ep01')
    expect(buttons).toHaveLength(2)

    const next = buttons.find((b) => b.id === 'next')
    expect(next).toBeDefined()
    expect(next!.label).toBe('次の日へ')
    expect(next!.targetEpisodeId).toBe('ep02')
    expect(next!.primary).toBe(true)

    const restart = buttons.find((b) => b.id === 'restart')
    expect(restart).toBeDefined()
    expect(restart!.label).toBe('最初からやり直す')
    expect(restart!.targetEpisodeId).toBe('ep01')
    expect(restart!.primary).toBe(false)
  })

  it('Ep.2（最終話）は「最初からやり直す」の1ボタンだけ', () => {
    const buttons = getEndScreenButtons('ep02')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].id).toBe('restart')
    expect(buttons[0].label).toBe('最初からやり直す')
    expect(buttons[0].targetEpisodeId).toBe('ep01')
  })

  it('「次の日へ」は次話がある場合にだけ存在し、やり直しは常に Ep.1 へ戻る', () => {
    const ids: EpisodeId[] = ['ep01', 'ep02']
    for (const id of ids) {
      const buttons = getEndScreenButtons(id)
      const nextButtons = buttons.filter((b) => b.id === 'next')
      if (id === 'ep02') {
        expect(nextButtons).toHaveLength(0)
      } else {
        expect(nextButtons).toHaveLength(1)
        expect(nextButtons[0].targetEpisodeId).not.toBe(id)
      }
      const restart = buttons.find((b) => b.id === 'restart')
      expect(restart).toBeDefined()
      expect(restart!.targetEpisodeId).toBe('ep01')
    }
  })

  it('タイトルは Ep.1 が「1日目 終了」、最終話が「プロトタイプ終了」', () => {
    expect(getEndScreenTitle('ep01')).toBe('—— 1日目 終了 ——')
    expect(getEndScreenTitle('ep02')).toBe('—— プロトタイプ終了 ——')
  })
})
