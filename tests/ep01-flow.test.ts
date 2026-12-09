import { describe, expect, it } from 'vitest'
import {
  getInitialPostDeliveryNodeId,
  getPostDeliveryNodes,
  type DialogueNode,
} from '../src/lib/dialogueEngine'
import { getEpisode } from '../src/lib/episodes'
import { RECIPE_EP01 } from '../src/lib/recipeEngine'

/**
 * [EP01 フロー検証] 2026-12-09 のユーザー判断で、再訪シーンは Ep.1 から
 * 撤去し、後のエピソードへ先送りすることにした。
 *
 * - Ep.1 の納品後会話は全グレードで連結が閉じ、そのまま終了画面へ進む
 *   （CounterScene.advancePostDelivery は末尾ノードで endPrototype を呼ぶ）
 * - エピソードレジストリに再訪の有無を示すフラグは存在しない
 */

const ALL_GRADES = ['PERFECT', 'GOOD', 'PARTIAL', 'DAMAGED']

// startId から nextNodeId を辿り、到達したノードを順に返す
function walkNodes(nodes: Record<string, DialogueNode>, startId: string): DialogueNode[] {
  const visited: DialogueNode[] = []
  let current: DialogueNode | undefined = nodes[startId]
  while (current) {
    visited.push(current)
    current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
  }
  return visited
}

describe('EP01 納品後フロー（再訪シーンなし）', () => {
  it.each(ALL_GRADES)(
    '%s グレードの納品後会話は開始ノードから全ノード到達可能で、末尾で終了する',
    (grade) => {
      const nodes = getPostDeliveryNodes(grade, 'ep01')
      const visited = walkNodes(nodes, getInitialPostDeliveryNodeId(grade))
      expect(visited.length).toBe(Object.keys(nodes).length)
      expect(visited[visited.length - 1].nextNodeId).toBeNull()
    },
  )

  it('エピソードレジストリに再訪フラグは存在しない', () => {
    expect('hasRevisit' in getEpisode('ep01')).toBe(false)
    expect('hasRevisit' in getEpisode('ep02')).toBe(false)
  })
})

describe('EP01 レシピの来歴', () => {
  it('origin が設定され、空でない', () => {
    expect(RECIPE_EP01.origin).toBeDefined()
    expect(RECIPE_EP01.origin ?? '').not.toBe('')
    expect(RECIPE_EP01.origin).toContain('来歴')
  })
})
