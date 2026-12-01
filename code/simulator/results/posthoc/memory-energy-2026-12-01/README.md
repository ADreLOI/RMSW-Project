# Post-hoc memory and communication-energy projection (1 December 2026)

Requested at the tutor meeting of 27 November 2026: show how much memory the reservation queue uses and how it changes (the tutor noted that a 12-cell queue "is sufficiently small memory"), and show how much energy is spent on communication, assuming a fixed rate and fixed transmit/receive power.

**Status.** Declared post-evaluation analysis. The research plan excludes joule figures from the core analysis; the energy numbers here are an assumption-based projection, not a measurement. The 900 frozen missions were re-executed with unchanged code, and 17 scientific fields per run matched `results/core/runs.json` exactly. Nothing in `results/core/` was written.

Regenerate from `code/simulator` (about 15 s with 4 workers):

```text
python -m usv_sim.resources --output results/posthoc/memory-energy-2026-12-01
```

## Definitions

- **Reserved cells:** length of a boat's queue every second, excluding the task it is executing. Means average both boats over the mission. S1's "queue" is its whole fixed route (up to 119 cells), not a reservation.
- **Peak batch:** largest serialized exchange (state, proposal, ack) transmitted in the run, payload bytes only.
- **Radio:** Digi XBee-PRO 900HP RF modem (XM-M92) datasheet: 200 kbps RF rate, 140 mA transmit and 60 mA receive at 9 V (1.26 W, 0.54 W), up to 24 dBm. Only these figures are borrowed. The synthetic link (−40 dBm at 1 m, −90 dBm cutoff) is not calibrated to this radio.
- **Airtime-only energy (lower bound):** attempted bits / 200 kbps; the sender pays TX power and the other boat RX power while a payload is on the air. Headers, preambles, retries and wake-up excluded.
- **Listening energy:** both receivers on until the mission stops; transmitting replaces receiving while on the air.
- **Guard:** a wake-up window of g ms per boat per exchange opportunity adds 2·0.54 W·g per opportunity. Reported per millisecond (`guard_j_per_ms_*`) rather than fixing g.
- S1 does not communicate and needs no radio: communication energy 0.

## Files

| File | Content |
|---|---|
| `per-run.csv` | One row per frozen run: queue occupancy, peaks, airtime, both energy bounds |
| `policy-summary.csv`, `condition-summary.csv` | Means over all runs, completed runs, stalled runs |
| `paired-vs-s3.csv` | S4 minus S3 over seed/condition pairs in which both completed |
| `report-table.tex`, `fig-memory-energy` | Table and figure used in the report appendix |
| `manifest.json` | Input hashes, radio figures and exclusions |

## What the numbers show

1. **Memory is not a constraint.** S3 holds 10.0 reserved cells per boat on average in completed missions, S4-T 5.5 and S4-P 4.9 (paired: −45 % and −51 %, lower in every pair). All three peak at 12 cells, 12 B with one byte per cell. The largest batch is 711 B (S3) against the 8192 B budget. The memory to provision is the same for S3 and S4.
2. **Bytes favour S4, time favours S3.** Paired over 156 (S4-T) and 158 (S4-P) finishing pairs, S4 sends 9.2 % and 10.3 % fewer bytes: −0.61 J and −0.68 J of airtime energy (about 6.6 J for S3). It also finishes 18 s and 22 s later.
3. **With a listening receiver the ordering flips.** Two receivers cost 1.08 J per second, so the S4 byte saving is cancelled by 0.6 s of extra mission. Listening energy is 1591 J (S3), 1611 J (S4-T) and 1614 J (S4-P) per completed mission; paired +19.6 J (+1.2 %) and +23.6 J (+1.5 %). S3 is lower in all six conditions. A stalled mission listens to the cutoff, about 7.8 kJ.
4. **Guard time.** Over a completed mission each millisecond of wake-up guard adds about 0.16 J, so a guard of about 40 ms per exchange costs as much as all the payload airtime.

## Limits

- Projection from one datasheet; no measured radio, no transmit-power control, no MAC overhead. Airtime scales as 1/rate.
- Completed-mission means compare slightly different seed subsets; use `paired-vs-s3.csv` for contrasts.
- Propulsion, sensing and computation energy are excluded and would dominate a real vessel budget.
- One fixed map and start geometry, 30 seeds per condition.
