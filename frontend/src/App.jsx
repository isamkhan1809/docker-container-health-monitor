import { useState, useEffect, useRef, useCallback } from 'react'

// ─── Utilities ────────────────────────────────────────────────────────────────

function formatBytes(bytes) {
  if (bytes === undefined || bytes === null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function formatTime(iso) {
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString()
  } catch {
    return iso
  }
}

function getMetricColor(value, warn = 70, crit = 90) {
  if (value >= crit) return '#ef4444'
  if (value >= warn) return '#eab308'
  return '#9333ea'
}

// ─── CPU Arc Gauge ─────────────────────────────────────────────────────────────

function CpuGauge({ value = 0 }) {
  // Arc parameters: half-circle, r=30, centre (40, 40)
  const r = 30
  const cx = 40
  const cy = 40
  const startAngle = -180
  const endAngle = 0
  const circumference = Math.PI * r  // half circle arc length

  const pct = Math.min(100, Math.max(0, value))
  const fill = (pct / 100) * circumference
  const dashOffset = circumference - fill
  const color = getMetricColor(pct)

  // arc path helper
  const polarToCartesian = (angle) => {
    const rad = (angle * Math.PI) / 180
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    }
  }

  const start = polarToCartesian(startAngle)
  const end = polarToCartesian(endAngle)
  const arcPath = `M ${start.x} ${start.y} A ${r} ${r} 0 0 1 ${end.x} ${end.y}`

  return (
    <div className="cpu-gauge-wrap">
      <div className="cpu-arc">
        <svg viewBox="10 12 60 32" width="80" height="44">
          <path d={arcPath} className="arc-bg" />
          <path
            d={arcPath}
            className="arc-fill"
            stroke={color}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="arc-text" style={{ color }}>{pct.toFixed(1)}%</div>
      </div>
    </div>
  )
}

// ─── Memory Bar ────────────────────────────────────────────────────────────────

function MemBar({ usageMb = 0, limitMb = 0, percent = 0 }) {
  const color = getMetricColor(percent)
  return (
    <div className="mem-bar-wrap">
      <div className="metric-value" style={{ color }}>{percent.toFixed(1)}%</div>
      <div className="mem-bar-track">
        <div
          className="mem-bar-fill"
          style={{ width: `${Math.min(100, percent)}%`, background: color }}
        />
      </div>
      <div className="mem-details">
        {usageMb.toFixed(0)} MB / {limitMb.toFixed(0)} MB
      </div>
    </div>
  )
}

// ─── Sparkline ─────────────────────────────────────────────────────────────────

function Sparkline({ data = [], color = '#9333ea' }) {
  if (data.length < 2) {
    return (
      <div className="sparkline-wrap">
        <div className="sparkline-label">CPU History</div>
        <svg className="sparkline-svg" viewBox="0 0 300 40">
          <text x="10" y="26" fill="#484f58" fontSize="11">Collecting data…</text>
        </svg>
      </div>
    )
  }

  const w = 300
  const h = 40
  const max = Math.max(...data, 1)
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - (v / max) * (h - 4) - 2
    return `${x},${y}`
  })
  const polyline = points.join(' ')

  // area fill
  const areaPoints = `0,${h} ${polyline} ${w},${h}`

  return (
    <div className="sparkline-wrap">
      <div className="sparkline-label">CPU History (last {data.length} points)</div>
      <svg className="sparkline-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`sg-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill={`url(#sg-${color.replace('#', '')})`} />
        <polyline points={polyline} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

// ─── Container Card ────────────────────────────────────────────────────────────

function ContainerCard({ container, cpuHistory, onAction }) {
  const { id, short_id, name, status, image, stats } = container
  const isRunning = status === 'running'
  const isPaused = status === 'paused'

  const handleAction = async (action) => {
    try {
      const res = await fetch(`/containers/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!res.ok) throw new Error(await res.text())
      onAction?.()
    } catch (err) {
      console.error('Action failed:', err)
    }
  }

  return (
    <div className={`container-card ${status}`}>
      <div className="card-header">
        <div>
          <div className="card-name">{name}</div>
          <div className="card-image">{image}</div>
        </div>
        <div className={`status-badge ${status}`}>
          <span className="dot" />
          {status}
        </div>
      </div>

      <div className="metrics">
        {/* CPU */}
        <div className="metric">
          <div className="metric-label">CPU</div>
          {isRunning && stats ? (
            <CpuGauge value={stats.cpu_percent} />
          ) : (
            <div className="metric-value" style={{ color: 'var(--text-muted)' }}>—</div>
          )}
        </div>

        {/* Memory */}
        <div className="metric">
          <div className="metric-label">Memory</div>
          {isRunning && stats ? (
            <MemBar
              usageMb={stats.memory_usage_mb}
              limitMb={stats.memory_limit_mb}
              percent={stats.memory_percent}
            />
          ) : (
            <div className="metric-value" style={{ color: 'var(--text-muted)' }}>—</div>
          )}
        </div>

        {/* Network */}
        <div className="network-row">
          <div className="net-stat">
            <span className="net-icon">↓</span>
            <div className="net-info">
              <div className="net-label">RX</div>
              <div className="net-value">
                {isRunning && stats ? formatBytes(stats.network_rx_bytes) : '—'}
              </div>
            </div>
          </div>
          <div className="net-stat">
            <span className="net-icon">↑</span>
            <div className="net-info">
              <div className="net-label">TX</div>
              <div className="net-value">
                {isRunning && stats ? formatBytes(stats.network_tx_bytes) : '—'}
              </div>
            </div>
          </div>
          <div className="net-stat">
            <span className="net-icon">💾</span>
            <div className="net-info">
              <div className="net-label">Disk R/W</div>
              <div className="net-value">
                {isRunning && stats
                  ? `${formatBytes(stats.block_read)} / ${formatBytes(stats.block_write)}`
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Sparkline */}
        <Sparkline data={cpuHistory || []} />
      </div>

      <div className="card-actions">
        <button
          className="action-btn start"
          disabled={isRunning || isPaused}
          onClick={() => handleAction('start')}
        >Start</button>
        <button
          className="action-btn stop"
          disabled={!isRunning && !isPaused}
          onClick={() => handleAction('stop')}
        >Stop</button>
        <button
          className="action-btn restart"
          disabled={!isRunning}
          onClick={() => handleAction('restart')}
        >Restart</button>
        {isPaused ? (
          <button
            className="action-btn"
            onClick={() => handleAction('unpause')}
          >Unpause</button>
        ) : (
          <button
            className="action-btn"
            disabled={!isRunning}
            onClick={() => handleAction('pause')}
          >Pause</button>
        )}
      </div>
    </div>
  )
}

// ─── Alerts Panel ──────────────────────────────────────────────────────────────

function AlertsPanel({ alerts }) {
  if (!alerts.length) {
    return (
      <div className="no-alerts">
        <span>✅</span>
        <span>No active alerts — all thresholds within limits.</span>
      </div>
    )
  }

  return (
    <div className="alerts-list">
      {alerts.slice(0, 50).map((a, i) => (
        <div key={i} className={`alert-item ${a.severity}`}>
          <span className="alert-severity">{a.severity}</span>
          <div className="alert-body">
            <div className="alert-container">{a.container_name}</div>
            <div className="alert-detail">
              {a.metric === 'cpu_percent' ? 'CPU' : 'Memory'}: {a.value.toFixed(1)}% &gt; {a.threshold}%
            </div>
          </div>
          <span className="alert-time">{formatTime(a.timestamp)}</span>
        </div>
      ))}
    </div>
  )
}

// ─── Alert Config ──────────────────────────────────────────────────────────────

function AlertConfig({ onSaved }) {
  const [cpu, setCpu] = useState('80')
  const [mem, setMem] = useState('80')
  const [saved, setSaved] = useState(false)

  const handleSave = async () => {
    try {
      const res = await fetch('/alerts/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpu_threshold: parseFloat(cpu),
          memory_threshold: parseFloat(mem),
        }),
      })
      if (res.ok) {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
        onSaved?.()
      }
    } catch (err) {
      console.error('Config save failed:', err)
    }
  }

  return (
    <div className="config-panel">
      <div className="config-title">⚙️ Alert Thresholds</div>
      <div className="config-row">
        <div className="config-field">
          <label>CPU Threshold (%)</label>
          <input
            className="config-input"
            type="number"
            min="1"
            max="100"
            value={cpu}
            onChange={(e) => setCpu(e.target.value)}
          />
        </div>
        <div className="config-field">
          <label>Memory Threshold (%)</label>
          <input
            className="config-input"
            type="number"
            min="1"
            max="100"
            value={mem}
            onChange={(e) => setMem(e.target.value)}
          />
        </div>
        <button className="config-btn" onClick={handleSave}>
          {saved ? '✓ Saved' : 'Apply'}
        </button>
      </div>
    </div>
  )
}

// ─── Main App ──────────────────────────────────────────────────────────────────

const WS_URL = `ws://${window.location.host}/ws`
const MAX_HISTORY = 60

export default function App() {
  const [containers, setContainers] = useState([])
  const [alerts, setAlerts] = useState([])
  const [wsStatus, setWsStatus] = useState('connecting') // connecting | connected | disconnected
  const [loading, setLoading] = useState(true)
  const [cpuHistories, setCpuHistories] = useState({}) // id -> number[]
  const wsRef = useRef(null)
  const reconnectTimer = useRef(null)
  const mountedRef = useRef(true)

  // Initial fetch
  const fetchContainers = useCallback(async () => {
    try {
      const res = await fetch('/containers')
      if (!res.ok) throw new Error('Failed to fetch')
      const data = await res.json()
      if (mountedRef.current) {
        setContainers(data)
        setLoading(false)
      }
    } catch (err) {
      console.error('fetchContainers error:', err)
      setLoading(false)
    }
  }, [])

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch('/alerts')
      if (!res.ok) return
      const data = await res.json()
      if (mountedRef.current) setAlerts(data)
    } catch {}
  }, [])

  // WebSocket
  const connectWs = useCallback(() => {
    if (!mountedRef.current) return
    try {
      const ws = new WebSocket(WS_URL)
      wsRef.current = ws
      setWsStatus('connecting')

      ws.onopen = () => {
        if (!mountedRef.current) return
        setWsStatus('connected')
        // keep-alive ping
        const ping = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping')
        }, 20000)
        ws._pingInterval = ping
      }

      ws.onmessage = (e) => {
        if (!mountedRef.current) return
        try {
          const msg = JSON.parse(e.data)
          if (msg.type === 'stats_update') {
            setContainers(msg.data)
            // Update CPU history
            setCpuHistories((prev) => {
              const next = { ...prev }
              for (const c of msg.data) {
                if (c.stats?.cpu_percent !== undefined) {
                  const hist = prev[c.id] || []
                  next[c.id] = [...hist, c.stats.cpu_percent].slice(-MAX_HISTORY)
                }
              }
              return next
            })
            // Refresh alerts on each update
            fetchAlerts()
          }
        } catch {}
      }

      ws.onclose = () => {
        if (!mountedRef.current) return
        clearInterval(ws._pingInterval)
        setWsStatus('disconnected')
        // Auto-reconnect after 4s
        reconnectTimer.current = setTimeout(connectWs, 4000)
      }

      ws.onerror = () => {
        ws.close()
      }
    } catch (err) {
      setWsStatus('disconnected')
      reconnectTimer.current = setTimeout(connectWs, 4000)
    }
  }, [fetchAlerts])

  useEffect(() => {
    mountedRef.current = true
    fetchContainers()
    fetchAlerts()
    connectWs()
    return () => {
      mountedRef.current = false
      clearTimeout(reconnectTimer.current)
      wsRef.current?.close()
    }
  }, [fetchContainers, fetchAlerts, connectWs])

  // Summary counts
  const running = containers.filter((c) => c.status === 'running').length
  const stopped = containers.filter((c) => ['stopped', 'exited'].includes(c.status)).length
  const paused = containers.filter((c) => c.status === 'paused').length

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header-brand">
          <div className="header-logo">🐳</div>
          <div>
            <div className="header-title">Docker Health Monitor</div>
            <div className="header-subtitle">Real-time container observability</div>
          </div>
        </div>
        <div className="header-controls">
          <div className={`conn-badge ${wsStatus}`}>
            <span className="conn-dot" />
            {wsStatus === 'connected' ? 'Live' : wsStatus === 'connecting' ? 'Connecting…' : 'Disconnected'}
          </div>
        </div>
      </header>

      <main className="main">
        {/* Stats Bar */}
        <div className="stats-bar">
          <div className="stat-card">
            <div className="stat-icon purple">📦</div>
            <div className="stat-info">
              <div className="stat-value">{containers.length}</div>
              <div className="stat-label">Total Containers</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon green">▶</div>
            <div className="stat-info">
              <div className="stat-value" style={{ color: 'var(--green)' }}>{running}</div>
              <div className="stat-label">Running</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon red">■</div>
            <div className="stat-info">
              <div className="stat-value" style={{ color: 'var(--red)' }}>{stopped}</div>
              <div className="stat-label">Stopped</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon yellow">⏸</div>
            <div className="stat-info">
              <div className="stat-value" style={{ color: 'var(--yellow)' }}>{paused}</div>
              <div className="stat-label">Paused</div>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon red">🔔</div>
            <div className="stat-info">
              <div className="stat-value" style={{ color: alerts.length > 0 ? 'var(--red)' : 'var(--text-primary)' }}>
                {alerts.length}
              </div>
              <div className="stat-label">Alerts</div>
            </div>
          </div>
        </div>

        {/* Alert Config */}
        <AlertConfig onSaved={fetchAlerts} />

        {/* Alerts Panel */}
        <div className="alerts-section">
          <div className="section-header">
            <div className="section-title">
              🔔 Alerts
              {alerts.length > 0 && <span className="count-badge">{alerts.length}</span>}
            </div>
          </div>
          <AlertsPanel alerts={alerts} />
        </div>

        {/* Container Grid */}
        <div className="section-header">
          <div className="section-title">
            📦 Containers
            <span className="count-badge">{containers.length}</span>
          </div>
        </div>

        {loading ? (
          <div className="loading">
            <div className="spinner" />
            Connecting to Docker…
          </div>
        ) : containers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🐳</div>
            <div className="empty-text">No containers found</div>
            <div className="empty-sub">Make sure Docker is running and you have containers created.</div>
          </div>
        ) : (
          <div className="container-grid">
            {containers.map((c) => (
              <ContainerCard
                key={c.id}
                container={c}
                cpuHistory={cpuHistories[c.id]}
                onAction={fetchContainers}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
