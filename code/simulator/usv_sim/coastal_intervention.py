"""Inputs and state for the optional, separately reported coastal experiments."""

from dataclasses import dataclass
from statistics import median


@dataclass(frozen=True)
class Intervention:
    name: str
    tx_dbm: int = 18
    prelude: tuple = ()
    blackout_s: int = 0
    revision_s: int | None = None
    immediate: bool = False

    def received_signal(self, t, natural):
        if not self.blackout_s:
            return natural
        if t < len(self.prelude):
            return self.prelude[t]
        return -150.0 if t < len(self.prelude) + self.blackout_s else -40.0


class Revision:
    def __init__(self, survey):
        east = {task: (a[1] + b[1]) / 2 for task, (a, b) in survey.lines.items()}
        middle = median(east.values())
        self.sector = {task for task, x in east.items() if x > middle}
        self.seen = [False, False]

    def notify(self, boat, t, log):
        if self.seen[boat.id]:
            return
        self.seen[boat.id] = True
        removed = [task for task in boat.queue if abs(task) in self.sector]
        boat.queue[:] = [task for task in boat.queue if abs(task) not in self.sector]
        log("revision_received", t, boat=boat.id, removed=removed)
