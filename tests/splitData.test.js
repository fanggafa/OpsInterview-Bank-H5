import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { decodeIndex } from '../src/api/dataService.js'

/**
 * 分片数据（索引 + 按分类答案分片）的一致性测试。
 *
 * 为什么需要：分片是「同一份题库的另一种组织方式」，一旦生成脚本和题库脱节，
 * 就会出现「列表有题、点进去没答案」这类问题。这里直接比对索引与分片能否
 * 还原出 questions.json 的全部内容。
 */

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

const bank = JSON.parse(read('public/data/questions.json'))
const indexPayload = JSON.parse(read('public/data/questions-index.json'))
// 索引是列式存储（{v,k,dict}），统一用生产端的解码函数还原成一行一题
const index = decodeIndex(indexPayload)
const manifest = JSON.parse(read('public/data/answers/manifest.json'))

describe('分片数据一致性', () => {
  it('索引条数等于题库条数', () => {
    expect(index.length).toBe(bank.length)
  })

  it('列式索引能逐题还原出原字段（id/type/category/difficulty/frequency/question/dimension）', () => {
    const byId = new Map(bank.map((q) => [q.id, q]))
    const bad = []
    for (const row of index) {
      const q = byId.get(row.id)
      if (!q) {
        bad.push(`id ${row.id} 在题库里不存在`)
        continue
      }
      if (row.category !== q.category) bad.push(`id ${row.id} 分类不一致`)
      if (row.difficulty !== q.difficulty) bad.push(`id ${row.id} 难度不一致`)
      if (row.frequency !== q.frequency) bad.push(`id ${row.id} 频率不一致`)
      if (row.question !== q.question) bad.push(`id ${row.id} 题干不一致`)
      const expectType = q.type || 'short'
      if (row.type !== expectType) bad.push(`id ${row.id} 题型不一致`)
      const expectDim = Array.isArray(q.tags) ? q.tags[0] || '' : ''
      if (row.dimension !== expectDim) bad.push(`id ${row.id} 维度不一致`)
    }
    expect(bad).toEqual([])
  })

  it('索引是列式 v2 格式，枚举列都是字典下标（不是原字符串）', () => {
    expect(Array.isArray(indexPayload)).toBe(false)
    expect(indexPayload.v).toBeTruthy()
    expect(indexPayload.v.length).toBe(7)
    const [ids, questions, types, cats, diffs, freqs, dims] = indexPayload.v
    expect(ids.length).toBe(bank.length)
    expect(questions.length).toBe(bank.length)
    // 枚举列必须是数字下标，且落在字典范围内
    for (const [col, key] of [
      [types, 't'],
      [cats, 'c'],
      [diffs, 'd'],
      [freqs, 'f'],
      [dims, 'm'],
    ]) {
      const dict = indexPayload.dict[key]
      expect(Array.isArray(dict)).toBe(true)
      for (const v of col) {
        expect(typeof v).toBe('number')
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(dict.length)
      }
    }
  })

  it('decodeIndex 同时兼容 v1 对象数组（旧缓存不会整页空白）', () => {
    const v1 = [{ i: 1, t: 'single', c: 'DNS', d: '中等', f: '高频', q: '题干', m: '原理' }]
    expect(decodeIndex(v1)).toEqual([
      {
        id: 1,
        type: 'single',
        category: 'DNS',
        difficulty: '中等',
        frequency: '高频',
        question: '题干',
        dimension: '原理',
      },
    ])
    // 非法输入不抛，返回空数组（由调用方转成可读错误）
    expect(decodeIndex(null)).toEqual([])
    expect(decodeIndex({ foo: 1 })).toEqual([])
  })

  it('答案分片覆盖全部题目，且 answer 与题库一致', () => {
    const byId = new Map(bank.map((q) => [q.id, q]))
    const seen = new Set()
    const bad = []

    for (const [cat, meta] of Object.entries(manifest)) {
      // 大分类会被拆成多个分片，逐个读取并合并
      let count = 0
      for (const slug of meta.slugs) {
        const rows = JSON.parse(read(`public/data/answers/${slug}.json`))
        count += rows.length
        for (const r of rows) {
          seen.add(r.i)
          const q = byId.get(r.i)
          if (!q) {
            bad.push(`id ${r.i} 在题库里不存在`)
            continue
          }
          if (typeof r.a === 'string') {
            if (r.a !== q.answer) bad.push(`id ${r.i} 答案不一致（${cat}）`)
          } else if (JSON.stringify(r.a) !== JSON.stringify(q.answer)) {
            bad.push(`id ${r.i} 答案数组不一致（${cat}）`)
          }
        }
      }
      expect(count).toBe(meta.count)
    }

    expect(bad).toEqual([])
    expect(seen.size).toBe(bank.length)
  })

  it('每个分类都有 slug，且文件名不含中文（URL 安全）', () => {
    for (const meta of Object.values(manifest)) {
      expect(Array.isArray(meta.slugs)).toBe(true)
      expect(meta.slugs.length).toBeGreaterThan(0)
      for (const slug of meta.slugs) {
        expect(slug).toMatch(/^[a-z0-9-]+$/)
        // 确认真实存在
        expect(() => read(`public/data/answers/${slug}.json`)).not.toThrow()
      }
    }
  })

  it('分片体积不超过「索引 + 最大分片」的首屏预算（gzip 220 KB）', () => {
    // 用 Node 的 zlib 实测，确保拆分真的带来了体积收益
    const idxGz = gzipSync(readFileSync(resolve(process.cwd(), 'public/data/questions-index.json'))).length
    let maxShardGz = 0
    for (const meta of Object.values(manifest)) {
      for (const slug of meta.slugs) {
        const buf = readFileSync(resolve(process.cwd(), `public/data/answers/${slug}.json`))
        maxShardGz = Math.max(maxShardGz, gzipSync(buf).length)
      }
    }
    const worst = (idxGz + maxShardGz) / 1024
    console.log(`[体积] 索引 gzip ${(idxGz / 1024).toFixed(0)} KB，最大分片 gzip ${(maxShardGz / 1024).toFixed(0)} KB，最坏 ${worst.toFixed(0)} KB`)
    expect(worst).toBeLessThan(220)
  })
})
