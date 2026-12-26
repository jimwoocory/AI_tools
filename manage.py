"""Run from the checkout or the source archive with Python 3.11+."""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "frontend"
API = ROOT / "backend"


def run(where: Path, program: str, *args: str):
    path = shutil.which(program)
    if not path:
        hint = {"npm": "请安装 Node.js 24。", "uv": "请先运行 python -m pip install uv。"}[program]
        raise SystemExit(f"找不到 {program}。{hint}")
    print(f"  {where.name} › {program} {' '.join(args)}", flush=True)
    subprocess.run([path, *args], cwd=where, check=True)


def backend(*args: str):
    run(API, "uv", "run", "--frozen", *args)


def frontend(*args: str):
    run(WEB, "npm", *args)


def setup():
    run(API, "uv", "sync", "--frozen")
    frontend("ci", "--no-fund", "--no-audit")
    frontend("run", "build")
    print("工作台已构建完成。运行 python manage.py start 启动。")


def start(port: int):
    if not (1 <= port <= 65535):
        raise SystemExit("端口范围为 1–65535。")
    if not (WEB / "dist" / "index.html").exists():
        setup()
    backend(
        "--no-dev",
        "--inexact",
        "uvicorn",
        "app.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        str(port),
        "--no-access-log",
        "--workers",
        "1",
    )


def verify(browser: bool):
    run(API, "uv", "lock", "--check")
    backend("ruff", "check", ".", "../manage.py")
    backend("ruff", "format", "--check", ".", "../manage.py")
    backend("pytest", "-q", "--tb=short")
    frontend("run", "format:check")
    frontend("run", "lint")
    frontend("test")
    frontend("run", "build")
    if browser:
        frontend("run", "e2e", "--", "--reporter=line")


def main():
    parser = argparse.ArgumentParser(description="云屿 AI 个人工作台")
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("setup", help="按锁文件安装依赖并构建前端")
    serve = actions.add_parser("start", help="仅在本机启动，默认端口 3000")
    serve.add_argument("--port", type=int, default=os.environ.get("PORT") or "3000")
    check = actions.add_parser("verify", help="检查代码、运行测试并构建前端")
    check.add_argument("--browser", action="store_true", help="同时运行 Playwright 和无障碍测试")
    copy = actions.add_parser("backup", help="将数据库和工作区密钥备份到新目录")
    copy.add_argument("target", type=Path)
    restore = actions.add_parser("restore", help="校验备份并恢复到新目录，不覆盖当前工作区")
    restore.add_argument("source", type=Path)
    restore.add_argument("target", type=Path)
    args = parser.parse_args()
    match args.action:
        case "setup":
            setup()
        case "start":
            start(args.port)
        case "verify":
            verify(args.browser)
        case "backup":
            backend("--no-dev", "--inexact", "python", "-m", "app.backup", str(args.target.resolve()))
        case "restore":
            backend(
                "--no-dev",
                "--inexact",
                "python",
                "-m",
                "app.backup",
                str(args.target.resolve()),
                "--restore-from",
                str(args.source.resolve()),
            )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.returncode)
