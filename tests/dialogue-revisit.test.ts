import { describe, expect, it } from 'vitest'
import { ep01Revisit, getRevisitNodes, type DialogueNode } from '../src/lib/dialogueEngine'
import { RECIPE_EP01 } from '../src/lib/recipeEngine'

/**
 * [EP01 再訪シーン検証] 納品から数日後の再訪シーン（getRevisitNodes）の
 * グレード別分岐を検証する。
 *
 * - グレードごとに対応する分岐が返る
 * - PERFECT / GOOD / PARTIAL は、ガルドが「柄のゆるみ」を相談しに来る共通フックを持つ
 * - DAMAGED はガルドが二度と来ない筋書きのため、ナレーションのみで構成される
 */

const RETURNING_GRADES = ['PERFECT', 'GOOD', 'PARTIAL']
const ALL_GRADES = [...RETURNING_GRADES, 'DAMAGED']

// rv01 から nextNodeId を辿り、到達したノードを順に返す
function walkNodes(nodes: Record<string, DialogueNode>): DialogueNode[] {
  const visited: DialogueNode[] = []
  let current: DialogueNode | undefined = nodes.rv01
  while (current) {
    visited.push(current)
    current = current.nextNodeId ? nodes[current.nextNodeId] : undefined
  }
  return visited
}

describe('EP01 再訪シーン（getRevisitNodes）', () => {
  it.each(ALL_GRADES)('%s グレードでは対応する分岐が返る', (grade) => {
    const nodes = getRevisitNodes(grade, 'ep01')
    expect(nodes).toBe(ep01Revisit[grade])
  })

  it.each(ALL_GRADES)('%s 分岐は rv01 から連結が閉じている（全ノード到達可能・末尾で終了）', (grade) => {
    const nodes = getRevisitNodes(grade, 'ep01')
    const visited = walkNodes(nodes)
    expect(visited.length).toBe(Object.keys(nodes).length)
    expect(visited[visited.length - 1].nextNodeId).toBeNull()
  })

  it('PERFECT / GOOD / PARTIAL は3ノード、DAMAGED は2ノードで構成される', () => {
    for (const grade of RETURNING_GRADES) {
      expect(Object.keys(getRevisitNodes(grade, 'ep01'))).toHaveLength(3)
    }
    expect(Object.keys(getRevisitNodes('DAMAGED', 'ep01'))).toHaveLength(2)
  })

  it.each(RETURNING_GRADES)('%s 分岐はガルド本人が「柄のゆるみ」を相談しに来る', (grade) => {
    const nodes = getRevisitNodes(grade, 'ep01')
    const gardNodes = Object.values(nodes).filter((n) => n.speaker === 'gard')
    expect(gardNodes.length).toBeGreaterThan(0)
    const allText = Object.values(nodes)
      .map((n) => n.text)
      .join('\n')
    expect(allText).toContain('柄')
    expect(allText).toContain('ゆる')
  })

  it('DAMAGED 分岐はガルドが登場せず、ナレーションのみで構成される', () => {
    const nodes = getRevisitNodes('DAMAGED', 'ep01')
    for (const node of Object.values(nodes)) {
      expect(node.speaker).toBe('narrator')
    }
    const allText = Object.values(nodes)
      .map((n) => n.text)
      .join('\n')
    expect(allText).toContain('二度と姿を見せなかった')
  })

  it('未知のグレードでは PARTIAL 分岐にフォールバックする', () => {
    expect(getRevisitNodes('UNKNOWN', 'ep01')).toBe(ep01Revisit.PARTIAL)
  })
})

describe('EP01 レシピの来歴', () => {
  it('origin が設定され、空でない', () => {
    expect(RECIPE_EP01.origin).toBeDefined()
    expect(RECIPE_EP01.origin ?? '').not.toBe('')
    expect(RECIPE_EP01.origin).toContain('来歴')
  })
})
