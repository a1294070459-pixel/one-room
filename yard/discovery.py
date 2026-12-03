"""院子在绑定回环端口之后公布当前入口。不保存密钥内容或人物状态。"""
import json
import os
import tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit


def runtime_file():
    if os.environ.get("ONE_ROOM_YARD_RUNTIME"):
        return Path(os.environ["ONE_ROOM_YARD_RUNTIME"])
    home = Path(os.environ.get("DSH_HOME") or Path.home() / ".dsh")
    return home / "dsh-pet" / "yard-runtime.json"


def choose_entry(web_root, selected=None):
    root = Path(web_root).resolve()
    if selected:
        page = (root / selected).resolve()
    elif (root / "index.html").is_file():
        page = root / "index.html"
    else:
        pages = sorted(root.glob("*.html"))
        if len(pages) != 1:
            raise ValueError("有多个候选入口或找不到页面，请设置 YARD_ENTRY")
        page = pages[0].resolve()
    if not page.is_relative_to(root) or not page.is_file() or page.suffix.lower() != ".html":
        raise ValueError("入口必须是网页目录内的 HTML 文件")
    return "/" + quote(page.relative_to(root).as_posix(), safe="/")


def announce(base_url, entry_path, key_file=None, status_path="/api/status", destination=None):
    url = urlsplit(base_url)
    if url.scheme != "http" or url.hostname not in ("127.0.0.1", "localhost", "::1") or url.username or url.password or url.path not in ("", "/") or url.query or url.fragment:
        raise ValueError("院子需要本机 HTTP 地址")
    for route in (entry_path, status_path):
        if not route.startswith("/") or route.startswith("//") or any(c in route for c in "\\?#\r\n"):
            raise ValueError("入口和状态接口须为同源路径")
    cfg = {"baseUrl":base_url, "entryPath":entry_path, "statusPath":status_path}
    if key_file is not None:
        cfg["keyFile"] = str(Path(key_file).resolve())
    path = Path(destination) if destination is not None else runtime_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".yard-runtime-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf8") as f:
            json.dump(cfg, f, ensure_ascii=False)
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)

