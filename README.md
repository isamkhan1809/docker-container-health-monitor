<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&height=220&color=gradient&customColorList=6,8,12,14,20&text=Docker%20Container%20Health%20Monitor&fontColor=ffffff&fontSize=36&fontAlignY=38&desc=Real-Time%20Observability%20Dashboard&descAlignY=58&descSize=18" width="100%" />
</p>

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=22&pause=1000&color=9333EA&center=true&vCenter=true&width=700&lines=Docker+Container+Health+Monitor;Real-Time+CPU+%C2%B7+Memory+%C2%B7+Network+Monitoring;WebSocket+Live+Dashboard+%7C+Alerting;Python+%7C+Docker+SDK+%7C+FastAPI+%7C+React" alt="Typing SVG" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/Docker-SDK-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
  <img src="https://img.shields.io/badge/FastAPI-0.100+-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/License-MIT-9333EA?style=for-the-badge" />
</p>

---

## Overview

**Docker Container Health Monitor** is a full-stack observability dashboard that streams live Docker container metrics directly to your browser via WebSockets. Monitor CPU, memory, and network I/O across all containers in real time, trigger container lifecycle actions, and receive configurable threshold alerts — all from a single dark-themed UI.

---

## Metrics Monitored

| Metric | Source | Description |
|---|---|---|
| **CPU %** | `docker stats` | Per-container CPU utilization (delta calculation) |
| **Memory Usage** | `docker stats` | Actual memory in use (MB), excluding cache |
| **Memory Limit** | `docker stats` | Container memory limit (MB) |
| **Memory %** | Calculated | `(usage / limit) × 100` |
| **Network RX** | `docker stats` | Total bytes received across all interfaces |
| **Network TX** | `docker stats` | Total bytes transmitted across all interfaces |
| **Block Read** | `docker stats` | Bytes read from block devices |
| **Block Write** | `docker stats` | Bytes written to block devices |
| **Status** | Docker API | `running` / `stopped` / `paused` / `exited` |

---

## Alert Thresholds

Thresholds are configurable at runtime via the dashboard or the REST API:

| Metric | Default Warning | Severity Logic |
|---|---|---|
| CPU % | 80% | `warning` below 1.25× threshold; `critical` above |
| Memory % | 80% | `warning` below 1.25× threshold; `critical` above |

Configure via the UI panel or:

```bash
curl -X POST http://localhost:8000/alerts/config \
  -H "Content-Type: application/json" \
  -d '{"cpu_threshold": 75, "memory_threshold": 85}'
```

---

## Quick Start

> **Requires:** Docker Desktop (or Docker Engine) running locally, Python 3.11+, Node.js 18+

### Backend

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/containers` | List all containers (running + stopped) |
| `GET` | `/containers/{id}/stats` | Snapshot stats for a container |
| `POST` | `/containers/{id}/action` | Execute `start` / `stop` / `restart` / `pause` / `unpause` |
| `GET` | `/alerts` | Retrieve all recorded threshold breaches |
| `POST` | `/alerts/config` | Update CPU / memory thresholds |
| `GET` | `/health` | Health check — confirms Docker daemon connectivity |
| `WS` | `/ws` | WebSocket stream — broadcasts all container stats every 3 s |

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (React + Vite)                │
│  ┌────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │ Container  │  │ Alerts Panel │  │  Config Panel   │  │
│  │   Cards    │  │              │  │  (thresholds)   │  │
│  │ CPU Gauge  │  │ severity     │  │                 │  │
│  │ Mem Bar    │  │ colors       │  │                 │  │
│  │ Sparkline  │  │              │  │                 │  │
│  └─────┬──────┘  └──────────────┘  └─────────────────┘  │
│        │ WebSocket /ws (auto-reconnect)                  │
└────────┼────────────────────────────────────────────────┘
         │
┌────────▼────────────────────────────────────────────────┐
│               FastAPI Backend (Python)                   │
│                                                          │
│  ┌─────────────────┐    ┌──────────────────────────┐    │
│  │  DockerMonitor  │    │      AlertManager        │    │
│  │  (docker-py)    │    │  check_thresholds()      │    │
│  │  list_containers│    │  configurable CPU / Mem  │    │
│  │  get_stats()    │    │  severity: warn/critical │    │
│  │  execute_action │    └──────────────────────────┘    │
│  └────────┬────────┘                                     │
│           │ broadcast loop (asyncio, 3 s interval)       │
└───────────┼─────────────────────────────────────────────┘
            │
┌───────────▼─────────────────────────────────────────────┐
│                Docker Engine / Docker Desktop            │
│         (via UNIX socket / docker.from_env())            │
└─────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
docker-container-health-monitor/
├── backend/
│   ├── main.py                  # FastAPI app, WebSocket broadcast loop
│   ├── requirements.txt
│   └── monitor/
│       ├── __init__.py
│       ├── docker_client.py     # DockerMonitor — stats parsing, actions
│       └── alerting.py          # AlertManager, Alert dataclass
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js           # Proxy: /containers, /alerts, /ws → :8000
    └── src/
        ├── main.jsx
        ├── App.jsx              # Dashboard UI, WebSocket client
        └── App.css              # Dark purple theme
```

---

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&height=120&color=gradient&customColorList=6,8,12,14,20&section=footer" width="100%" />
</p>
