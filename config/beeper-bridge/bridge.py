#!/usr/bin/env python3
"""Beeper bridge: lets a Claude custom connector reach Beeper Desktop's MCP server.

Claude -> https://<tailscale-funnel>/<secret>/mcp -> this bridge (127.0.0.1:8787)
       -> Beeper Desktop (127.0.0.1:23373/v0/mcp) with a Beeper access token.

Why it exists: Beeper Desktop's OAuth registration rejects Claude.ai's redirect
address, so Claude can't sign in to Beeper directly. The bridge holds a Beeper
access token and only answers requests that carry the secret path.

Files (all in ~/.config/beeper-bridge, readable only by you):
  secret  - random string that forms the private part of the connector address
  token   - Beeper access token (Beeper > Settings > Integrations > Approved connections > +)
Log: ~/Library/Logs/beeper-bridge.log (method and status only, never message content)
"""
import hmac
import http.client
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CONF_DIR = os.path.expanduser("~/.config/beeper-bridge")
LISTEN_ADDR = ("127.0.0.1", 8787)
UPSTREAM = ("127.0.0.1", 23373)
UPSTREAM_PATH = "/v0/mcp"
FORWARD_REQUEST_HEADERS = ("content-type", "accept", "mcp-session-id", "mcp-protocol-version", "last-event-id")
FORWARD_RESPONSE_HEADERS = ("content-type", "mcp-session-id", "cache-control")
MAX_BODY = 16 * 1024 * 1024


def read_conf(name):
    try:
        with open(os.path.join(CONF_DIR, name)) as f:
            return f.read().strip()
    except OSError:
        return ""


def log(line):
    sys.stderr.write("%s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), line))
    sys.stderr.flush()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # default logging would record the secret path
        pass

    def reply(self, status, text):
        body = text.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized_query(self):
        """Return the query string if the path is /<secret>/mcp, else None."""
        secret = read_conf("secret")
        path, _, query = self.path.partition("?")
        parts = path.split("/")
        if len(secret) < 32 or len(parts) != 3 or parts[0] != "" or parts[2] != "mcp":
            return None
        if not hmac.compare_digest(parts[1].encode(), secret.encode()):
            return None
        return query

    def proxy(self):
        query = self.authorized_query()
        if query is None:
            log("%s rejected 404" % self.command)
            self.close_connection = True
            return self.reply(404, "Not found")
        token = read_conf("token")
        if not token:
            log("%s 503 no Beeper token saved" % self.command)
            return self.reply(503, "Bridge is running, but no Beeper access token is saved yet.")
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            return self.reply(413, "Request too large")
        body = self.rfile.read(length) if length else None

        headers = {"Authorization": "Bearer " + token, "Host": "%s:%d" % UPSTREAM}
        for name in FORWARD_REQUEST_HEADERS:
            value = self.headers.get(name)
            if value:
                headers[name] = value
        upstream = http.client.HTTPConnection(*UPSTREAM, timeout=3600)
        try:
            upstream.request(self.command, UPSTREAM_PATH + ("?" + query if query else ""), body=body, headers=headers)
            resp = upstream.getresponse()
        except OSError as exc:
            log("%s 502 Beeper unreachable (%s)" % (self.command, exc.__class__.__name__))
            upstream.close()
            return self.reply(502, "Beeper Desktop isn't reachable. Is it open on the Mac?")

        log("%s %d" % (self.command, resp.status))
        try:
            self.send_response(resp.status)
            for name in FORWARD_RESPONSE_HEADERS:
                value = resp.getheader(name)
                if value:
                    self.send_header(name, value)
            content_type = resp.getheader("content-type") or ""
            if "text/event-stream" in content_type:
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                while True:
                    chunk = resp.read1(65536)
                    if not chunk:
                        break
                    self.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
                    self.wfile.flush()
                self.wfile.write(b"0\r\n\r\n")
            else:
                data = resp.read()
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        finally:
            upstream.close()

    do_GET = do_POST = do_DELETE = proxy


class Server(ThreadingHTTPServer):
    daemon_threads = True


if __name__ == "__main__":
    log("bridge listening on %s:%d" % LISTEN_ADDR)
    Server(LISTEN_ADDR, Handler).serve_forever()
