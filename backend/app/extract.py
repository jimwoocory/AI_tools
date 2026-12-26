"""Run document parsers in a short-lived process with bounded input, time and memory."""

import io
import os
import sys
import zipfile
from pathlib import Path


def extract(suffix: str, data: bytes, max_chars: int) -> str:
    if suffix == ".pdf":
        from pypdf import PdfReader

        if not data.startswith(b"%PDF-"):
            raise ValueError("无效的 PDF 文件。")
        pdf = PdfReader(io.BytesIO(data))
        if pdf.is_encrypted:
            raise ValueError("暂不支持加密 PDF，请先移除密码。")
        if len(pdf.pages) > 200:
            raise ValueError("PDF 最多支持 200 页，请先拆分。")
        parts = (page.extract_text() or "" for page in pdf.pages)
        return collect(parts, max_chars)
    if suffix == ".docx":
        from defusedxml.ElementTree import fromstring

        with zipfile.ZipFile(io.BytesIO(data)) as z:
            entry = z.getinfo("word/document.xml")
            if entry.file_size > 24 * 1024**2:
                raise ValueError("Word 正文解压后过大，请拆分文档。")
            root = fromstring(z.read(entry))
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        return collect(
            ("".join(t.text or "" for t in p.iter(ns + "t")) for p in root.iter(ns + "p")), max_chars
        )
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            continue
        if "\x00" in text:
            break
        return text
    raise ValueError("请使用 UTF-8 或 GB18030 编码的纯文本文件。")


def collect(parts, max_chars):
    size = 0
    output = []
    for part in parts:
        if part.strip():
            size += len(part)
            if size > max_chars:
                raise OverflowError
            output.append(part.strip())
    return "\n\n".join(output)


def process(suffix: str, data: bytes, max_chars: int):
    import subprocess

    if suffix not in (".docx", ".pdf"):
        return extract(suffix, data, max_chars)
    try:
        r = subprocess.run(
            [sys.executable, "-I", str(Path(__file__).resolve()), suffix, str(max_chars)],
            input=data,
            capture_output=True,
            timeout=15,
            env={k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "TEMP", "TMP") if k in os.environ},
        )
    except subprocess.TimeoutExpired:
        raise ValueError("文档解析超时，请尝试拆分文档。") from None
    if r.returncode == 2:
        raise ValueError(r.stdout.decode("utf-8")[:200])
    if r.returncode:
        raise ValueError("文档无法解析，请检查格式或改用纯文本文件。")
    return r.stdout.decode("utf-8")


if __name__ == "__main__":
    if sys.platform.startswith("linux"):
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (640 * 1024**2,) * 2)
        resource.setrlimit(resource.RLIMIT_CPU, (10, 12))
    try:
        result = extract(sys.argv[1], sys.stdin.buffer.read(), int(sys.argv[2]))
        sys.stdout.buffer.write(result.encode("utf-8"))
    except OverflowError:
        sys.stdout.buffer.write("正文过长，请拆分到每份 15 万字符以内。".encode())
        sys.exit(2)
    except ValueError as e:
        if str(e).startswith(("无效的 PDF", "暂不支持加密", "PDF 最多支持", "Word 正文")):
            sys.stdout.buffer.write(str(e).encode())
            sys.exit(2)
        sys.exit(1)
    except Exception:
        sys.exit(1)
