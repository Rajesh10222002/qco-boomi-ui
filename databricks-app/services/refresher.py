"""Keeps the process list fresh without anyone asking.

The list is built by a GitHub Actions run (1-3 minutes), so it can't be made
current at the moment someone opens the app. Instead, while the app runs this
thread checks every few minutes, and starts a refresh when the list is stale, so
it's already current when people arrive (and right after the app starts).

Set DISABLE_BACKGROUND_REFRESH=1 to turn it off (tests do).
"""

from __future__ import annotations

import logging
import os
import threading
from typing import Callable

log = logging.getLogger("qco-boomi-ui.refresher")

INTERVAL_SECONDS = 600.0
FIRST_DELAY_SECONDS = 5.0


def start(get_gh: Callable[[], object], keep_fresh: Callable[[object], dict],
          interval: float = INTERVAL_SECONDS, first_delay: float = FIRST_DELAY_SECONDS) -> threading.Event | None:
    """Starts the background loop; returns an Event that stops it (None when disabled)."""
    if os.environ.get("DISABLE_BACKGROUND_REFRESH") == "1":
        return None
    stop = threading.Event()

    def loop() -> None:
        if stop.wait(first_delay):  # let the app finish starting first
            return
        while True:
            try:
                result = keep_fresh(get_gh())
                if result.get("started"):
                    log.info("Process list was stale; started a refresh (run %s)", result.get("run_id"))
            except Exception as exc:  # never let a GitHub hiccup kill the loop
                log.warning("Background refresh check failed: %s", exc)
            if stop.wait(interval):
                return

    threading.Thread(target=loop, name="catalog-refresher", daemon=True).start()
    return stop
