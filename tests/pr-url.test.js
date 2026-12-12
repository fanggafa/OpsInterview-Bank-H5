import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
const TEMPLATE = resolve(ROOT, '.github/pull_request_template.md')

/** 跑一次 pr-url.mjs。stdout 是 URL，stderr 是人看的说明 */
function gen(title, desc, extraArgs = []) {
  const r = execFileSync(
    process.execPath,
    [
      resolve(ROOT, 'scripts/pr-url.mjs'),
      '--title', title,
      '--desc', desc,
      '--branch', 'docs/x',
      ...extraArgs,
    ],
    { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  )
  return { url: r.trim(), parsed: new URL(r.trim()) }
}

describe('PR 链接生成（scripts/pr-url.mjs）', () => {
  const title = 'docs: 示例标题'
  const desc = '一句话说明改了什么。'

  it('默认出短链接：只带标题，不带 body', () => {
    const { parsed, url } = gen(title, desc)
    expect(parsed.searchParams.get('title')).toBe(title)
    // 关键：默认绝不能塞 body —— 那会把链接撑到 2000+ 字符
    expect(parsed.searchParams.has('body')).toBe(false)
    expect(url.length).toBeLessThan(500)
  })

  it('短链接仍指向 main 基线并展开创建页', () => {
    const { url } = gen(title, desc)
    expect(url).toContain('/compare/main...docs%2Fx')
    expect(url).toContain('expand=1')
  })

  it('--with-body 时才把模板放进 body，且保留全部板块', () => {
    const { parsed } = gen(title, desc, ['--with-body'])
    const body = parsed.searchParams.get('body')
    expect(body).toContain(desc)
    const heads = readFileSync(TEMPLATE, 'utf8').match(/^## .+$/gm) || []
    expect(heads.length).toBeGreaterThan(0)
    for (const h of heads) expect(body).toContain(h)
  })

  it('无论哪种模式都不预勾自查项 —— 由提交者自己勾', () => {
    for (const args of [[], ['--with-body']]) {
      const { parsed } = gen(title, desc, args)
      const body = parsed.searchParams.get('body')
      if (body) {
        expect(body).not.toMatch(/- \[x\]/i)
        /**
         * 断言「类型区还在」，而不是钉死某一项的字面量。
         * 早先这里写的是 `toContain('- [ ] 文档')` —— 2026-12 模板把
         * 「文档」改成 `` `docs` — 只改文档（PATCH） `` 之后这条就红了，
         * 而模板其实没问题：红的是测试自己钉死了旧文案。
         * 现在改为从模板实时读一项来比对。
         */
        const firstType = (readFileSync(TEMPLATE, 'utf8').match(/^- \[ \] `[a-z]+`.*$/m) ||
          [])[0]
        expect(firstType, '模板类型区没解析出来').toBeTruthy()
        expect(body).toContain(firstType)
        expect(body).not.toContain('<!--')
      }
    }
  })
})
