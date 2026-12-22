import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** 每日生产线的阶段：A 扫描 → E 成稿。 */
const SIWEI_STAGES = ['A', 'B', 'C', 'D', 'E']
const SIWEI_LABELS = { A: '扫描', B: '选题', C: '核证', D: '论证', E: '成稿' }
const SIWEI_HINTS = {
  A: '扫近 3 天热点，抓候选正文，核验真假（抓不到正文的隔离）',
  B: '从核验过的候选里定一个，给切入角度与核心裂缝',
  C: '关键事实逐条查证：一手来源优先，二手标出处',
  D: '立核心论点，铺 4-7 环论证链，从对立面反诘',
  E: '写 1600-2400 字毛坯，跑质检，改到通过',
}

/** 选题目录所在的桶；成品出口不算选题目录。 */
const SIWEI_BUCKETS = ['人工选题', '自动选题']
const SIWEI_OUTPUTS = ['Demo', '交付版']

/**
 * 唯一的一条生产线：思维工艺。
 *
 * `root` 相对配置的工作区。目录不存在时也照样画出来，
 * 空工作区看到的是流水线的形状，而不是空白页。
 */
export const LINES = [
  {
    id: 'siwei',
    title: '思维工艺',
    subtitle: '每日 DEMO 生产线',
    skill: 'siwei-pipeline',
    root: '思维工艺',
    buckets: SIWEI_BUCKETS,
    outputs: SIWEI_OUTPUTS,
    stages: SIWEI_STAGES,
    stageLabels: SIWEI_LABELS,
    stageHints: SIWEI_HINTS,
    starter: '/siwei-pipeline 跑今天的生产线',
  },
]

/** 读一个 pipeline_state.json；缺失或坏了都返回 null。 */
function readState(file) {
  try {
    const state = JSON.parse(readFileSync(file, 'utf8'))
    return state && typeof state === 'object' ? state : null
  } catch {
    return null
  }
}

/** 账上记的产物里，盘上真有的那些。 */
function countArtifacts(dir, state) {
  const found = []
  for (const entry of Object.values(state?.stages ?? {})) {
    const artifact = typeof entry?.artifact === 'string' ? entry.artifact : ''
    if (artifact && existsSync(join(dir, artifact))) found.push(artifact)
  }
  return found
}

const two = (n) => String(n).padStart(2, '0')

/** 目录名里的日期：两种写法都认（2026-11-15-选题、选题_20261115）。 */
function parseStamp(name) {
  const dashed = name.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (dashed) {
    const date = `${dashed[1]}-${dashed[2]}-${dashed[3]}`
    return { date, key: dashed[0], topic: name.replace(dashed[0], '') }
  }
  const packed = name.match(/(\d{4})(\d{2})(\d{2})/)
  if (packed) {
    const date = `${packed[1]}-${packed[2]}-${packed[3]}`
    const isDashed = false
    return { date, key: packed[0], topic: name.replace(packed[0], ''), isDashed }
  }
  return { date: '', key: '', topic: name }
}

/** 把日期统一成 YYYY-MM-DD，排序用。 */
function normalizeDate(date) {
  const m = String(date ?? '').match(/(\d{4})-?(\d{2})-?(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : ''
}

/** 状态归一：旧台账 halted 算中止；默认按 E 是否成稿判完成/进行中。 */
function normalizeStatus(state, stages) {
  const raw = String(state?.state ?? '').trim()
  if (['active', 'completed', 'suspended', 'terminated'].includes(raw)) return raw
  if (state?.terminated) return 'terminated'
  if (state?.suspended || state?.halted) return 'suspended'
  if (state?.completed) return 'completed'
  return stages?.E?.status === 'done' ? 'completed' : 'active'
}

function statusReason(state) {
  return state?.terminated_reason || state?.suspended_reason || state?.halted || ''
}

/** 一个选题目录的摘要。 */
function summarizeRun(dir, name, state, bucket) {
  const stages = state?.stages ?? {}
  const done = SIWEI_STAGES.filter((stage) => stages[stage]?.status === 'done')
  const current = SIWEI_STAGES.find((stage) => stages[stage]?.status !== 'done') ?? ''
  const artifacts = countArtifacts(dir, state)
  let updatedAt = ''
  for (const entry of Object.values(stages)) {
    const at = entry?.updated_at ?? entry?.at ?? ''
    if (typeof at === 'string' && at > updatedAt) updatedAt = at
  }
  if (!updatedAt) updatedAt = latestTouch(dir)
  const stamp = parseStamp(name)
  const status = normalizeStatus(state, stages)
  return {
    name,
    status,
    statusReason: statusReason(state),
    rel: `${'思维工艺'}/${bucket}/${name}`,
    dir,
    bucket,
    date: stamp.date,
    topic: stamp.topic.replace(/^[-_]+|[-_]+$/g, '') || name,
    stages: Object.fromEntries(SIWEI_STAGES.map((stage) => [stage, stages[stage]?.status ?? 'pending'])),
    done,
    current,
    halted: state?.halted ?? null,
    artifacts,
    hasState: Boolean(state),
    updatedAt,
  }
}

/** 成品出口：Demo/ 与 交付版/ 里的单个文件，也算一条记录。 */
function listOutputs(root, bucket) {
  const dir = join(root, bucket)
  if (!existsSync(dir)) return []
  let entries = []
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => {
      const full = join(dir, entry.name)
      const stem = entry.name.replace(/\.(md|docx|pdf|html)$/i, '')
      const stamp = parseStamp(stem)
      return {
        name: stem,
        rel: `${'思维工艺'}/${bucket}/${entry.name}`,
        dir: full,
        bucket,
        kind: 'file',
        date: stamp.date,
        topic: stamp.topic.replace(/^[-_]+|[-_]+$/g, '') || stem,
        stages: {},
        done: [],
        current: '',
        status: 'completed',
        statusReason: '',
        halted: null,
        artifacts: [entry.name],
        hasState: false,
        updatedAt: latestTouch(full),
      }
    })
}

/** 列出最近的选题目录与成品；按日期倒序。 */
export function readSiweiRuns(workspace, limit = 40) {
  const root = join(workspace, '思维工艺')
  if (!existsSync(root)) return []
  const runs = []
  for (const bucket of SIWEI_BUCKETS) {
    const dir = join(root, bucket)
    if (!existsSync(dir)) continue
    let entries = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const full = join(dir, entry.name)
      runs.push(summarizeRun(full, entry.name, readState(join(full, 'pipeline_state.json')), bucket))
    }
  }
  for (const bucket of SIWEI_OUTPUTS) runs.push(...listOutputs(root, bucket))
  const key = (run) => `${normalizeDate(run.date) || '0000-00-00'}|${run.name}`
  return runs.sort((a, b) => key(b).localeCompare(key(a))).slice(0, limit)
}

/** 线目录在不在，面板据此说「还没建」而不是「空」。 */
export function lineAvailability(workspace) {
  return Object.fromEntries(LINES.map((line) => [line.id, existsSync(join(workspace, line.root))]))
}

/** 目录最新改动时间，用于「最近改动」列。 */
export function latestTouch(dir) {
  try {
    return statSync(dir).mtime.toISOString()
  } catch {
    return ''
  }
}
