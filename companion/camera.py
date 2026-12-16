"""Camera frames -> face blendshapes, with MediaPipe's Face Landmarker.

Frames are processed in memory and dropped straight away: nothing is saved,
and no image ever leaves this program. Only the coarse state from affect.py
is served to the extension.

Needs: pip install mediapipe opencv-python numpy
and the model file (see README.md): face_landmarker.task
"""

from __future__ import annotations

import time
from typing import Callable, Dict, Optional

from affect import cues


class Landmarker:
    def __init__(self, model_path: str) -> None:
        import mediapipe as mp  # type: ignore
        from mediapipe.tasks import python as mp_python  # type: ignore
        from mediapipe.tasks.python import vision  # type: ignore

        self._mp = mp
        options = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=model_path),
            running_mode=vision.RunningMode.VIDEO,
            output_face_blendshapes=True,
            num_faces=1,
        )
        self._landmarker = vision.FaceLandmarker.create_from_options(options)
        self._last_ms = 0

    def blendshapes(self, bgr_frame, t: float) -> Optional[Dict[str, float]]:
        """Scores for the one face in a BGR frame, or None when there's no face."""
        import cv2  # type: ignore

        rgb = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2RGB)
        image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        # VIDEO mode needs strictly increasing timestamps
        ms = max(self._last_ms + 1, int(t * 1000))
        self._last_ms = ms
        result = self._landmarker.detect_for_video(image, ms)
        if not result.face_blendshapes:
            return None
        return {c.category_name: float(c.score) for c in result.face_blendshapes[0]}

    def close(self) -> None:
        self._landmarker.close()


def webcam_frames(index: int = 0) -> Callable[[], object]:
    import cv2  # type: ignore

    cap = cv2.VideoCapture(index)
    if not cap.isOpened():
        raise RuntimeError(f"could not open webcam {index}")

    def read():
        ok, frame = cap.read()
        return frame if ok else None

    return read


def reachy_frames(mini) -> Callable[[], object]:
    """Reachy Mini's own camera: mini.media.get_frame() gives a BGR array, or None."""
    return lambda: mini.media.get_frame()


def run_camera(read_frame: Callable[[], object], landmarker: Landmarker, tracker, lock,
               stop, fps: float = 8.0, debug: bool = False) -> None:
    """Feed the tracker until `stop` is set. A few frames a second is plenty for a state
    that changes over seconds, and keeps the CPU (and the robot's computer) cool."""
    period = 1.0 / fps
    last_print = 0.0
    while not stop.is_set():
        started = time.monotonic()
        frame = read_frame()
        blend = landmarker.blendshapes(frame, started) if frame is not None else None
        with lock:
            tracker.update(started, blend)
            if debug and started - last_print >= 1.0:
                last_print = started
                strongest = sorted(cues(blend).items(), key=lambda kv: -kv[1])[:2] if blend else []
                top = " ".join(f"{part}={value:.2f}" for part, value in strongest)
                print(f"[camera] face={'yes' if blend else 'no '} score={tracker.score:.3f} {top:<22} {tracker.state(started)}", flush=True)
        stop.wait(max(0.0, period - (time.monotonic() - started)))
