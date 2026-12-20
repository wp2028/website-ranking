"""本地预览服务：和 python3 -m http.server 一样，但禁止浏览器缓存，改完文件刷新就能看到。

用法：python3 tools/serve.py [端口]，默认 5317，只监听本机。
"""
import functools
import http.server
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent  # 项目根目录（index.html 所在处）


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, fmt, *args):  # 只打印出错的请求
        if len(args) > 1 and str(args[1]).startswith(('4', '5')):
            super().log_message(fmt, *args)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5317
    handler = functools.partial(NoCacheHandler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as httpd:
        print(f'NOX 预览：http://localhost:{port}/', flush=True)
        httpd.serve_forever()
