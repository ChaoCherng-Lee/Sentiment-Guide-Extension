"""Sentiment Guide companion: a small server on this computer that lets the
extension move a Reachy Mini and, if you turn it on, read how tense you look.

    python server.py                         # no robot, no camera: prints events
    python server.py --robot reachy-mini     # Reachy reacts to flags
    python server.py --robot reachy-mini --camera reachy --model face_landmarker.task
    python server.py --camera webcam --model face_landmarker.task --debug

Listens on 127.0.0.1 only. Requests must carry the X-Sentiment-Guide header
(which a web page can't send here without a preflight, and preflights are
refused) and, when they say where they're from, come from a Chrome
extension. So a web page you visit can't move the robot or read the state.

    GET  /health  -> {"ok": true, "robot": "...", "camera": true|false}
    GET  /state   -> {"state": "calm"|"tense"|"unknown", "confidence": 0..1, ...}
    POST /event   {"kind": "flag-yellow"|"flag-red"|"accepted"|"fine"|"sent-anyway"}

Never received, stored or sent: message text, images, or anything about
which site you're on.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Optional

from affect import SENSITIVITY, AffectTracker
from robot import EVENTS, GestureRunner, make_robot

DEFAULT_PORT = 8765
HEADER = "X-Sentiment-Guide"


def allowed(origin: Optional[str], marker: Optional[str], extension_id: Optional[str]) -> bool:
    """Only the extension.

    A web page can't send our custom header to another origin without a CORS
    preflight, and every preflight is refused (do_OPTIONS), so the header
    keeps pages out. Origin is checked too when present; it may be missing
    because the extension strips it from its own requests to 127.0.0.1 (the
    rule that lets Ollama accept them).
    """
    if marker != "1":
        return False
    if origin is None:
        return True
    if not origin.startswith("chrome-extension://"):
        return False
    return extension_id is None or origin == f"chrome-extension://{extension_id}"


class Companion:
    def __init__(self, runner: GestureRunner, robot_name: str, tracker: Optional[AffectTracker]) -> None:
        self.runner = runner
        self.robot_name = robot_name
        self.tracker = tracker
        self.lock = threading.Lock()

    def health(self) -> dict:
        return {"ok": True, "robot": self.robot_name, "camera": self.tracker is not None}

    def state(self) -> dict:
        if self.tracker is None:
            return {"state": "unknown", "confidence": 0.0, "calibrated": False, "camera": False}
        with self.lock:
            return {**self.tracker.state(time.monotonic()), "camera": True}

    def event(self, kind: str) -> dict:
        return {"ok": kind in EVENTS, "moved": self.runner.submit(kind)}


def make_handler(companion: Companion, extension_id: Optional[str]):
    class Handler(BaseHTTPRequestHandler):
        def _reply(self, status: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _check(self) -> bool:
            if allowed(self.headers.get("Origin"), self.headers.get(HEADER), extension_id):
                return True
            self._reply(403, {"error": "only the Sentiment Guide extension can use this"})
            return False

        def do_OPTIONS(self) -> None:  # no CORS: pages can't preflight their way in
            self._reply(403, {"error": "not allowed"})

        def do_GET(self) -> None:
            if not self._check():
                return
            if self.path == "/health":
                self._reply(200, companion.health())
            elif self.path == "/state":
                self._reply(200, companion.state())
            else:
                self._reply(404, {"error": "not found"})

        def do_POST(self) -> None:
            if not self._check():
                return
            if self.path != "/event":
                self._reply(404, {"error": "not found"})
                return
            length = min(int(self.headers.get("Content-Length") or 0), 1024)
            try:
                body = json.loads(self.rfile.read(length) or b"{}")
            except ValueError:
                self._reply(400, {"error": "body must be JSON"})
                return
            self._reply(200, companion.event(str(body.get("kind", ""))))

        def log_message(self, fmt: str, *args) -> None:  # quiet: no request lines in the terminal
            pass

    return Handler


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--port", type=int, default=DEFAULT_PORT)
    p.add_argument("--robot", choices=["console", "reachy-mini"], default="console")
    p.add_argument("--camera", choices=["off", "reachy", "webcam"], default="off")
    p.add_argument("--webcam-index", type=int, default=0)
    p.add_argument("--model", default="face_landmarker.task", help="MediaPipe Face Landmarker model file")
    p.add_argument("--extension-id", help="only accept this extension (from chrome://extensions)")
    p.add_argument("--sensitivity", choices=list(SENSITIVITY), default="normal",
                   help="how small a change in your face counts as tense")
    p.add_argument("--debug", action="store_true", help="print the face score once a second, for tuning")
    args = p.parse_args()

    with contextlib.ExitStack() as stack:
        mini = None
        if args.robot == "reachy-mini" or args.camera == "reachy":
            from reachy_mini import ReachyMini  # type: ignore

            kwargs = {"media_backend": "default"} if args.camera == "reachy" else {}
            mini = stack.enter_context(ReachyMini(**kwargs))

        robot = make_robot(args.robot, mini)
        stack.callback(robot.close)
        tracker = None
        stop = threading.Event()
        stack.callback(stop.set)
        companion = Companion(GestureRunner(robot), robot.name, None)

        if args.camera != "off":
            from camera import Landmarker, reachy_frames, run_camera, webcam_frames

            landmarker = Landmarker(args.model)
            stack.callback(landmarker.close)
            read = reachy_frames(mini) if args.camera == "reachy" else webcam_frames(args.webcam_index)
            enter, leave = SENSITIVITY[args.sensitivity]
            tracker = AffectTracker(enter=enter, leave=leave)
            companion.tracker = tracker
            threading.Thread(
                target=run_camera, args=(read, landmarker, tracker, companion.lock, stop),
                kwargs={"debug": args.debug}, daemon=True,
            ).start()
            print("Camera on: keep a relaxed face for the first 10 seconds while it learns your resting face.", flush=True)

        try:
            server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(companion, args.extension_id))
        except OSError as err:
            raise SystemExit(f"Port {args.port} is busy ({err.strerror}). Is the companion already running?")
        print(f"Sentiment Guide companion on http://127.0.0.1:{args.port} · robot: {robot.name} · camera: {args.camera}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()


if __name__ == "__main__":
    main()
