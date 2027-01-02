#!/usr/bin/env python3
"""本地静态服务：只给 Axel 隔离原型用，不代理任何外部请求。"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse, mimetypes, re, sys
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

_HERE = Path(__file__).resolve()
ROOT = (_HERE.parents[2] if len(_HERE.parents) > 2 else Path.cwd()) / "deliverables/family-studio/motion-prototype/site"

class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        rel = clean.lstrip("/")
        target = (Path(self.directory) / rel).resolve()
        base = Path(self.directory).resolve()
        if not target.is_relative_to(base):
            return str(base / "__missing__")
        return str(target)

    def guess_type(self, path):
        p = path.replace("\\", "/")
        if p.endswith(".mp4"):
            return "video/mp4"
        if re.search(r"/image/[^/]+$", p) or re.search(r"/jump-sequence/[^/]+$", p):
            return "image/jpeg"
        return super().guess_type(path)

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def do_GET(self):
        path = self.translate_path(self.path)
        target = Path(path)
        if target.is_file():
            size = target.stat().st_size
            rng = self.headers.get("Range", "")
            match = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
            ctype = self.guess_type(path)
            if match and (match.group(1) or match.group(2)):
                start = int(match.group(1) or 0)
                end = int(match.group(2)) if match.group(2) else size - 1
                end = min(end, size - 1)
                if start <= end < size:
                    self.send_response(206)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                    self.send_header("Content-Length", str(end - start + 1))
                    self.end_headers()
                    with target.open("rb") as fh:
                        fh.seek(start)
                        remaining = end - start + 1
                        while remaining > 0:
                            chunk = fh.read(min(65536, remaining))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                    return
        super().do_GET()

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root", nargs="?", default=str(ROOT))
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    directory = str(Path(args.root).resolve())
    handler = lambda *a, **kw: Handler(*a, directory=directory, **kw)
    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Axel 隔离原型：http://{args.host}:{args.port}/studio-prototype.html", flush=True)
    print(f"参考动作渲染诊断：http://{args.host}:{args.port}/prototype.html", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()
