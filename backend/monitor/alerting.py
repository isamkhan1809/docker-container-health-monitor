from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal


@dataclass
class Alert:
    container_name: str
    metric: str
    value: float
    threshold: float
    timestamp: str
    severity: Literal["warning", "critical"]

    def to_dict(self) -> dict:
        return {
            "container_name": self.container_name,
            "metric": self.metric,
            "value": self.value,
            "threshold": self.threshold,
            "timestamp": self.timestamp,
            "severity": self.severity,
        }


class AlertManager:
    def __init__(self, cpu_threshold: float = 80.0, memory_threshold: float = 80.0):
        self.cpu_threshold = cpu_threshold
        self.memory_threshold = memory_threshold
        self._alerts: list[Alert] = []
        self._max_alerts = 500

    def set_thresholds(self, cpu_threshold: float = None, memory_threshold: float = None):
        if cpu_threshold is not None:
            self.cpu_threshold = float(cpu_threshold)
        if memory_threshold is not None:
            self.memory_threshold = float(memory_threshold)

    def check_thresholds(self, container_name: str, stats: dict) -> list[Alert]:
        new_alerts = []
        now = datetime.utcnow().isoformat() + "Z"

        cpu = stats.get("cpu_percent", 0.0)
        if cpu >= self.cpu_threshold:
            severity = "critical" if cpu >= min(self.cpu_threshold * 1.25, 100) else "warning"
            alert = Alert(
                container_name=container_name,
                metric="cpu_percent",
                value=cpu,
                threshold=self.cpu_threshold,
                timestamp=now,
                severity=severity,
            )
            new_alerts.append(alert)

        mem_pct = stats.get("memory_percent", 0.0)
        if mem_pct >= self.memory_threshold:
            severity = "critical" if mem_pct >= min(self.memory_threshold * 1.25, 100) else "warning"
            alert = Alert(
                container_name=container_name,
                metric="memory_percent",
                value=mem_pct,
                threshold=self.memory_threshold,
                timestamp=now,
                severity=severity,
            )
            new_alerts.append(alert)

        self._alerts.extend(new_alerts)
        # Keep only the most recent alerts
        if len(self._alerts) > self._max_alerts:
            self._alerts = self._alerts[-self._max_alerts:]

        return new_alerts

    def get_all_alerts(self) -> list[dict]:
        return [a.to_dict() for a in reversed(self._alerts)]

    def clear_alerts(self):
        self._alerts = []
