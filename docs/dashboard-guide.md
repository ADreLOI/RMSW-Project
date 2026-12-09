# USV·PAC research lab: run, inspect, present, reproduce

The dashboard runs the actual Python simulator locally. All computation (simulation, verification, statistics, publication figures) happens in Python on this computer; the browser only draws recorded events. It includes an animated map, policy replay, the radio-link view, the frozen core study, the extension study (E1–E3), a raw-event log, a guided tour, an English/Italian interface, a presentation deck and automated verification workflows. New experiments are saved separately from the original study.

## Views at a glance

Choose the survey area, radio band, one of the 75 evaluation dates and a coordination strategy. The map opens the matching recording from the connected engine automatically. S1 has one radio-independent route per site and date. The first Rainsford S4-T recording is also packaged for offline viewing. Clicking the sonar or radio timeline moves the map, both cursors and the two vessel cards to the same recorded instant. The cards show local east/south coordinates, distance along the sampled track and speed over the latest sample interval.

Each Results page opens on the recorded outcomes for one experiment. The coastal pages show the six strategies for the selected site and radio band. S1 follows one preassigned route per site and date, shared across bands. Choose a scenario to update all four cards together. Expand the details below the cards for supporting figures and tables.

| Navigation | View | What it shows |
|---|---|---|
| Simulation | Survey map | Run the selected scenario or start the full 1,650-mission campaign. Progress shows simulated time against the 450-minute horizon for one mission and verified mission count for a campaign. The engine reads the study inputs and wave fields from `code/simulator/results/lab/coastal-all75/`. Each new job has its own output directory. |
| Survey map | Radio timeline and outage log | Inspect boat separation and link outages below the sonar chart. |
| Survey map | Previously launched simulations | Inspect saved local jobs and open their campaign results. |
| Results | Coastal study · 75 dates | Completion counts, paired time and repeat coverage, radio traffic, estimated energy per hectare and predictor warnings. Details include individual mission times and modeled return costs. |
| Results | Coastal study · 42 dates | The archived coastal campaign with its own completion counts, paired comparisons, radio traffic, warning results and supporting figures. |
| Results | Original grid | Five strategies across six synthetic conditions. Expand the details for condition-specific comparisons, benchmarks and the E1–E3 extension. |
| Original grid | Grid tools | Replay grid missions, inspect their event logs and access the earlier simulation tools. |
| Education | Presentation | Select a dated deck. The December seminar draft uses the 42-date coastal study. |

EN / IT switches language on each view. The two status cards track the browser's relay connection and the Python engine independently. The local Docker web service mounts the dashboard assets read-only from the checkout. After recreating the local web container once, refresh the browser to see subsequent HTML, CSS and JavaScript edits.

## Start on Windows

Open Docker Desktop, then double-click `Manage-Lab.cmd` and choose **3**. The menu opens the lab when the engine connects. Choose **7** to stop it. See [deployment.md](deployment.md) for the native and engine-only options.

For the standalone Python dashboard, open PowerShell in the repository root:

```powershell
.\code/simulator/scripts/Run-Study.ps1 -Setup
```

This first command creates a project-local virtual environment, installs the existing Python dependencies, then opens the dashboard. Later, use:

```powershell
.\code/simulator/scripts/Run-Study.ps1
```

The dashboard is at `http://127.0.0.1:8768`. Keep that terminal running; Ctrl+C stops it after queued work finishes. If the port is occupied, use `-Port 8769`. The launcher finds the project from its own location, so it also works when called by absolute path from another directory.

If the execution policy blocks the script, run the equivalent Python commands in an allowed shell; changing the machine's execution policy is unnecessary:

```powershell
cd code/simulator
python -m venv .venv
.venv/Scripts/python.exe -m pip install -e ..
.venv/Scripts/python.exe -m usv_sim.dashboard
```

On Linux/macOS, replace `.venv/Scripts/python.exe` with `.venv/bin/python`. After editable installation, `usv-dashboard` and `usv-workflow` are also available. Python 3.10+ is required. The recorded environment is in `results/core/environment.json`.

No browser build step, npm packages, CDN, remote fonts or hosted account is needed. Fonts (Poppins, Inter, OFL) are served locally from `web/fonts/`; monospace text uses DM Mono when installed, otherwise Cascadia Mono / Consolas. Initial Python package installation needs network access; subsequent simulation and dashboard use are local.

## Live map

1. Select a random seed, progress condition, fade duration and policy. For frozen evidence, use seeds 1000–1029, exponent 2 and cutoff 7200 s.
2. **Load recorded policies** loads available raw evidence for all five policies on that scenario. A fresh clone includes one representative S4-T trace; the bulk raw logs are intentionally excluded from Git.
3. **Run all five policies** regenerates that paired scenario in a new evidence bundle. **Run selected policy** runs only the selected configuration. Both use the frozen 4 dB warning margins.
4. Scrub the timeline, press Play, or choose 10× / 60× / 240× / 600× playback. The shared clock allows policies that stall to continue while completed policies hold their terminal state.
5. Click a comparison card to inspect that policy. The live metrics refer to the active policy at the displayed time, while each card also labels its final outcome.
6. Switch between global observed coverage and either boat's local knowledge. Trails show recorded movement; numbered task outlines (orange USV 1, teal USV 2) show unstarted claims; a cross marks an executing target; hatched cells were observed more than once (**Repeats**). The link line between the boats has one style per state: solid green connected, grey dashed faded, purple dash-dot budget exhausted, dotted out of range. Positions and task overlays remain observer data in every layer. The radio line anchors to positions at the last measured exchange, with its sample age stated.
7. Click the coverage, signal or budget chart to seek. In **Run log**, filter to warnings, unavailable radio, budget failures or committed allocations, or type a time. Click an exchange row to inspect its exact JSON, including serialized messages, queues, knowledge and counted work.
8. **Save map** exports a white-background PNG with policy, seed, simulation time and raw-log SHA-256. **Raw event log** (Run log) exports the original `.jsonl.gz`, including every observation and 1 s motion tick.

KPIs refer to the active policy at the replay time unless labelled "whole run": coverage (cells / 240), completion time or "Censored" at the timeout, redundant observations, datagrams, payload kB, missing information (worse boat at the last exchange; mission mean), coordination CPU (host-specific) and counted operations. Peak RAM is not measured per run and is shown as "not recorded"; see the host benchmark.

## Radio link

Link states per exchange come only from recorded fields: *budget exhausted* when `budget_failure` is set, *connected* when the radio delivered, *out of range* when `distance_failure` is set (the link fails even without a fade), otherwise *faded*. Grey bands mark contiguous fade episodes of the pre-generated scenario; amber triangles mark committed warnings; open circles are failed exchanges, which the predictor never receives. The budget panel shows offered datagrams (limit 4) and payload bytes (limit 8192) for the exchange at the replay time and for every exchange. Warning quality (precision, recall, F1, mean lead time) is the pooled held-out core result; per-run warning scores are not part of a trace.

Positions and observations come from exact 1 s model events; movement is interpolated between adjacent samples. New schema-2 logs additionally record exact task/motion states every second and at termination, including discrete activity and commanded translation speed. A turning/idle boat does not move at that command. Legacy schema-1 logs retain 10 s sampled tasks and omit terminal queues, so those states are labeled sampled or unavailable. Radio remains a 10 s measurement in both schemas. The map shows model coordinates and cell-center bookkeeping, with no invented bathymetry or sensor footprint.

The causal forecast inspector shows delivered signal history at the selected issuance time and its four stored projections. Subsequent measured signals are excluded from that view. The separate observer signal chart includes failed exchanges, which were not received by the predictor. Use **Slowdown onset** to inspect the scenario's actual onset, and inspect the per-boat panel for exact activity, task state and missing local observations.

**Exploratory settings** allow exponent 1.5–3.0 and a 60–7200 s cutoff. These runs never enter the frozen evaluation. A shortened cutoff can end before the scheduled slowdown, which occurs at 600–900 s. Changing settings does not change an already recorded mission: run the selected settings to create new evidence. The source strip identifies the data actually displayed.

## Core study

The Core study page always uses the retained `results/core/` dataset, independently of the active exploratory run. Progress and fade filters select one of six conditions, containing 30 seeds × five policies = 150 records. The run table additionally filters complete or incomplete missions. Replay opens the corresponding raw trace; if it is absent locally, run that scenario to regenerate a separate reproduction.

| Metric | Meaning and units | Interpretation |
|---|---|---|
| Completion time | Seconds to first full global coverage; null if incomplete | Excludes return and upload |
| Restricted time | Completion time, or 7200 s at administrative cutoff | Keeps incomplete missions in policy comparisons |
| Coverage | Distinct observed cell centers / 240 | Does not establish physical map accuracy |
| Completion count | Completed missions out of 30 per condition | Descriptive count; no interval shown |
| Repeated observations | Total arrivals observed minus distinct observed cells | Includes transit through an already observed center |
| Distance | Sum of both boats' traveled meters | Finite-speed Manhattan paths, not calibrated dynamics |
| Idle time | Boat-seconds without an active motion task | Both boats' times may be summed; this can exceed mission time |
| Attempted / delivered payload | Serialized UTF-8 JSON bytes; kB = 1000 bytes | Failed radio attempts count; network headers excluded |
| Knowledge gap | Observed cells missing from a boat's local map / all cells | Denominator is the full 240-cell grid, not observed cells only |
| Link availability | Available sampled exchanges / sampled exchanges | Physical model availability; S1 still sends no online messages |
| Warning precision | Matched alerts / eligible alerts | Null when undefined, never silently zero |
| Warning recall | Matched outages / eligible outages | Two consecutive failed exchanges define an outage event |
| F1 | Harmonic balance of precision and recall | Uses collapsed alerts, one-to-one matching and boundary exclusions |
| Arithmetic / GOP | Counted binary64 arithmetic; GOP = operations / 10^9 | Logical tests, logarithms and square roots are separate |
| CPU time | Host process CPU nanoseconds; repeated decision benchmark shown in µs | Host-specific, distinct from simulated mission seconds |
| Process peak memory | Isolated Windows process high-water working set, MiB = 2^20 bytes | Includes runtime and geometry cache; not incremental Python allocation |

The time chart and paired contrasts use the already computed 2000-resample bootstrap results. Entire seed pairs are resampled within each condition. Displayed 95% intervals are marginal; the six primary comparisons do not form a simultaneous confidence statement. A negative S4-T-minus-control contrast favors S4-T. Do not infer a forecast benefit from its comparison with the stalled S2 baseline alone.

The warning-quality and arithmetic charts pool all six equally sized conditions and are explicitly descriptive. Warning quality uses held-out fixed-route replay so both predictors see identical routes. The host benchmark links to saved inputs, repetitions, batches, procedure and limitations. None of these resource measurements establishes energy or battery-lifetime savings.

Bars that include runs censored at 7200 s are hatched and labelled with completed / runs. The download icon on the mission-time and contrast cards returns a **publication figure** (`/api/figure`, PNG at 300 dpi) drawn by matplotlib from the retained summaries in the report's style; the other chart buttons export the browser chart as a paper-style PNG (white background, black serif text, 3× resolution).

## Extension

The Extension page reads `results/extension/` through the read-only `/api/extension` endpoint and never mixes it with core numbers: E1 mission time (same 0–8000 s axis as the core chart), recovery trips and idle time; primary/secondary/context paired contrasts; E2 held-out warning F1 against counted operations (log scale) and the full metric table per split; the assumption-based hardware projection per profile; E3 synthetic map RMSE over time with identical y-axes for core and extension logs. S4-O reads true future fades and is labelled as a bound, never as a deployable policy. Extension traces (seeds 2000–2029) can be replayed from its run explorer; new runs from the setup panel always use the core design.

## Runs, tests and automation

The **Runs & jobs** page exposes three actions:

- **Run test suite**: retains full output and exit status.
- **Run smoke workflow**: tests → five paired seed-1000 / slowdown / L=5 missions → independent reconstruction → PNG/PDF/SVG → checksums → ZIP.
- **Run 900-mission workflow**: tests → frozen evaluation with two worker processes → all-log reconstruction → statistical tables and publication figures → checksums → ZIP. This uses the supplied freeze and does not retune on evaluation seeds.

The equivalent commands, from the repository root:

```powershell
.\code/simulator/scripts/Run-Study.ps1 -Action Test
.\code/simulator/scripts/Run-Study.ps1 -Action Smoke
.\code/simulator/scripts/Run-Study.ps1 -Action Full -Workers 4
```

Or from `code/simulator`:

```text
python -m usv_sim.workflow --preset smoke
python -m usv_sim.workflow --preset full --workers 4
python -m usv_sim.verify results/lab/<id> --reference results/core
```

Each invocation creates a unique `results/lab/<UTC-id>/`. CLI runs under that default path also appear in the dashboard's activity list. A user-specified `--output` must name a new directory; a custom output outside `results/lab` remains accessible directly on disk. Inspect a job for provenance, test output and results; download the evidence ZIP or reopen its replay. Failed/interrupted jobs are labeled explicitly and retain partial diagnostics. Jobs are serial in the dashboard; it accepts at most four active/queued jobs. There is no automatic cancellation or resume: closing the browser leaves the engine running, while Ctrl+C waits for queued work.

`--benchmark` adds the optional repeated CPU and isolated RAM procedure to a CLI workflow. The RAM procedure currently requires Windows and fails explicitly elsewhere. Core simulation, tests, dashboard and statistical analysis work on Linux/macOS too.

## Presentation

Open **Presentation** to choose a deck by scheduled event. The picker above the deck lists every event that owns a deck, with its date and state; the next event that is today or still ahead opens by default, and `?deck=checkpoint` or `?deck=final` opens a specific one. Events and milestone states live in `SCHEDULE` and `DECKS` in `web/app.js`: add an event there (with its slide keys and `i18n.js` strings) to give a new meeting its own deck.

- **Tutor checkpoint (12 Nov 2026), eight slides:** recap and research questions; **Policies · live** and **Algorithms · live**, which load the five recorded core missions of seed 1000, slowdown, L=5 (`1000-1-5-<policy>`), replay them on the map, switch policy by clicking a row and show, at the replay time, the last radio exchange, the forecast state and the queue lengths; data and datasets (on hold for Ettore's revision); first results as large numbers; **The warning margin**, with a margin slider over the recorded S1 mission that shows which received samples the persistence rule would flag; why the margin is not lowered and what is done instead; the plan for 12–25 November. Entering a live slide replaces the replay setup with that scenario. If a trace is not stored locally the row says so and the others still work.
- **Final presentation (draft):** the original 27 October deck, unchanged, kept as the starting point for the final presentation.

The final-presentation draft has seven 16:9 slides in the style of the earlier USV·PAC deck (wordmark, section label, mono counter, progress bar, breathing signal field on the title slide): title, question, mechanism, radio link, core outcome, extension, reproducibility. Use Previous / Next, the dots or ← / →. The mechanism slide animates the active mission with its real data; the link, outcome and extension slides reuse the live charts. Choose the scenario and timeline in Mission lab first. Full screen opens a focused layout and also requests native fullscreen where supported. Embedded browsers can use the focused layout without native fullscreen. Exit with the visible button or Escape. Browser Print exports the current scene.

The presentation is interactive HTML within the dashboard. It is not a PowerPoint file or a submitted course presentation. Its content deliberately includes the adverse results and the no-rendezvous limitation. Before a class presentation, select a representative mission, load all policies, and run the smoke workflow.

## Reproduce an exported bundle

Extract `evidence.zip` into a dedicated directory and follow its `REPRODUCE.md`. The archive includes the source and tests used for that run. Typical commands are:

```text
python -m pip install -e source
python -m usv_sim.workflow --preset scenario --design frozen-design.json --request request.json --output ../reproduced-bundle
python -m usv_sim.verify ../reproduced-bundle --reference .
```

Full-study bundles use `--preset full` without `--request`. Hash verification checks byte integrity; reference comparison checks deterministic scientific results and excludes CPU/wall timings. Gzip headers, timings and process memory may change on regeneration. Do not edit a bundle in place; derived checks should be saved outside it.

## Files and troubleshooting

Open **Coastal results** (`#coastal-results`) for the ten slides (including the proposed battery-depletion experiment and two backup explanations) in the 4 December presentation (`?deck=december#presentation`) and the supporting exhibits. Slide 5 compares both sites and radio profiles. Slide 7 groups evidence under the five action items from the meeting minutes. Within resource costs, trip and battery estimates are labelled as additional project analyses. Its CSV export follows the selected question. Each question chart has an SVG export and an expandable data table in Coastal results. The results view also lets you expand the numerical tables behind the comparisons. Download tables as CSV, bar charts as SVG, and the opening figures, survey maps and paired-interval figure as PNG. The language selector applies to the evidence and its exports. The campaign review further down the page includes the six coastal figures used in the report.

Redraw the report figures in the shared style with `python code/simulator/scripts/build_figures.py`; it reads only retained CSV/JSON summaries, so plotted values cannot change. Colours come from `web/tokens.css` through `usv_sim/plotstyle.py`. Regenerate the report's four outcome/contrast tables and appendix resource tables from the retained data with `python code/simulator/scripts/build_report.py` from the repository root. It checks the complete matrix, records input/output hashes, and writes only generated tables. Prose, bibliography and template files remain edited sources. `python code/simulator/scripts/package_report.py --output <new.zip>` creates a paper-only Overleaf package with source hashes. Inspect/back up live Overleaf before synchronizing, then compile and inspect the PDF; ZIP creation alone does not verify the live draft.

- `AGENTS.md`: scientific rules and essential commands for any coding tool.
- `docs/agent-handoff.md`: architecture, findings, known limits and a ready-to-copy handoff prompt.
- `docs/work-log.md`: what was done and verified, including the earlier report/repository work.
- `docs/architecture.md`: module responsibilities, event/replay boundary and API.
- `docs/operation-counts.md`: precise accounting conventions.

If the engine disconnects, inspect the terminal and restart the launcher. If a raw trace is unavailable, run the paired scenario; the browser never fabricates a missing trace. If tests cannot open a socket in a restricted execution environment, grant the runner its normal localhost permission and rerun; do not treat a permission failure as a scientific result. If a job fails, inspect `tests.log`, `error.log` or the named workflow log before rerunning in a fresh directory.
