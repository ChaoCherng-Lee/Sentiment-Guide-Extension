"""How tense the writer looks, from face blendshapes (no dependencies).

MediaPipe's Face Landmarker gives about 50 blendshape scores per frame
(0..1: browDownLeft, noseSneerRight, mouthSmileLeft, ...). This module turns
them into one steady state: "calm", "tense" or "unknown".

What it is not: an emotion reader. A frown can mean concentration, a resting
face can look stern, and "disgust" read from a face is especially unreliable.
So the output is deliberately coarse, measured against *your own* resting
face (the first seconds are calibration), smoothed over seconds, and only
changes state when the change lasts. The extension uses it as a hint about
how proactive to be, never to judge a message.
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field
from statistics import median
from typing import Deque, Dict, List, Optional, Tuple

# Cues that tend to come with tension or irritation, and how much each counts
TENSE_CUES: Dict[str, float] = {
    "browDownLeft": 1.0, "browDownRight": 1.0,
    "noseSneerLeft": 1.0, "noseSneerRight": 1.0,
    "mouthPressLeft": 0.7, "mouthPressRight": 0.7,
    "mouthFrownLeft": 0.7, "mouthFrownRight": 0.7,
    "eyeSquintLeft": 0.5, "eyeSquintRight": 0.5,
    "jawForward": 0.5,
}
# Cues that ease it
EASE_CUES: Dict[str, float] = {"mouthSmileLeft": 1.0, "mouthSmileRight": 1.0}


def tension(blend: Dict[str, float]) -> float:
    """One frame: 0 (relaxed) .. 1 (every tense cue at full strength)."""
    def weighted(cues: Dict[str, float]) -> float:
        total = sum(cues.values())
        return sum(w * float(blend.get(name, 0.0)) for name, w in cues.items()) / total

    return min(1.0, max(0.0, weighted(TENSE_CUES) - 0.5 * weighted(EASE_CUES)))


@dataclass
class AffectTracker:
    """Smooths per-frame tension into a state that doesn't flicker.

    calibrate_s: seconds of face seen before anything is reported; their
        median is your resting face, subtracted from every later frame.
    half_life_s: how quickly the smoothed score follows the frames.
    enter / leave: smoothed score to become tense / calm again (hysteresis).
    hold_s: how long the score must stay past `enter` before "tense".
    window_s: frames this recent count towards confidence.
    """

    calibrate_s: float = 10.0
    half_life_s: float = 2.0
    enter: float = 0.18
    leave: float = 0.10
    hold_s: float = 2.0
    window_s: float = 5.0

    _baseline: Optional[float] = None
    _calibration: List[float] = field(default_factory=list)
    _calibration_start: Optional[float] = None
    _smoothed: float = 0.0
    _last_t: Optional[float] = None
    _above_since: Optional[float] = None
    _tense: bool = False
    _changed_at: float = 0.0
    _frames: Deque[Tuple[float, bool]] = field(default_factory=deque)

    @property
    def calibrated(self) -> bool:
        return self._baseline is not None

    @property
    def score(self) -> float:
        """The smoothed score above your resting face (for tuning with --debug)."""
        return self._smoothed

    def update(self, t: float, blend: Optional[Dict[str, float]]) -> None:
        """One camera frame at time `t` (seconds); `blend` is None when no face was found."""
        self._frames.append((t, blend is not None))
        while self._frames and self._frames[0][0] < t - self.window_s:
            self._frames.popleft()
        if blend is None:
            return

        raw = tension(blend)
        if self._baseline is None:
            if self._calibration_start is None:
                self._calibration_start = t
            self._calibration.append(raw)
            if t - self._calibration_start >= self.calibrate_s:
                self._baseline = median(self._calibration)
                self._calibration.clear()
                self._last_t = t
            return

        value = max(0.0, raw - self._baseline)
        dt = 0.0 if self._last_t is None else max(0.0, t - self._last_t)
        self._last_t = t
        alpha = 1.0 - math.pow(0.5, dt / self.half_life_s) if dt else 0.0
        self._smoothed += alpha * (value - self._smoothed)

        if not self._tense:
            if self._smoothed >= self.enter:
                self._above_since = self._above_since if self._above_since is not None else t
                if t - self._above_since >= self.hold_s:
                    self._tense, self._changed_at = True, t
            else:
                self._above_since = None
        elif self._smoothed <= self.leave:
            self._tense, self._changed_at, self._above_since = False, t, None

    def state(self, t: float) -> Dict[str, object]:
        """{"state": "calm" | "tense" | "unknown", "confidence": 0..1, "calibrated": bool}"""
        recent = [seen for (at, seen) in self._frames if at >= t - self.window_s]
        seen = sum(recent) / len(recent) if recent else 0.0
        if not self.calibrated or seen < 0.5:
            return {"state": "unknown", "confidence": 0.0, "calibrated": self.calibrated}
        return {"state": "tense" if self._tense else "calm", "confidence": round(seen, 2), "calibrated": True}
