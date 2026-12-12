"""Публичные адреса: доверенный прокси (X-Forwarded-*) и абсолютные URL файлов.

FORWARDED_ALLOW_IPS — адреса и сети прокси через запятую («*» — доверять всем), по умолчанию 127.0.0.1.
Только для соединений с этих адресов учитываются X-Forwarded-For (реальный IP клиента — для лимита заявок),
X-Forwarded-Proto и X-Forwarded-Host (схема и хост абсолютных URL). Это то же, что uvicorn --proxy-headers,
плюс X-Forwarded-Host, поэтому uvicorn запускается с --no-proxy-headers.
PUBLIC_URL — явный внешний адрес сайта (https://zhk.example.com); если задан, URL строятся от него.
"""
import ipaddress
import os
import re

from starlette.requests import Request
from starlette.types import ASGIApp, Receive, Scope, Send

API_PREFIX = "/api/v1"
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").rstrip("/")
FORWARDED_ALLOW_IPS = os.environ.get("FORWARDED_ALLOW_IPS", "127.0.0.1")

_HOST_RE = re.compile(r"(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?")


def public_base(request: Request) -> str:
    """Внешний адрес сайта без завершающего «/»: PUBLIC_URL или схема и хост запроса (с учётом прокси)."""
    return PUBLIC_URL or str(request.base_url).rstrip("/")


def asset_url(base: str, asset_id: str) -> str:
    return f"{base}{API_PREFIX}/assets/{asset_id}/file"


class TrustedProxyMiddleware:
    def __init__(self, app: ASGIApp, trusted: str = "127.0.0.1") -> None:
        self.app = app
        items = [x.strip() for x in trusted.split(",") if x.strip()]
        self.trust_all = "*" in items
        self.networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
        self.literals: set[str] = set()  # не IP: например, путь unix-сокета
        for item in items:
            try:
                self.networks.append(ipaddress.ip_network(item, strict=False))
            except ValueError:
                self.literals.add(item)

    def is_trusted(self, host: str | None) -> bool:
        if self.trust_all:
            return True
        if not host:
            return False
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            return host in self.literals
        return any(ip in net for net in self.networks)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket"):
            client = scope.get("client")
            if self.is_trusted(client[0] if client else None):
                scope = self._apply_forwarded(scope)
        await self.app(scope, receive, send)

    def _apply_forwarded(self, scope: Scope) -> Scope:
        fwd: dict[bytes, list[str]] = {}
        for name, value in scope["headers"]:
            if name in (b"x-forwarded-for", b"x-forwarded-proto", b"x-forwarded-host"):
                fwd.setdefault(name, []).append(value.decode("latin-1"))
        if not fwd:
            return scope
        scope = dict(scope)
        if b"x-forwarded-for" in fwd:
            # Каждый прокси дописывает адрес справа: клиент — самый правый недоверенный адрес.
            chain = [h.strip() for h in ",".join(fwd[b"x-forwarded-for"]).split(",") if h.strip()]
            client = next((h for h in reversed(chain) if not self.is_trusted(h)), chain[0] if chain else None)
            if client:
                scope["client"] = (client, 0)
        if b"x-forwarded-proto" in fwd:
            proto = fwd[b"x-forwarded-proto"][0].split(",")[0].strip().lower()
            if proto in ("http", "https"):
                scope["scheme"] = proto if scope["type"] == "http" else proto.replace("http", "ws")
        if b"x-forwarded-host" in fwd:
            host = fwd[b"x-forwarded-host"][0].split(",")[0].strip()
            if _HOST_RE.fullmatch(host):
                headers = [(k, v) for k, v in scope["headers"] if k != b"host"]
                scope["headers"] = [(b"host", host.encode("latin-1")), *headers]
        return scope
