import { describe, expect, it } from 'vitest'
import {
  END_SCREEN_INPUT_LOCKOUT_MS,
  getEndScreenButtons,
  getEndScreenButtonLayout,
  getEndScreenTitle,
  isEndScreenInputLocked,
  type EndScreenButtonLayout,
  type EpisodeId,
} from '../src/lib/episodes'

/**
 * [終了画面のボタン仕様] 2026-12-09 のユーザー報告「Ep.1 が永遠に
 * 繰り返される」への対策。終了画面の操作はボタン限定とし、
 * ボタン定義を lib 側で固定する。
 *
 * - Ep.1 終了画面：「次の日へ」(Ep.2 へ・プライマリ) と
 *   「最初からやり直す」(Ep.1 へ・セカンダリ) の2ボタン
 * - Ep.2 終了画面：「次の日へ」(Ep.3 へ) と「最初からやり直す」の2ボタン
 * - Ep.3 終了画面（最終話）：「最初からやり直す」(Ep.1 へ) の1ボタン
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

  it('Ep.2 は「次の日へ」(Ep.3 へ) と「最初からやり直す」の2ボタン', () => {
    const buttons = getEndScreenButtons('ep02')
    expect(buttons).toHaveLength(2)

    const next = buttons.find((b) => b.id === 'next')
    expect(next).toBeDefined()
    expect(next!.label).toBe('次の日へ')
    expect(next!.targetEpisodeId).toBe('ep03')
    expect(next!.primary).toBe(true)

    const restart = buttons.find((b) => b.id === 'restart')
    expect(restart).toBeDefined()
    expect(restart!.targetEpisodeId).toBe('ep01')
    expect(restart!.primary).toBe(false)
  })

  it('Ep.3（最終話）は「最初からやり直す」の1ボタンだけ', () => {
    const buttons = getEndScreenButtons('ep03')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].id).toBe('restart')
    expect(buttons[0].label).toBe('最初からやり直す')
    expect(buttons[0].targetEpisodeId).toBe('ep01')
  })

  it('「次の日へ」は次話がある場合にだけ存在し、やり直しは常に Ep.1 へ戻る', () => {
    const ids: EpisodeId[] = ['ep01', 'ep02', 'ep03']
    const expectedNext: Record<EpisodeId, EpisodeId | null> = {
      ep01: 'ep02',
      ep02: 'ep03',
      ep03: null,
    }
    for (const id of ids) {
      const buttons = getEndScreenButtons(id)
      const nextButtons = buttons.filter((b) => b.id === 'next')
      const expected = expectedNext[id]
      if (expected === null) {
        expect(nextButtons).toHaveLength(0)
      } else {
        expect(nextButtons).toHaveLength(1)
        expect(nextButtons[0].targetEpisodeId).toBe(expected)
      }
      const restart = buttons.find((b) => b.id === 'restart')
      expect(restart).toBeDefined()
      expect(restart!.targetEpisodeId).toBe('ep01')
    }
  })

  it('タイトルは話数で「N日目 終了」、最終話が「プロトタイプ終了」', () => {
    expect(getEndScreenTitle('ep01')).toBe('—— 1日目 終了 ——')
    expect(getEndScreenTitle('ep02')).toBe('—— 2日目 終了 ——')
    expect(getEndScreenTitle('ep03')).toBe('—— プロトタイプ終了 ——')
  })
})

describe('終了画面のボタンレイアウト', () => {
  const W = 1280
  const H = 720

  function layoutOf(episodeId: EpisodeId): EndScreenButtonLayout[] {
    return getEndScreenButtonLayout(getEndScreenButtons(episodeId), W, H)
  }

  function rectOf(entry: EndScreenButtonLayout, padded = false) {
    const pad = padded ? entry.hitPadding : 0
    return {
      left: entry.rect.left - pad,
      top: entry.rect.top - pad,
      right: entry.rect.right + pad,
      bottom: entry.rect.bottom + pad,
    }
  }

  it('Ep.1: 「次の日へ」は画面中央に大きく置かれる', () => {
    const next = layoutOf('ep01').find((e) => e.def.id === 'next')!
    expect(next.centerX).toBe(W / 2)
    expect(next.width).toBeGreaterThanOrEqual(300)
    expect(next.height).toBeGreaterThanOrEqual(64)
  })

  it('Ep.1: 「最初からやり直す」は右下隅の小ボタンで、プライマリと重ならず40px以上離れる', () => {
    const layout = layoutOf('ep01')
    const next = layout.find((e) => e.def.id === 'next')!
    const restart = layout.find((e) => e.def.id === 'restart')!
    // プライマリより小さい
    expect(restart.width).toBeLessThan(next.width)
    // 右下隅（中心が画面の右下寄り）
    expect(restart.centerX).toBeGreaterThan(W * 0.75)
    expect(restart.centerY).toBeGreaterThan(H * 0.75)
    // 見た目同士・ヒットエリア同士のどちらでも重ならず、最小距離40px以上
    for (const padded of [false, true]) {
      const a = rectOf(next, padded)
      const b = rectOf(restart, padded)
      const dx = Math.max(0, Math.max(a.left - b.right, b.left - a.right))
      const dy = Math.max(0, Math.max(a.top - b.bottom, b.top - a.bottom))
      expect(dx === 0 && dy === 0).toBe(false) // 重なっていない
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(40)
    }
    // プライマリの真下40px以内に「やり直し」が来ないことも個別に固定する
    const a = rectOf(next)
    const b = rectOf(restart)
    const xRangesOverlap = a.left < b.right && b.left < a.right
    if (xRangesOverlap) {
      expect(b.top - a.bottom).toBeGreaterThanOrEqual(40)
    }
  })

  it('Ep.2: 「次の日へ」は画面中央に大きく置かれる', () => {
    const next = layoutOf('ep02').find((e) => e.def.id === 'next')!
    expect(next.centerX).toBe(W / 2)
    expect(next.width).toBeGreaterThanOrEqual(300)
    expect(next.height).toBeGreaterThanOrEqual(64)
  })

  it('Ep.2: 「最初からやり直す」は右下隅の小ボタンで、プライマリと重ならず40px以上離れる', () => {
    const layout = layoutOf('ep02')
    const next = layout.find((e) => e.def.id === 'next')!
    const restart = layout.find((e) => e.def.id === 'restart')!
    expect(restart.width).toBeLessThan(next.width)
    expect(restart.centerX).toBeGreaterThan(W * 0.75)
    expect(restart.centerY).toBeGreaterThan(H * 0.75)
    for (const padded of [false, true]) {
      const a = rectOf(next, padded)
      const b = rectOf(restart, padded)
      const dx = Math.max(0, Math.max(a.left - b.right, b.left - a.right))
      const dy = Math.max(0, Math.max(a.top - b.bottom, b.top - a.bottom))
      expect(dx === 0 && dy === 0).toBe(false)
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(40)
    }
  })

  it('Ep.3: 「最初からやり直す」は中央に大きく単独で置かれる', () => {
    const layout = layoutOf('ep03')
    expect(layout).toHaveLength(1)
    expect(layout[0].centerX).toBe(W / 2)
    expect(layout[0].width).toBeGreaterThanOrEqual(300)
    expect(layout[0].height).toBeGreaterThanOrEqual(64)
  })

  it('ヒットエリアは全ボタンで見た目より広く取られる', () => {
    for (const id of ['ep01', 'ep02', 'ep03'] as EpisodeId[]) {
      for (const entry of layoutOf(id)) {
        expect(entry.hitPadding).toBeGreaterThan(0)
      }
    }
  })
})

describe('終了画面の入力ロックアウト', () => {
  it('ロックアウト時間は 900ms', () => {
    expect(END_SCREEN_INPUT_LOCKOUT_MS).toBe(900)
  })

  it('表示直後から 900ms 未満はロックされ、900ms で解除される', () => {
    expect(isEndScreenInputLocked(0)).toBe(true)
    expect(isEndScreenInputLocked(450)).toBe(true)
    expect(isEndScreenInputLocked(899)).toBe(true)
    expect(isEndScreenInputLocked(900)).toBe(false)
    expect(isEndScreenInputLocked(5000)).toBe(false)
  })
})
