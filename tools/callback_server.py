#!/usr/bin/env python3
"""
BlitzOrch Callback Test Server
Listens for POST requests and pretty-prints the incoming callback payload.
Usage: python callback_server.py [--port 8888] [--secret <hmac_secret>]
"""

import argparse
import hashlib
import hmac
import json
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer


RESET  = "\033[0m"
GREEN  = "\033[92m"
YELLOW = "\033[93m"
RED    = "\033[91m"
CYAN   = "\033[96m"
BOLD   = "\033[1m"

SECRET: str = ""


class CallbackHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # silence default access log

    def do_POST(self):
        content_length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(content_length) if content_length else b""

        # --- Verify HMAC signature if a secret is configured ---
        sig_header = self.headers.get("X-BlitzOrch-Signature", "")
        sig_ok: bool | None = None
        if SECRET:
            expected = hmac.new(SECRET.encode(), raw_body, hashlib.sha256).hexdigest()
            sig_ok = hmac.compare_digest(expected, sig_header)

        # --- Send 200 OK immediately ---
        self.send_response(200)
        self.end_headers()

        # --- Parse body ---
        try:
            payload = json.loads(raw_body.decode()) if raw_body else {}
        except json.JSONDecodeError:
            payload = {"raw": raw_body.decode()}

        # --- Print nicely ---
        ts = datetime.now().strftime("%H:%M:%S")
        event = self.headers.get("X-BlitzOrch-Event", "unknown")
        instance_id = self.headers.get("X-BlitzOrch-Instance-ID", "—")

        status = payload.get("status", "?").upper()
        color = GREEN if payload.get("success") else RED

        print(f"\n{BOLD}{CYAN}[{ts}] Callback received{RESET}")
        print(f"  {BOLD}Event      :{RESET} {YELLOW}{event}{RESET}")
        print(f"  {BOLD}Instance   :{RESET} {instance_id}")
        print(f"  {BOLD}Status     :{RESET} {color}{status}{RESET}")

        if sig_ok is True:
            print(f"  {BOLD}Signature  :{RESET} {GREEN}✓ valid{RESET}")
        elif sig_ok is False:
            print(f"  {BOLD}Signature  :{RESET} {RED}✗ INVALID{RESET}")

        if payload.get("error_message"):
            print(f"  {BOLD}Error      :{RESET} {RED}{payload['error_message']}{RESET}")

        if payload.get("node_outputs"):
            print(f"  {BOLD}Node outputs:{RESET}")
            for node, out in payload["node_outputs"].items():
                print(f"    {CYAN}{node}{RESET}: {json.dumps(out, indent=2)}")

        print(f"  {BOLD}Full payload:{RESET}")
        print("  " + json.dumps(payload, indent=2).replace("\n", "\n  "))
        print()


def main():
    parser = argparse.ArgumentParser(description="BlitzOrch callback test server")
    parser.add_argument("--port", type=int, default=8888, help="Port to listen on (default: 8888)")
    parser.add_argument("--secret", default="", help="HMAC secret for signature verification")
    args = parser.parse_args()

    global SECRET
    SECRET = args.secret

    server = HTTPServer(("0.0.0.0", args.port), CallbackHandler)
    print(f"{BOLD}{GREEN}BlitzOrch Callback Server{RESET} listening on {BOLD}http://0.0.0.0:{args.port}{RESET}")
    if SECRET:
        print(f"  Signature verification: {GREEN}enabled{RESET}")
    else:
        print(f"  Signature verification: {YELLOW}disabled{RESET} (pass --secret to enable)")
    print(f"  Use callback_url: {CYAN}http://localhost:{args.port}/callback{RESET}\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print(f"\n{YELLOW}Server stopped.{RESET}")


if __name__ == "__main__":
    main()
