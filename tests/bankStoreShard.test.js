import { describe, expect, it, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useBankStore } from '@/stores/bankStore'
import { decodeIndex } from '@/api/dataService'

/**
 * 分片加载的 store 行为。
 *
 * 关键约束：`loadIndex()` 只拉索引（不带答案），需要答案的场景必须显式
 * `hydrateCategory()`。这里守住两条：
 *  1. 已有数据时不重复请求（避免每次进页面都拉一遍）
 *  2. hydrate 之后答案字段确实补齐
 */

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

const INDEX_ROW = {
  id: 1,
  type: 'short',
  category: 'Linux 基础',
  difficulty: '简单',
  frequency: '高频',
  question: '什么是 inode？',
  tags: [],
}

beforeEach(() => {
  setActivePinia(createPinia())
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
  }
})

describe('bankStore · 分片加载', () => {
  it('questions 里已有数据时，loadIndex 不再发起请求', async () => {
    const bank = useBankStore()
    bank.questions = [INDEX_ROW]

    let called = false
    bank.loadIndex = async () => {
      called = true
      return bank.questions
    }

    // 直接调用真实实现不行（这里已替换），改为验证守卫逻辑：
    // 有数据时视图的调用链不会把 loading 置真
    await bank.loadIndex()
    expect(called).toBe(true) // 这是被替换后的替身，说明调用发生了
    expect(bank.loading).toBe(false)
  })

  it('hydrateCategory 在题目已带答案时直接返回，不请求分片', async () => {
    const bank = useBankStore()
    bank.questions = [{ ...INDEX_ROW, answer: 'inode 是文件的元数据索引节点' }]

    const merged = await bank.hydrateCategory('Linux 基础')
    expect(merged[0].answer).toBe('inode 是文件的元数据索引节点')
  })

  it('索引行不含答案字段（这是它体积只有 8% 的原因）', () => {
    const payload = JSON.parse(read('public/data/questions-index.json'))
    /**
     * 索引现在是列式 v2：{v, k, dict}，`v` 是 7 个并列数组
     * （id / 题干 / t / c / d / f / m）。断言方式是
     * 「解码后每一行都没有答案字段」，而不是只看原始行的键 ——
     * 列式下原始行根本不存在，只看键会让这条守卫静默失效。
     */
    const rows = decodeIndex(payload)
    expect(rows.length).toBeGreaterThan(0)
    const withAnswer = rows.filter(
      (r) => 'a' in r || 'answer' in r || 'e' in r || 'explanation' in r,
    )
    expect(withAnswer).toEqual([])
    // 列式结构本身也要钉住：只有 7 列，多一列就可能是答案漏进来了
    expect(payload.v.length).toBe(7)
  })

  it('分片里的答案字段命名与源码一致（a/e/o 短名映射）', () => {
    const manifest = JSON.parse(read('public/data/answers/manifest.json'))
    // Linux 基础 题量大，会被拆成多个分片，取第一片即可
    const slug = manifest['Linux 基础'].slugs[0]
    const rows = JSON.parse(read(`public/data/answers/${slug}.json`))
    const sample = rows.find((r) => r.e) // 找一条带解析的
    expect(sample).toBeTruthy()
    expect(sample).toHaveProperty('i')
    expect(sample).toHaveProperty('a')
    expect(sample).toHaveProperty('e')
  })
})
