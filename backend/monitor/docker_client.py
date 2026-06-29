import docker
from docker.errors import DockerException, NotFound, APIError
from typing import Optional


class DockerMonitor:
    def __init__(self):
        try:
            self.client = docker.from_env()
        except DockerException as e:
            raise RuntimeError(f"Failed to connect to Docker daemon: {e}")

    def list_containers(self) -> list[dict]:
        containers = []
        try:
            for c in self.client.containers.list(all=True):
                ports = {}
                if c.ports:
                    for container_port, bindings in c.ports.items():
                        if bindings:
                            ports[container_port] = [
                                {"HostIp": b.get("HostIp", ""), "HostPort": b.get("HostPort", "")}
                                for b in bindings
                            ]
                        else:
                            ports[container_port] = None

                containers.append({
                    "id": c.id,
                    "short_id": c.short_id,
                    "name": c.name,
                    "status": c.status,
                    "image": c.image.tags[0] if c.image.tags else c.image.short_id,
                    "created": c.attrs.get("Created", ""),
                    "ports": ports,
                })
        except DockerException as e:
            raise RuntimeError(f"Failed to list containers: {e}")
        return containers

    def get_stats(self, container_id: str) -> Optional[dict]:
        try:
            container = self.client.containers.get(container_id)
            if container.status != "running":
                return None
            raw = container.stats(stream=False)
            cpu = self._parse_cpu_percent(raw)
            mem = self._parse_memory(raw)
            net = self._parse_network(raw)
            blk = self._parse_block(raw)
            return {
                "cpu_percent": cpu,
                "memory_usage_mb": mem["usage_mb"],
                "memory_limit_mb": mem["limit_mb"],
                "memory_percent": mem["percent"],
                "network_rx_bytes": net["rx"],
                "network_tx_bytes": net["tx"],
                "block_read": blk["read"],
                "block_write": blk["write"],
            }
        except NotFound:
            return None
        except DockerException as e:
            raise RuntimeError(f"Failed to get stats for {container_id}: {e}")

    def execute_action(self, container_id: str, action: str) -> bool:
        valid_actions = {"start", "stop", "restart", "pause", "unpause"}
        if action not in valid_actions:
            raise ValueError(f"Invalid action '{action}'. Must be one of {valid_actions}")
        try:
            container = self.client.containers.get(container_id)
            getattr(container, action)()
            return True
        except NotFound:
            raise ValueError(f"Container '{container_id}' not found")
        except APIError as e:
            raise RuntimeError(f"Docker API error executing '{action}' on {container_id}: {e}")

    def _parse_cpu_percent(self, stats: dict) -> float:
        try:
            cpu_stats = stats.get("cpu_stats", {})
            precpu_stats = stats.get("precpu_stats", {})

            cpu_delta = (
                cpu_stats.get("cpu_usage", {}).get("total_usage", 0)
                - precpu_stats.get("cpu_usage", {}).get("total_usage", 0)
            )
            system_delta = (
                cpu_stats.get("system_cpu_usage", 0)
                - precpu_stats.get("system_cpu_usage", 0)
            )
            num_cpus = cpu_stats.get("online_cpus") or len(
                cpu_stats.get("cpu_usage", {}).get("percpu_usage", [1])
            )

            if system_delta > 0 and cpu_delta > 0:
                return round((cpu_delta / system_delta) * num_cpus * 100.0, 2)
            return 0.0
        except Exception:
            return 0.0

    def _parse_memory(self, stats: dict) -> dict:
        try:
            mem_stats = stats.get("memory_stats", {})
            usage = mem_stats.get("usage", 0)
            cache = mem_stats.get("stats", {}).get("cache", 0)
            actual_usage = usage - cache
            limit = mem_stats.get("limit", 1)
            usage_mb = round(actual_usage / (1024 * 1024), 2)
            limit_mb = round(limit / (1024 * 1024), 2)
            percent = round((actual_usage / limit) * 100.0, 2) if limit > 0 else 0.0
            return {"usage_mb": usage_mb, "limit_mb": limit_mb, "percent": percent}
        except Exception:
            return {"usage_mb": 0.0, "limit_mb": 0.0, "percent": 0.0}

    def _parse_network(self, stats: dict) -> dict:
        try:
            networks = stats.get("networks", {})
            rx = sum(v.get("rx_bytes", 0) for v in networks.values())
            tx = sum(v.get("tx_bytes", 0) for v in networks.values())
            return {"rx": rx, "tx": tx}
        except Exception:
            return {"rx": 0, "tx": 0}

    def _parse_block(self, stats: dict) -> dict:
        try:
            blk_stats = stats.get("blkio_stats", {}).get("io_service_bytes_recursive", []) or []
            read_bytes = 0
            write_bytes = 0
            for entry in blk_stats:
                op = entry.get("op", "").lower()
                value = entry.get("value", 0)
                if op == "read":
                    read_bytes += value
                elif op == "write":
                    write_bytes += value
            return {"read": read_bytes, "write": write_bytes}
        except Exception:
            return {"read": 0, "write": 0}
