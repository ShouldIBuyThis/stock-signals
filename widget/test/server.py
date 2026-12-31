#!/usr/bin/env python3
"""시험 서버 — 저장소 파일을 사이트처럼 내보낸다. 실제 사이트에는 접속하지 않는다.
  python3 server.py <저장소> <바꿔 끼울 폴더> <기록 파일>
  바꿔 끼울 폴더에 DOWN 파일이 있으면 모든 요청에 503, 같은 경로의 파일이 있으면 그것을 대신 준다.
  SLOW 파일이 있으면 그 안에 적힌 초만큼 요청마다 늦게 답한다(느린 인터넷)."""
import gzip, hashlib, os, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
ROOT, OVER, LOG = sys.argv[1:4]
T = {'js': 'text/javascript', 'json': 'application/json', 'css': 'text/css', 'html': 'text/html'}


class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def go(self, body):
        p = self.path.split('?')[0].lstrip('/') or 'index.html'
        code, b = 200, b''
        if os.path.exists(os.path.join(OVER, 'SLOW')):
            time.sleep(float(open(os.path.join(OVER, 'SLOW')).read() or 0))
        if os.path.exists(os.path.join(OVER, 'DOWN')):
            code = 503
        else:
            f = next((x for x in (os.path.join(OVER, p), os.path.join(ROOT, p)) if os.path.isfile(x)), None)
            if '..' in p or not f:
                code = 404
            else:
                b = open(f, 'rb').read()
        tag = hashlib.md5(b).hexdigest()
        z = b and 'gzip' in self.headers.get('Accept-Encoding', '')
        if z and body:
            b = gzip.compress(b, 5)
        self.send_response(code)
        self.send_header('Content-Type', T.get(p.rsplit('.', 1)[-1], 'application/octet-stream') + '; charset=utf-8')
        self.send_header('ETag', '"' + tag + '"')
        if z:
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        if body:
            self.wfile.write(b)
        open(LOG, 'a').write(f'{self.command} {code} {len(b) if body else 0} {p}\n')

    def do_GET(self): self.go(True)
    def do_HEAD(self): self.go(False)
    def log_message(self, *a): pass


ThreadingHTTPServer(('0.0.0.0', 8080), H).serve_forever()
