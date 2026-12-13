"""本地静态服务器：强制不缓存，方便反复刷新看新版本。
用法：python serve.py [port]
"""
import http.server
import socketserver
import sys
import os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8848


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


os.chdir(os.path.dirname(os.path.abspath(__file__)))
with socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Handler) as httpd:
    print('serving %s on http://127.0.0.1:%d/' % (os.getcwd(), PORT))
    httpd.serve_forever()
