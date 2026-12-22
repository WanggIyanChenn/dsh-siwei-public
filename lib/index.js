import { createReadStream, existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINES, lineAvailability, readSiweiRuns } from './lines.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BASE = '/dsh-siwei'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

export const name = 'dsh-siwei'
export const inject = ['webServer', 'tools']

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

function readBody(req, res, onOk) {
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
    if (raw.length > 64 * 1024) {
      req.destroy()
      sendJson(res, 413, { ok: false, error: '请求体过大' })
    }
  })
  req.on('end', () => {
    let body
    try { body = JSON.parse(raw || '{}') } catch { return sendJson(res, 400, { ok: false, error: 'body 不是 JSON' }) }
    onOk(body)
  })
}

/** Refuse `..`, dotfiles, and symlinks that escape the served directory. */
function safeFile(dir, rel) {
  if (!dir || rel.split('/').some((part) => part.startsWith('.'))) return null
  let base
  try { base = realpathSync(dir) } catch { return null }
  const file = normalize(join(base, rel))
  if (!file.startsWith(base + sep) || !existsSync(file)) return null
  const real = realpathSync(file)
  return real.startsWith(base + sep) && statSync(real).isFile() ? real : null
}

function serveFile(req, res, file) {
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': statSync(file).size,
    'cache-control': 'no-cache',
  })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).pipe(res)
}

/** 面板数据：只有思维工艺一条线。 */
function overview(workspace) {
  const line = LINES[0]
  const runs = readSiweiRuns(workspace)
  const available = existsSync(join(workspace, line.root))
  // 只有带台账、且不是「E 已成稿」的选题才算没走完；成品出口里的文件不算
  const unfinished = runs.filter((run) => {
    if (!run.hasState) return false
    if (['completed', 'terminated', 'suspended'].includes(run.status)) return false
    const fin = run.stages.E ?? ''
    return run.current !== '' && fin !== 'done'
  })
  return {
    workspace,
    lines: [
      {
        id: line.id,
        title: line.title,
        subtitle: line.subtitle,
        skill: line.skill,
        starter: line.starter,
        available,
        root: line.root,
        buckets: line.buckets,
        outputs: line.outputs,
        stages: line.stages,
        stageLabels: line.stageLabels,
        stageHints: line.stageHints,
        runCount: runs.length,
        unfinished: unfinished.length,
        active: unfinished[0]
          ? { name: unfinished[0].name, topic: unfinished[0].topic, current: unfinished[0].current, done: unfinished[0].done }
          : null,
      },
    ],
    runs,
    availability: lineAvailability(workspace),
    at: new Date().toISOString(),
  }
}

export function apply(ctx, config) {
  const workspace = config?.workspace || process.cwd()

  // 一个只读工具：面板是给人看的，这个给模型读同样的状态。
  ctx.tools.register({
    name: 'siwei_status',
    description: 'Read the stage status of the 思维工艺 daily DEMO pipeline in the current workspace (A scan / B topic / C facts / D argument / E draft), and which runs are unfinished.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: {
      schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    async execute() {
      const line = overview(workspace).lines[0]
      if (!line.available) return { text: `工作区 ${workspace} 下没有 ${join(workspace, line.root)} 目录` }
      if (line.runCount === 0) return { text: '思维工艺：还没有跑过' }
      const head = `思维工艺：${line.runCount} 条记录，${line.unfinished} 条没走完${line.active ? `，最近一条「${line.active.name}」停在 ${line.active.current}` : ''}`
      const rows = readSiweiRuns(workspace).slice(0, 6).map((run) => {
        if (!run.hasState) return `${run.bucket}：${run.name}（成品）`
        const marks = Object.entries(run.stages).map(([stage, status]) => `${stage}=${status}`).join(' ')
        return `${run.date} ${run.topic || run.name} · ${marks} · 状态：${run.status}${run.statusReason ? `（${run.statusReason}）` : ''}`
      })
      return { text: ['工作区：' + workspace, head, '', '最近的记录：', ...rows].join('\n') }
    },
  })

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: BASE,
      handler(req, res) {
        const url = new URL(req.url || '/', 'http://x')
        const rest = decodeURIComponent(url.pathname.slice(BASE.length)) || '/'
        if (rest === '/api/overview') return sendJson(res, 200, overview(workspace))

        // 手动状态：只写思维工艺条目的 pipeline_state.json。
        if (rest === '/api/status' && req.method === 'POST') {
          readBody(req, res, (body) => {
            const rel = String(body.rel || '')
            const run = readSiweiRuns(workspace).find((item) => item.rel === rel)
            if (!run) return sendJson(res, 404, { ok: false, error: `条目不存在：${rel}` })
            if (!run.hasState || run.kind === 'file') return sendJson(res, 400, { ok: false, error: '成品文件没有台账，不能改状态' })
            const status = String(body.status || 'active')
            if (!['active', 'completed', 'suspended', 'terminated'].includes(status)) {
              return sendJson(res, 400, { ok: false, error: 'status 只能是 active/completed/suspended/terminated' })
            }
            const file = join(run.dir, 'pipeline_state.json')
            let data = {}
            try { data = JSON.parse(readFileSync(file, 'utf8')) } catch { data = {} }
            data.state = status
            for (const key of ['terminated', 'suspended', 'completed', 'halted']) delete data[key]
            const now = new Date().toISOString()
            if (status === 'terminated') {
              data.terminated = true
              data.terminated_reason = String(body.reason || '手动标记终结')
            } else if (status === 'suspended') {
              data.suspended = true
              data.suspended_reason = String(body.reason || '手动标记中止')
              data.halted = data.suspended_reason
            } else if (status === 'completed') {
              data.completed = true
            }
            data.updated = now
            writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
            return sendJson(res, 200, { ok: true, status })
          })
          return
        }

        if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { ok: false, error: 'GET only' })
        const file = safeFile(join(ROOT, 'gallery'), rest === '/' ? 'index.html' : rest.slice(1))
        if (!file) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
          return res.end('not found')
        }
        return serveFile(req, res, file)
      },
    }),
  )
}
