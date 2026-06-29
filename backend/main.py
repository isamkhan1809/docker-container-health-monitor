import asyncio
import json
import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from monitor.docker_client import DockerMonitor
from monitor.alerting import AlertManager

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

docker_monitor: Optional[DockerMonitor] = None
alert_manager = AlertManager()
connected_websockets: list[WebSocket] = []


@asynccontextmanager
async def lifespan(app: FastAPI):
    global docker_monitor
    try:
        docker_monitor = DockerMonitor()
        logger.info("Docker client connected successfully.")
    except RuntimeError as e:
        logger.error(f"Could not connect to Docker: {e}")
    task = asyncio.create_task(broadcast_stats_loop())
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="Docker Health Monitor", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Models ───────────────────────────────────────────────────────────────────

class ActionRequest(BaseModel):
    action: str  # start | stop | restart | pause | unpause


class AlertConfig(BaseModel):
    cpu_threshold: Optional[float] = None
    memory_threshold: Optional[float] = None


# ─── Helpers ──────────────────────────────────────────────────────────────────

def get_monitor() -> DockerMonitor:
    if docker_monitor is None:
        raise HTTPException(status_code=503, detail="Docker daemon not available")
    return docker_monitor


async def broadcast_stats_loop():
    """Broadcast stats for all running containers to all WS clients every 3 seconds."""
    while True:
        await asyncio.sleep(3)
        if not connected_websockets:
            continue
        monitor = docker_monitor
        if monitor is None:
            continue
        try:
            containers = monitor.list_containers()
            payload = []
            for c in containers:
                entry = {**c}
                if c["status"] == "running":
                    try:
                        stats = monitor.get_stats(c["id"])
                        if stats:
                            alert_manager.check_thresholds(c["name"], stats)
                            entry["stats"] = stats
                    except Exception as e:
                        logger.warning(f"Stats fetch error for {c['name']}: {e}")
                        entry["stats"] = None
                else:
                    entry["stats"] = None
                payload.append(entry)

            message = json.dumps({"type": "stats_update", "data": payload})
            dead = []
            for ws in connected_websockets:
                try:
                    await ws.send_text(message)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                connected_websockets.remove(ws)
        except Exception as e:
            logger.error(f"Broadcast loop error: {e}")


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/containers")
def list_containers():
    monitor = get_monitor()
    try:
        return monitor.list_containers()
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/containers/{container_id}/stats")
def get_container_stats(container_id: str):
    monitor = get_monitor()
    try:
        stats = monitor.get_stats(container_id)
        if stats is None:
            raise HTTPException(status_code=404, detail="Container not found or not running")
        return stats
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/containers/{container_id}/action")
def container_action(container_id: str, body: ActionRequest):
    monitor = get_monitor()
    valid = {"start", "stop", "restart", "pause", "unpause"}
    if body.action not in valid:
        raise HTTPException(status_code=400, detail=f"Invalid action. Must be one of {valid}")
    try:
        result = monitor.execute_action(container_id, body.action)
        return {"success": result, "action": body.action, "container_id": container_id}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/alerts")
def get_alerts():
    return alert_manager.get_all_alerts()


@app.post("/alerts/config")
def set_alert_config(config: AlertConfig):
    alert_manager.set_thresholds(
        cpu_threshold=config.cpu_threshold,
        memory_threshold=config.memory_threshold,
    )
    return {
        "success": True,
        "cpu_threshold": alert_manager.cpu_threshold,
        "memory_threshold": alert_manager.memory_threshold,
    }


@app.get("/health")
def health_check():
    return {"status": "ok", "docker_connected": docker_monitor is not None}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    connected_websockets.append(websocket)
    logger.info(f"WebSocket client connected. Total: {len(connected_websockets)}")
    try:
        while True:
            # Keep alive — client can send pings
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        pass
    finally:
        if websocket in connected_websockets:
            connected_websockets.remove(websocket)
        logger.info(f"WebSocket client disconnected. Total: {len(connected_websockets)}")
