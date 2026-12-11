import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
const TEMPLATE = resolve(ROOT, '.github/pull_request_template.md')

/** 跑一次 pr-url.mjs，返回 { url, body, title } */
function gen(title, desc) {
  const url = execFileSync(
    process.execPath,
    [resolve(ROOT, 'scripts/pr-url.mjs'), '--title', title, '--desc', desc, '--branch', 'docs/x'],
    { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  ).trim()
  const u = new URL(url)
  return {
    url,
    title: u.searchParams.get('title'),
    body: u.searchParams.get('body'),
  }
}

describe('PR 链接生成（scripts/pr-url.mjs）', () => {
  const title = 'docs: 示例标题'
  const desc = '一句话说明改了什么。'
  const r = gen(title, desc)

  it('标题与说明按传入值预填', () => {
    expect(r.title).toBe(title)
    expect(r.body).toContain(desc)
  })

  it('保留模板的全部板块，不因 body 覆盖而丢失', () => {
    const tpl = readFileSync(TEMPLATE, 'utf8')
    // 模板里的每个二级标题都必须出现在 body 里
    const heads = tpl.match(/^## .+$/gm) || []
    expect(heads.length).toBeGreaterThan(0)
    for (const h of heads) expect(r.body).toContain(h)
    expect(r.body).toContain('## 改动说明')
  })

  it('不预勾任何自查项 —— 由提交者自己勾', () => {
    expect(r.body).not.toMatch(/- \[x\]/i)
    expect(r.body).toContain('- [ ] 文档')
  })

  it('清掉 HTML 注释以缩短链接（渲染时本不可见）', () => {
    expect(r.body).not.toContain('<!--')
  })

  it('占位注释被说明替换，不再残留', () => {
    expect(r.body).not.toContain('这个 PR 做了什么')
  })

  it('链接指向 main 基线且展开创建页', () => {
    expect(r.url).toContain('/compare/main...docs%2Fx')
    expect(r.url).toContain('expand=1')
  })
})
