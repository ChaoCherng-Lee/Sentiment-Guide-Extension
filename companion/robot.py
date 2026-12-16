"""What the robot does when the extension tells it something.

Events carry no text, only what happened: "flag-yellow", "flag-red",
"accepted" (a kinder rewrite or edit was used), "fine" ("It's fine"),
"sent-anyway". Each maps to a short gesture, then back to neutral.
"""

from __future__ import annotations

import time
from typing import Callable, Dict, Optional

EVENTS = ("flag-yellow", "flag-red", "accepted", "fine", "sent-anyway")


class ConsoleRobot:
    """No robot: prints what it would do. For trying the extension side."""

    name = "console"

    def gesture(self, event: str) -> None:
        print(f"[robot] {event}", flush=True)

    def close(self) -> None:
        pass


class ReachyMiniRobot:
    """Reachy Mini via its Python SDK (pip install reachy-mini).

    The SDK calls used are goto_target(head=..., antennas=[...], duration=...)
    and reachy_mini.utils.create_head_pose(...). Gestures are kept small and
    slow: the robot should feel like a raised eyebrow, not an alarm.
    """

    name = "reachy-mini"

    def __init__(self, mini) -> None:
        from reachy_mini.utils import create_head_pose  # type: ignore

        self.mini = mini
        self.pose = create_head_pose
        self._moves: Dict[str, Callable[[], None]] = {
            "flag-yellow": self._curious,
            "flag-red": self._concerned,
            "accepted": self._pleased,
            "fine": self._nod,
            "sent-anyway": self._neutral,
        }

    def gesture(self, event: str) -> None:
        move = self._moves.get(event)
        if move:
            move()
            self._neutral()

    def close(self) -> None:
        self._neutral()

    # Antennas are in radians; head pose in mm and degrees
    def _go(self, duration: float, antennas, **pose) -> None:
        self.mini.goto_target(head=self.pose(mm=True, degrees=True, **pose), antennas=antennas, duration=duration)

    def _neutral(self) -> None:
        self._go(0.8, [0.0, 0.0])

    def _curious(self) -> None:
        # A small head tilt: "hmm, are you sure?"
        self._go(0.6, [0.4, -0.2], roll=12)
        time.sleep(0.6)

    def _concerned(self) -> None:
        # Head lowers a little, antennas droop: "that might hurt"
        self._go(0.8, [-0.8, 0.8], z=-8, pitch=10)
        time.sleep(1.2)

    def _pleased(self) -> None:
        # Antennas up and a little wiggle
        for a in (0.6, 0.2, 0.6):
            self._go(0.25, [a, -a])
        time.sleep(0.2)

    def _nod(self) -> None:
        self._go(0.3, [0.0, 0.0], pitch=8)
        self._go(0.3, [0.0, 0.0], pitch=-2)


def make_robot(kind: str, mini=None) -> "ConsoleRobot | ReachyMiniRobot":
    if kind == "reachy-mini":
        if mini is None:
            raise ValueError("reachy-mini needs a connected ReachyMini")
        return ReachyMiniRobot(mini)
    return ConsoleRobot()


class GestureRunner:
    """Runs gestures one at a time on its own thread, dropping ones that arrive
    while the robot is still moving or too soon after the last one, so a burst
    of events never queues up minutes of movement."""

    def __init__(self, robot, min_gap_s: float = 1.5, clock: Callable[[], float] = time.monotonic) -> None:
        import threading

        self.robot = robot
        self.min_gap_s = min_gap_s
        self.clock = clock
        self._lock = threading.Lock()
        self._busy = False
        self._last: Optional[float] = None
        self._threading = threading

    def submit(self, event: str) -> bool:
        """True when the gesture was started; False when dropped."""
        if event not in EVENTS:
            return False
        with self._lock:
            now = self.clock()
            if self._busy or (self._last is not None and now - self._last < self.min_gap_s):
                return False
            self._busy, self._last = True, now
        self._threading.Thread(target=self._run, args=(event,), daemon=True).start()
        return True

    def _run(self, event: str) -> None:
        try:
            self.robot.gesture(event)
        except Exception as err:  # a robot error must never take the server down
            print(f"[robot] {event} failed: {err}", flush=True)
        finally:
            with self._lock:
                self._busy = False
