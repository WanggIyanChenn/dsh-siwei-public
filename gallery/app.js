const $ = (id) => document.getElementById(id)

const STATUS_LABEL = {
  active: '进行中', completed: '已完成', suspended: '已中止', terminated: '已终结',
}
let currentRuns = []

function toast(message) {
  const el = $('toast')
  el.textContent = message
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => { el.hidden = true }, 2600)
}

function start(prompt) {
  parent.postMessage({ type: 'dsh-siwei:start', prompt }, location.origin)
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
}

function renderLines(lines) {
  const box = $('lines')
  box.textContent = ''
  for (const line of lines) {
    const card = document.createElement('div')
    card.className = 'card' + (line.available ? '' : ' off')

    const title = document.createElement('h3')
    title.textContent = line.title
    card.append(title)

    const meta = document.createElement('div')
    meta.className = 'meta'
    meta.textContent = line.subtitle
    card.append(meta)

    const status = document.createElement('div')
    status.className = 'status'
    if (!line.available) status.textContent = `目录还没建（${line.root}）`
    else if (line.runCount === 0) status.textContent = '还没跑过'
    else if (line.active) status.textContent = `进行中：${line.active.topic || line.active.name}（${line.active.current}）`
    else status.textContent = `${line.runCount} 条记录，没有卡住的`
    card.append(status)

    if (line.stages.length) {
      const dots = document.createElement('div')
      dots.className = 'dots'
      for (const stage of line.stages) {
        const dot = document.createElement('i')
        dot.className = 'dot'
        const doneNow = (line.active && line.active.done) || []
        const state = line.active ? doneNow.includes(stage) ? 'done' : stage === line.active.current ? 'current' : '' : ''
        if (state) dot.classList.add(state)
        dot.title = `${stage} ${line.stageLabels[stage] || ''}`
        dots.append(dot)
      }
      card.append(dots)
    }

    const action = document.createElement('button')
    action.textContent = '跑一条'
    action.style.marginTop = '12px'
    action.addEventListener('click', () => start(line.starter))
    card.append(action)

    box.append(card)
  }
}

function renderRuns(runs) {
  currentRuns = runs
  const box = $('runs')
  box.textContent = ''
  const filter = $('status-filter').value
  const shown = filter === 'all' ? runs : runs.filter((run) => run.status === filter)
  $('runs-hint').textContent = shown.length === runs.length
    ? `${runs.length} 天有记录`
    : `${shown.length}/${runs.length} 条（${STATUS_LABEL[filter] || filter}）`
  if (!shown.length) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = runs.length ? '这一栏没有记录' : '还没有跑过。点右上角「跑今天的生产线」开始第一条。'
    box.append(empty)
    return
  }
  const stages = ['A', 'B', 'C', 'D', 'E']
  for (const run of shown) {
    const row = document.createElement('div')
    row.className = `run status-${run.status || 'active'}`

    const date = document.createElement('div')
    date.className = 'date'
    date.textContent = run.date
    row.append(date)

    const topic = document.createElement('div')
    topic.className = 'topic'
    topic.textContent = run.topic || run.name
    const tag = document.createElement('span')
    tag.className = `status-badge ${run.status || 'active'}`
    tag.textContent = STATUS_LABEL[run.status] || run.status || '进行中'
    if (run.statusReason) tag.title = run.statusReason
    topic.append(tag)
    row.append(topic)

    const tools = document.createElement('div')
    tools.className = 'run-tools'
    const steps = document.createElement('div')
    steps.className = 'steps'
    for (const stage of stages) {
      const bar = document.createElement('span')
      const state = run.stages[stage]
      if (state === 'done') bar.classList.add('done')
      else if (stage === run.current) bar.classList.add('current')
      bar.title = `${stage} ${state}`
      steps.append(bar)
    }
    tools.append(steps)

    const select = document.createElement('select')
    select.className = 'status-select'
    select.disabled = !run.hasState
    select.title = run.hasState ? '手动改状态' : '成品文件没有台账，不能改状态'
    for (const value of ['active', 'completed', 'suspended', 'terminated']) {
      const opt = document.createElement('option')
      opt.value = value
      opt.textContent = STATUS_LABEL[value]
      select.append(opt)
    }
    select.value = run.status || 'active'
    select.addEventListener('change', () => setStatus(run, select.value))
    tools.append(select)
    row.append(tools)

    box.append(row)
  }
}

async function setStatus(run, status) {
  let reason = ''
  if (status === 'suspended' || status === 'terminated') {
    const answer = window.prompt(`${STATUS_LABEL[status]}原因（会写进台账）`, run.statusReason || '')
    if (answer === null) return
    reason = answer.trim()
  }
  try {
    const res = await fetch('/dsh-siwei/api/status', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rel: run.rel, status, reason }),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error || '改状态失败')
    toast(`已标记：${STATUS_LABEL[status]}`)
    await load()
  } catch (err) {
    toast(`改状态失败：${err.message}`)
  }
}

async function load() {
  try {
    const res = await fetch('/dsh-siwei/api/overview', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    $('workspace').textContent = data.workspace
    renderLines(data.lines || [])
    renderRuns(data.runs || [])
  } catch (err) {
    $('workspace').textContent = '读取失败：' + String(err.message || err)
  }
}

$('status-filter').addEventListener('change', () => renderRuns(currentRuns))
$('run-today').addEventListener('click', () => start('/siwei-pipeline 跑今天的生产线'))
addEventListener('message', (event) => {
  const data = event.data
  if (data && data.type === 'dsh-siwei:start-failed') toast('开新对话失败：' + data.message)
})
load()
