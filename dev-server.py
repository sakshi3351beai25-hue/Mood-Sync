#!/usr/bin/env python3
"""
Mood Sync — minimal static dev server.

Mood Sync is plain HTML/CSS/JS with no build step, but it does use ES modules
and the Spotify OAuth redirect, so it has to be served over http:// rather than
opened as a file:// path.

    python3 dev-server.py            # serves on http://127.0.0.1:4173
    python3 dev-server.py 8080       # serves on http://127.0.0.1:8080

Use 127.0.0.1 (not "localhost") — Spotify only allowlists explicit loopback
addresses for http redirect URIs. Any other static server works too; this one
just avoids depending on the shell's working directory.
"""

import http.server
import os
import socketserver
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # No caching, so edits show up on reload.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    os.chdir(ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print(f"Mood Sync serving {ROOT} at http://127.0.0.1:{PORT}")
        httpd.serve_forever()
