# Project work log

Record completed work, actual checks, evidence locations and remaining limits here. Entries describe work done; proposed research changes belong in a separate decision record until implemented and evaluated.

## 10 December 2026 - Final deck: site map crop and chart labels

Slide 4 crops the Rainsford survey image so the survey water, not the island, sits in the centre of the square frame. Slide 6 chart labels no longer inherit the 1.8 px line stroke that made them look bold. Checked both slides in the local dashboard: the labels now have no stroke and the Rainsford frame is centred on the water. The presentation picker now lists only the final presentation. Older decks are hidden, not deleted, and still open through `?deck=<id>`. Checked in the local dashboard: one entry, no console errors.

## 9 December 2026 - Full coastal evaluation calendar

Selected the first complete window under the existing rotating start-time rule on each eligible July–September date. The verified source files give 75 dates out of 92, with 25 in each wave-height tercile. The design tide is −1.985 m NAVD88. Both grids must be rebuilt at that tide and all 1,650 matched missions must be simulated on the new geometry. The separate June pilot is excluded. Checked 42 retained SWAN files against the campaign manifest, solver, terrain, script and daily forcing. Started calculation of the additional 33 fields. The 14 existing coastal regression tests passed. The Windows launcher prepares the grids, verifies spatial wave coverage, resumes verified missions and rebuilds paired contrasts and 300 fixed-route radio evaluations. [Running the extension](esperimento-costiero.md#campagna-su-tutte-le-giornate-idonee)

## 3 December 2026 - Tutor questions on the coastal experiment

Reconstructed per-boat mean and peak queue occupancy for the 420 primary coastal recordings at 2.4 GHz. Checked compressed event hashes, sampled duration, completed passes and terminal queue accounting. The December deck now traces policy origins and pairs the two 27 November questions with coastal queue and radio tables. Duration and revision slides use the 42-date archive. Verified the 16 slide renderers in English and Italian, including their labels and image paths, without an engine. See [methods and reproduction](estensioni-costiere.md).

## 3 December 2026 — Coastal energy and harbour return

Reconstructed both terminal positions and task intervals from all 924 primary event archives after checking their compressed SHA-256. Cross-checked elapsed time, fleet waiting, sonar success and MAC bytes against the primary table. Verified the retained NOAA raster digest before reporting water-grid approach distances. Evaluated three offline electrical scenarios, checking boat bounds and reserve classifications, and used the completed 2,352-case archive for the radio comparisons. The [methods and results](consumi-missioni-costiere.md) link the mission and paired tables under `code/simulator/results/coastal/20261203-energy/`. Reopened the workbook and verified its sheet dimensions. The totals cover motors, radio and one board per boat. The final unmodelled approach to the physical dock is 25 or 46 metres, depending on site.

## 2 December 2026 - Coastal results and seminar review

The results page separates survey outcomes, coordination costs and blackout prediction. The June pilot provides 22 matched survey cases and four independently verified fixed-route radio probes. Completed evaluation jobs export case-level report data and mean paired differences alongside the existing median contrasts. Local job history and replay controls reuse the archived dashboard components. The meeting follow-up and limits of the pilot are recorded in `misure-esperimento-costiero.md`. The 20 dashboard and 14 coastal tests passed. The chart data and three section controls were exercised on both sites, radios and languages. The bootstrap strata matched the frozen wave calendar. The local dashboard serves the updated files. Interactive browser layout and a complete evaluation campaign were not verified.

## 2 December 2026 - Replay and results interface

The archive disclosure now handles its native toggle without the body triggering navigation. The coastal replay adds an elapsed/end clock, selectable simulation speed, restart, per-vessel sampled distance and speed, and PNG export. Survey and radio result views provide interactive charts and PNG downloads. The outage log opens the map at the recorded onset or the preceding position sample. Completed campaigns can serve one verified replay selected from their manifest by site, date, strategy and radio. The dashboard integration suite passed 20 tests, including a campaign replay request and invalid case indices. JavaScript controls were exercised on both sites in Italian and English against the June replay data. Browser layout and the actual PNG download were not verified in this session.

## 2 December 2026 - Full coastal campaign from the map

The map can submit the full coastal evaluation as one engine job. The engine counts available evaluation wave fields, rejects missing inputs and duplicate active campaigns, and reports the number of verified missions. Its shared CLI runner writes individual evidence bundles under `results/lab/<job-id>/campaign/` and the dashboard exposes the campaign manifest and paired analysis CSV. The dashboard integration suite passed 20 tests, including 11 real short missions on the June field with the campaign runner and analysis. Both languages passed a JavaScript control-state check. Edge could not launch in this session. The evaluation directory had zero of the 42 required SWAN fields and the 924-mission evaluation was not started.

## 1 December 2026 - Dashboard feedback and deck dates

The presentation picker identifies the October draft by its version date and the November seminar by its event date. The Italian and English map views explain cumulative sonar coverage and how to update a connected local engine that lacks coastal mission support. The local service reported a connected engine without the coastal job capability. The edited JavaScript passed syntax checks and the web service served the revised deck dates.

## 1 December 2026 - Coastal map navigation and coverage chart

The coastal replay supports anchored wheel and pinch zoom, drag and keyboard panning, and reset to the full survey extent. The centre of the Rainsford raster lies on emerged land and is labelled on the map. The target mask retains the connected water sufficiently deep for the survey. KPI spacing uses existing spacing tokens. The coverage SVG has its own responsive height, legible text, mission-duration time scale and synchronized replay cursor. Canvas interaction checks exercised both sites, zoom limits, reset and resize at desktop and mobile chart widths in both languages.

## 1 December 2026 - Restore the map and scenario controls layout

The coastal view uses the original map card, right scenario panel and KPI grid. The boat icons follow the recorded course over ground. The scanned layer draws the first observations reconstructed from sonar events. The three indicators show coverage and separation at the selected time, and time to full coverage for the entire recorded mission. The status cards use plain labels.

The job queue accepts a validated single June scenario and produces a verified replay and evidence ZIP. A full HTTP scenario on Rainsford matched the archived track, blackouts, coverage and first full coverage. Bilingual canvas checks exercised all 22 replays, including backward seeking and verifying that every scanned pixel belongs to the survey area. Edge-based visual layout verification was unavailable in this session. The running Docker web service served the edited assets; its engine still needs rebuilding to accept coastal jobs.

## 1 December 2026 - Make the coastal pilot the dashboard entry point

The entry map, results and guide now describe the coastal pilot in Italian and English. The historical grid controls remain in the previous-study archive. The sidebar reports relay and engine connectivity separately. Three existing slide decks have distinct titles, and the 4 December event has zero slides. Docker Compose mounts the web assets read-only for local frontend editing.

Verified dashboard and relay test suites, Node transport tests, six legacy traces, bilingual route/deck/status rendering, and Compose configuration. The existing local relay health endpoint reported an attached engine. The revised layout could not be visually verified in this session because the browser test process exited at startup. The running Docker service needs recreation to pick up the mount.

## 1 December 2026 - Add the coastal dashboard and review report outcomes

Subsequent dashboard work added a replay exporter and the standalone coastal view inside the existing navigation. Geometry and 15-second snapshots come from the full verified June campaign. The final coverage and first time of full coverage were reconstructed for all 22 cases. The view separates the 42-day evaluation from the calibration data. The proposal in `misure-esperimento-costiero.md` compares the original project proposal, research plan, and current report in the separate repository. Dashboard changes were exercised in Chromium at a project subpath with no connected relay, including map, radio, policy, playback, timeline, language, mobile layout, and legacy views. No evaluation missions were launched.

Built the Pages site locally (120 exported API endpoints) and verified the packaged pilot in a headless Chromium browser. The 79 simulator, 12 relay and 7 transport tests passed. The Python interpreter belonged to the Codex Windows runtime. Docker Desktop's Linux API denied this session access.

## 1 December 2026 - Implement and exercise the coastal pilot

Implemented the matched campaign, coastal sonar and water-only transfers, six policies, radio transactions, wave propagation, reference predictors, paired analysis and raw-log verification. The offline pilot includes 24 SWAN 41.51 fields. Each computed depth was checked against georeferenced NOAA terrain at wet nodes deeper than 1 m. Reproduced the two survey grids and date-specific forcing arrays from the pinned source downloads. The independent Rainsford buoy supplied five valid hourly pairs. Mean absolute errors were 0.040 m in significant height and 3.91 s in peak period. Yamamoto seawater traversal 1 estimated the two radio profiles. Traversal 2 gave mean absolute RSSI errors of 1.62 and 1.55 dB.

Ran 79 simulator tests and 7 browser-transport tests. Exercised all 22 configurations on the June 2 calibration window, first for 900 s, then for the full horizon. All 22 full-horizon logs were reconstructed, 19 reached the mission objective and three hit the simulated deadline. Verified campaign resume and produced 120 paired pilot contrasts. Single-date comparisons have no interval estimate. Evidence is under `code/simulator/results/lab/coastal-june-final/` in `full/`, `matrix/`, `ideal-*/`, `probe-*/` and `sensitivity/`. Source data and solver checks are in `code/simulator/results/lab/coastal-inputs-20261201/`.

The June fixed-route outage counts for receiver offsets of −2, 0 and +2 dB were 35/28/7 and 10/11/6 at Rainsford (2.4 and 5 GHz), and 21/14/14 and 11/9/0 at The Narrows. The baseline extrapolates beyond the 500 m RF measurement range for 9.2% and 28.6% of the respective routes. The horizon, simplified hull dynamics, short buoy comparison, MAC timing approximation and sensitivity to receiver margin limit interpretation. The 42 evaluation windows have not been run. See the [operating guide](esperimento-costiero.md).

The 12 Python relay and web application tests also passed. All test suites were run locally on Windows. The container build was not exercised in this session.

## 1 December 2026 - Extend the coastal campaign to 42 dates

Checked the original wave and tide input hashes. Of 75 eligible summer dates, selected two additional dates per wave-height tercile without using mission outcomes. Verified 42 distinct dates (14 per tercile), retained all 36 original records, and found the same minimum tide and range of mean wave heights. The survey plans therefore retain their original design water level. The campaign now has 1,008 combinations or 924 executions with S1 reused across radios. No missions were run.

## 1 December 2026 - Coastal input preparation and design decisions

Computed both survey plans and 36 matched UTC windows from NOAA CUDEM, Boston tide predictions and entrance-buoy observations. Added reproducible input references, radio protocol settings, platform model and calibration criteria to the coastal proposal. Historical 2 m multibeam covers only part of each polygon. The Narrows geometric reference leaves about 14 minutes before the simulated deadline. Hull, wave and radio behaviour still need integrated validation. No coastal evaluation runs were launched.

## 1 December 2026 - Coastal survey and order specification

Added proposed survey units, platform and motion references, starting areas, observation limit, and a compact confirmable order to the coastal design. Checked the platform specification, Boston bathymetry catalogue, landing descriptions, hydrographic literature and CoAP framing. The example byte count is a field-by-field calculation. Harbour entry coordinates, sonar settings, packet success curves and timing still need verification on input data and in the simulator.

## 1 December 2026 - Coastal maps and communication design

Prepared two WGS84 survey polygons from the MassGIS 1:25,000 coastline and revised the coastal proposal with local tide and wave sources, dual-band hardware profiles, event-triggered exchanges and six candidate policies. The design drops the manually selected mean fade duration. Both polygons passed geometry validity and island-centroid exclusion checks. Report bibliography retained. Radio delivery, hull response and adaptations of published algorithms still require implementation and calibration. No coastal missions were run.

## 30 November 2026 - Coastal evaluation proposal

Reviewed citations in the compiled sections of the sibling final-report checkout and documented their roles alongside a proposed 864-mission paired design with six policies, including a rendezvous control and an individual audit of all 30 bibliography entries in `proposta-esperimento-costiero.md`. Map extracts, sea model and equipment configurations still require specification before implementation.

## 30 November 2026 - Identify the active final report

Marked the earlier draft in `paper/Final_Report/README.md` as archived and linked
the active report repository after checking the sibling checkout's Git remote.

## 30 November 2026 - Organize project documentation

The root README now provides the public dashboard, quick start and repository map.
The docs index points to operating guides and scientific references. Dated updates,
report notes and past check outputs have moved to docs/archive. Paths in earlier
log entries refer to their locations at the time. The README illustration is in
docs/images and the runnable replay check is in code/webapp/tests.

Checked relative Markdown links from the project README, docs, simulator README
and agent instructions. Accounted for every previously tracked documentation
file and compared the moved data and images with the Git originals. The relocated
headless replay check passed for six traces, three knowledge layers and four times.

## 2026-11-30 — Separate CI responsibilities and include all dev branches

On `dev-ettore`, separated the workflow into automated tests, five reference
missions with scientific verification, static-site preparation, Pages publication
and Render deployment request. The latter two still require a successful site
build and a push to main. Push and PR target filters now include main, dev and
dev-**; removed the dev-paper source exclusion. Updated branch and deployment
documentation to match the operator's code-only development workflow.

Added an explicit --skip-tests option for CI to avoid repeating the preceding
job's suite. Bundles honestly record tests as skipped; ordinary local workflows
retain their default test gate. The site job downloads this run's evidence ZIP
and extracts it before building. Failed runs still attempt diagnostic upload,
with a missing archive treated as an error rather than silently passed.

Validation: two new failure-gate tests passed (default test failure prevents
simulation; delegated tests do not hide simulation failure; both preserve a
diagnostic archive). Executed all five smoke missions locally, reconstructed
their raw logs and verified 76 file hashes plus exact scientific agreement with
the retained core, excluding host timing. Extracted the ZIP into a fresh ignored
directory and successfully built 120 public endpoints from that extracted bundle.
Outputs are under results/lab/ci-split-20261130, results/lab/ci-split-extracted-20261130
and .pages-artifact/ci-split-20261130. No frozen results were changed.
The complete hosted Actions run and deployment require a future push; no commit,
push or live deployment was performed for this change.

## 26 November 2026 - integrate final report into main

- Merged `dev-paper` (`ad681a4`) into main after the seminar merge (`040f92a`), as requested. Resolved the work-log rename/content conflict by retaining both the seminar and final-report revision entries. Preserved main's corrected simulator paths and launcher commands in the appendices. No simulator, dashboard or deployment code changed in this merge; no push was performed.
- Checked all 25 TeX files reachable from `main.tex`: included sources, figures, citation keys and cross-reference labels are present, with no duplicate labels. Docker access was denied in this session, so the merged PDF has not been recompiled or checked for layout/page count. The prior Overleaf compilation record below applies to the paper branch, not a fresh merged build.
- Investigated the missing seminar tab: main retains all three decks plus automatic relay connection. GitHub Actions run `45864908539` succeeded for `040f92a`. The published `app.js` matches the local merged script; all five seminar chart downloads and the seminar PDF returned HTTP 200 with the expected media types. This confirms publication, not the user's browser state; that remains under investigation.
- Rebuilt Pages locally with 120 endpoints from verified five-policy evidence, and the six-trace headless replay check passed. No actual browser layout review was possible here.

## 26 November 2026 — report-based seminar deck

- Added a nine-slide, bilingual II2202 seminar deck alongside the existing decks. The shareable presentation route is `?deck=seminar#presentation`.
- The results slides show the four retained November diagnostic figures and the extension's mission-time plot. Completion and paired time ranges read the archived result data. The complete extension contrasts are available as a CSV.
- Checked the three selectors, the four diagnostic figure buttons, and the extension plot in Chrome on the loopback dashboard. This is a local review before publication.
- Added an English PDF download to the seminar deck. Its first nine pages follow the deck, and three appendix pages preserve the additional graphs available through the results slide's figure tabs. The PDF is rendered from the dashboard and packaged with its static assets. After editing the seminar deck, run `node code/webapp/scripts/export_seminar_pdf.cjs <dashboard-url>` from the repository root with Playwright and Chromium available, then verify the resulting pages before publication.
- The cover keeps the dashboard's animated boat. The PDF uses a frame rendered by the same component. The problem slide shows the verified S4-T replay at 600 seconds, with the recorded boat positions, paths and assignments.

## 25 November 2026 — final report revision

- Synced the compiled Overleaf draft to the report sources. The revision clarifies the two-exchange intervention and its exceptions, adds related-work comparisons, and distinguishes the original evaluation from the recovery extension.
- Verified the draft in Overleaf with LuaLaTeX. The body occupies pages 2–11, before references and appendices. Checked the Git copy against the corresponding source archive. This revision uses the archived simulation results.

## 23 October 2026 — revised-plan implementation and paper setup

Relevant commits: `472e8bb` (implementation and separation), `8ee8b64` (source/evidence review notes), `dff1764` (stronger reconstruction and print polish). See Git history for exact changes.

- Inspected the active revised research plan and assigned report requirements. Downloaded the live plan into `paper/research-plan/` and preserved the assigned source under `paper/professor-template-2026/`.
- Separated the repository into `paper/` and `code/`. Moved the earlier proposal without changing its file contents. Left the older dirty local checkout untouched.
- Created the modular final-report working draft using the professor's template, with plan-derived organization, generated evidence tables/figures, GitHub icon and link box styling. Preserved the assigned typography/margins. The KTH logo is excluded under the report-formatting requirement.
- Created and populated the final-report Overleaf project linked in the repository README. Verified an Overleaf compile and inspected its PDF. No course submission was made. Later paper edits require live-state inspection and coordinated synchronization.
- Implemented finite-speed two-boat motion, turns, center observations, seed-independent scenario generation, radio fading, slowdown, atomic bounded serialization, common greedy allocation, five policies, OLS/persistence prediction, and event-based warning scoring.
- Ran the 300-mission pilot: 60 fixed-route references plus 240 online runs. Selected 4 dB margins for both methods using pilot event F1 and the specified tie rule; froze the design before evaluation.
- Ran the full 900-mission evaluation. Rebuilt coverage, distance, local knowledge, idle time, communication totals, termination and related metrics from all 900 raw logs. Checked the paired matrix and retained SHA-256 hashes.
- Generated condition summaries, paired bootstrap contrasts, warning replay/quality, component operations, outage/mechanism diagnostics, publication figures and LaTeX tables. Profiled saved decision inputs separately for host CPU and isolated Windows process memory.
- Added the initial self-contained replay and 15 meaningful simulator tests, with Linux GitHub Actions passing on the implementation branch.

Evidence: `code/simulation/results/core/`, the representative compressed example in `examples/`, and `paper/Final_Report/generated/`. Bulk raw logs remain local/ignored and reproducible. Initial replay screenshot and Overleaf PDF QA were saved in the surrounding workspace's `tmp/project-qa/`.

Observed completion counts: S1 180/180; S2 0/180; S3 158/180; S4-T 156/180; S4-P 162/180. The reactive baseline stalls without reconnection behavior. Trend prediction shows no consistent benefit over long queues or persistence. No measured energy, device-lifetime or physical map-accuracy claim follows from this experiment.

## 23 October 2026 — visual research dashboard and automation

Requested scope: make the simulation visual and presentable; automate experiments, data inspection and testing; retain a traceable record; provide context for other agents/tools.

### Implemented

- Added the local **USV Research Lab** browser interface: animated survey map, 1 s recorded tracks, exact coverage times, local/global knowledge layers, trails, queue/target overlays, radio state, time scrubber, playback speeds and synchronized policy cards.
- Added recorded coverage/signal charts, seek-on-chart interaction, decision filters and exact raw session inspection. Added PNG map exports with raw hash, SVG chart downloads, compressed raw-log downloads and evidence ZIP exports.
- Added the frozen evidence page: condition filters, mission-time bootstrap intervals, completion counts, paired contrasts, attempted/delivered bytes, fixed-route warning quality, component operation counts, host CPU/memory procedure and individual-run explorer.
- Added a five-scene interactive presentation grounded in the actual study, including the stalled baseline and absence of a consistent trend advantage. Added keyboard navigation, full-screen support and print styling.
- Added a loopback-only Python server with fixed allowed actions, validated requests, origin/token checks, bounded serial job queue, persistent activity and explicit failures/interruption state.
- Added single/all-policy experiment actions. Each saves its own settings, effective configuration, captured source/tests, environment, Git revision/dirty paths, frozen reference, raw logs, independent checks, figures, checksum inventory and archive.
- Added the PowerShell launcher and portable CLI workflow: tests → simulate → reconstruct → analyze/plot → hash → package. Full evaluation outputs stay in their new bundle, including publication figures; the workflow does not overwrite the paper or frozen core.
- Added portable bundle reproduction instructions, a captured-request scenario preset, and artifact/scientific comparison tooling. Deterministic comparisons exclude only host CPU/wall timing fields.
- Fixed the older single-run CLI to use the frozen selected margins rather than hardcoded zero margins. Prevented evaluation's optional exponent flag from silently overriding a frozen design. Existing CLI output replacement now requires an explicit overwrite flag; the new workflow always creates a fresh directory.
- Corrected terminal replay handling: legacy logs do not record final queues/targets or a final radio measurement, so the new view reports missing state instead of cloning stale state.
- Added root agent instructions, a cross-tool handoff, this work log, an architecture/API description and a detailed dashboard/metric/reproduction guide.

### Validation recorded during development

- JavaScript syntax and Python compilation checked.
- Initial expanded suite: 21 tests passed, including a real HTTP-submitted five-policy job, verified replay, evidence download, token/origin/Host checks, path validation, input validation, frozen-design tampering and archive checksums.
- The first sandboxed run exposed the runner's temporary-directory and localhost socket restrictions. Tests were moved to workspace-scoped temporary directories and rerun with authorized localhost access; all 21 passed. This was an execution-environment issue, not a scientific timeout.
- First complete new full workflow: `results/lab/20261023T121244-747f2df2/`. Tests, 900 evaluations, independent reconstruction, statistical analysis, figures and packaging passed. Evaluation itself took about 29 host wall-clock seconds with four workers; this is not a portable performance guarantee.
- Browser-submitted five-policy scenario: `results/lab/20261023T121310-39c22425/`, seed 1000 / slowdown / L=5 / exponent 2 / 7200 s. All five raw logs verified; PNG/PDF/SVG and evidence ZIP generated.
- Actual browser inspection confirmed recorded policy loading, a synchronized time of 700 s, correct grid/trails/queues/coverage/radio display, run submission and rendered statistical charts. Further final checks and evidence are listed in `code/docs/validation/` when completed.

### Interpretation and remaining boundaries

The dashboard phase improves execution, inspection and reproducibility; it does not introduce a new controller or alter the frozen model. New exploratory results remain separate from the 900 frozen runs. The presentation is a local interactive browser artifact; it is not a PowerPoint file or a course submission. Optional RAM benchmarking remains Windows-specific. Playback becomes available after computation/verification; it is not a live hardware simulator. There is no cancel/resume behavior.

Independent author/mentor review, any decision to change the baseline or add recovery behavior, final paper reconciliation and course submission remain outstanding. No GitHub merge or new Overleaf synchronization is implied by dashboard completion.

### Final acceptance checks

- Expanded the suite to 25 tests, adding exact scientific comparison, artifact tampering, the selected-margin CLI behavior, overwrite protection and frozen-evaluation override rejection. The root PowerShell test launcher passed.
- Completed the full workflow again in `results/lab/20261023T122848-7b3ea8fa/`: 25 tests, 900 evaluations, 900 independent reconstructions, statistics, figures and archive. All 949 inventoried files matched their hashes; all 900 scientific run records matched the original core exactly, excluding host CPU/wall timing. Recorded in `validation/full-reproduction.json`.
- Submitted and completed the automated smoke workflow through the browser in `results/lab/20261023T123214-38fbb5e5/`. Extracted its archive, ran its captured source/tests from `qa-portable-source/`, and reproduced all five records in `qa-portable-reproduction/`. The portable output passed all 40 artifact hashes and exact science comparison.
- Submitted a separate exploratory S4-T mission, seed 2026 / balanced / L=10 / exponent 1.8 / cutoff 180 s, in `results/lab/20261023T124241-341ebfd3/`. Confirmed the actual configuration, 15% final coverage, correct 180 s endpoint, no invented terminal queues/radio sample and 34 valid artifact hashes.
- Compared actual browser-rendered completion counts and mean times with source data for all six conditions; every view matched. Checked all five presentation scenes, animation, focused presentation/exit, the local knowledge selector, decision selection and time seeking. The final browser log had zero unexpected console errors and no horizontal page overflow.
- Downloaded an actual SVG chart and inspected its embedded design/scenario metadata. Corrected its mission-specific filename. Saved and inspected map/presentation screenshots, and fixed a large-viewport chart/caption overlap.
- Added the smoke workflow and deterministic comparison to GitHub Actions, with downloadable evidence archives retained for 14 days. See `validation/README.md` for evidence paths and the later CI result.

No physical vessel test, mobile-device test, new Overleaf upload, course submission or GitHub merge was performed in this phase.

### GitHub verification and final export repair

Commit `b798db954613eac8a23cc119877c497d2469a610` passed the Linux [Simulator checks run](https://github.com/ADreLOI/RMSW-Project/actions/runs/39956781791): package installation, the 25-test/smoke workflow, exact scientific comparison, representative trace reconstruction and artifact upload all succeeded. The `paired-smoke-evidence` archive is retained for 14 days; metadata is in `validation/github-ci.json`.

The final browser export check exposed an in-app-browser limitation with the map's data-URL download. Replaced it with a PNG Blob download, matching the verified SVG mechanism. Actual PNG and SVG downloads then succeeded; the SVG filename and embedded metadata identify seed 1000 / slowdown / L=5. The PNG includes grid dimensions/units, condition, legend and raw-log hash, and clamps its filename/time to the active policy's actual endpoint. The updated browser record and `validation/map-export.png` retain the result. This repair changes export transport/context only, not simulation or statistics.

## 23–24 October 2026 — reviewed-plan fidelity, layout and live report draft

The user authorized parallel agents to improve the layout and simulation's fidelity to the whole reviewed plan, and to develop the live Overleaf draft. Three agents handled scientific audit, web layout and report coverage; the coordinator owned source backups, integration, browser/PDF verification, documentation and GitHub synchronization.

### Scope and source preservation

- Read all reviewed-plan sections, including related work, precise research questions, procedure, analysis, assistance disclosure and project risks. The live plan was downloaded again on 23 October and matched the preserved snapshot after newline normalization.
- Downloaded the live final-report project before editing, again on resuming 24 October, and after final synchronization. Backups are in the parent workspace's `Project-source-snapshots/2026-10-23-evening/` and `Project-source-snapshots/2026-10-24/`. Active sources were compared before replacement. Existing template, plan, proposal, shared files and the older dirty checkout were preserved.
- The existing Overleaf project treats a ZIP upload as a file attachment. The active modular sources, bibliography and generated tables were therefore synchronized into their existing folders through the UI. Unused reference/transfer files were retained; the checked source package identifies the 25 active sources/figures/notes.

### Simulation and interface changes

- Added raw schema 2 with exact task/motion snapshots at initialization, each one-second tick, each exchange and stopping. Snapshots include unstarted queues, executing tasks, discrete activity, grid direction, commanded speed and edge/turn remainder. Post-exchange state replaces the tick snapshot at the same timestamp. Radio and issued forecasts remain scheduled ten-second samples.
- Preserved original schema-1 logs. Legacy task state remains explicitly sampled and terminal task state unavailable, rather than inferred. Locally known coverage is reconstructed causally from observations and delivered state.
- Replaced reconstruction assertions with explicit validation that also runs under optimized Python. Added geometry, timestamp, task ownership/bounds, commanded-speed, event-order, terminal and censoring checks. Analysis now requires the freeze hash and exact seed/condition/policy matrix.
- Enlarged the map and text, improved responsive navigation and setup layout, and removed decorative seabed contours, geographic north and inferred vessel bow orientation. Numbered observer markers use model coordinates. Trails preserve all recorded corners. Radio links anchor to sampled positions with sample age shown.
- Added per-boat knowledge/task/activity panels and actual slowdown-window navigation. Local layers explicitly change coverage knowledge while position/task overlays remain observer records. The causal forecast inspector shows delivered history available at issuance and stored projections, without later observed signals.
- Preserved experiment actions, raw-event inspection, condition filters, plots, downloads and presentation controls. A disconnected-browser response is handled without presenting a failed evidence verification.

These changes improve observation and verification of the specified synthetic model. They do not add hydrodynamics, currents, sonar error, collision avoidance, calibrated marine radio, a recovery controller or a new scientific baseline.

### Report and reproducible tables

- Expanded the draft around the exact research questions and the full plan: protocol/forecast equations and causality; pilot/freeze; paired effects and uncertainty; all 18 contrasts and 30 condition diagnostics; redundant observations, coverage, travel and summed boat idle; attempted/delivered communication; separate component workload/CPU accounting; outage durations, warning leads, committed extensions and local information gaps; validity, ethics, sustainability and reproduction.
- Retained the adverse result. All 180 reactive short-queue runs stopped moving between 265 and 520 s, before the earliest slowdown at 600 s. This post-evaluation explanatory finding limits the intended unequal-progress comparison. The report does not identify a consistent trend-predictor advantage over always-long queues or persistence.
- Checked primary literature used by the revision and corrected Gordon's conference metadata in the active report only. `paper/Final_Report/DRAFT-NOTES.md` records the evidence and source-check scope. The preserved plan bibliography was unchanged.
- Replaced the historical prose scaffolder with a generated-table-only `scripts/build_report.py`. Six tables are derived from retained inputs, with matrix/accounting checks and input/output hashes in `generated/table-provenance.json`. It does not overwrite prose, references or the template. `scripts/package_report.py` packages only the active paper files and records their hashes, rejecting an existing output path.
- Live Overleaf compilation first exposed a moving-argument path command and a narrow filename column. These were repaired without shrinking prescribed text. Final compile on 24 October had zero errors, zero warnings, no overfull boxes and five underfull typesetting notices. All pages were rendered; final appendix flow was checked again after its layout adjustment.
- Final PDF is 17 A4 pages, with nine main-body pages, references starting on page 11, and all three GitHub links present. All 25 active live source/figure/note files match the checkout after newline normalization; all six generated tables reproduce exactly. Machine record: `validation/report-20261024.json`. PDF/source package are in the parent workspace's `output/pdf/`.

### Verification retained

- Expanded 32-test suite passed, including actual localhost HTTP jobs, optimized-interpreter tampering, one-boat hand calculation, slowdown boundaries, sampled/one-second task handling, exact terminal states and frozen-matrix substitution.
- All 900 original raw logs independently reconstructed and their retained hashes remained unchanged. Thirty new records across all six conditions/five policies matched core before the full integration run; details are in `validation/scientific-audit.json` and `scientific-audit-2026-10-23.md`.
- Preliminary integrated workflow: `results/lab/20261023T203229-38eea530/`. Final stable-source workflow: `results/lab/20261023T203550-5f2c5b0a/`. The latter passed 32 tests, generated/reconstructed all 900 schema-2 missions, rebuilt statistical figures/tables, verified 950 inventoried files, and matched all 900 scientific records exactly against core. Only host wall time and component CPU timings are excluded. See `validation/full-reproduction-evening.json`.
- Retained runnable Node render checks cover 72 legacy/new-policy/time/knowledge combinations. They use DOM/canvas mocks and are explicitly separate from browser testing: `validation/headless-replay-qa.{cjs,json,md}`.
- Actual browser checks covered a fresh five-policy run, exact task state at the 813 s slowdown onset, commanded half speed, sampled radio/causal forecast age, local knowledge, stalled S2 terminal queues/activity and held S1 completion. All six statistical conditions matched retained completion counts and rounded restricted means. Actual PNG/SVG downloads succeeded. Five presentation scenes, playback, focus mode and exit were checked. No horizontal overflow was observed in checked desktop layouts.
- Source-linked screenshots, SVG/PNG exports and statistical checks are in `validation/*evening*`. On resuming 24 October the local engine was restarted; further final browser/CI records are kept alongside these files.

The course work remains a draft for both authors to reproduce, understand and review. Optional full n=2.5 sensitivity and oracle diagnostics remain unperformed. No GitHub merge, course submission, human author replication, mentor acceptance, physical-vessel test or measured energy saving is implied.

### Guided first run on 24 October

The user requested a simulation walkthrough. Added `first-run-walkthrough.md`, linked from the README, and opened the current lab instead of the historical port-8767 replay. Started a local background engine with process/log metadata in ignored `.analysis_tmp/server/active.json`. A new browser-submitted five-method scenario, `results/lab/20261024T100432-39e3bc0f/`, passed reconstruction and all 39 retained artifact hashes; all five scientific records match core. `validation/walkthrough-run-20261024.json` records the comparison. The worked example is seed 1000, slowdown, L=5, paused at 813 s; it demonstrates half speed, exact tasks, sampled forecasts and the methods' different outcomes. Saved `validation/walkthrough-mission-20261024.png`. Both the operating guide and handoff explain how to restart the engine and reopen saved evidence.

## 27 October 2026: literature/code search and extension study E1–E3 (Claude Code)

Requested after the Andrea–Ettore meeting of 27 October. The meeting asked for three things: find recent, well-cited papers and public repositories with comparable code or data, compare more prediction models and their hardware cost, and discuss map accuracy. Work happened in the `RMSW-Project/RMSW-Project` checkout on the local branch `improve/simulation-literature`, created from `origin/implementation/research-plan-simulator`. The checkout's older uncommitted September proposal edits were stashed, not discarded (`git stash list`: "backup: modifiche locali proposal settembre"). Nothing was pushed.

- **Literature and code.** `literature-and-code-2026-10-27.md` gives a verified matrix with Crossref metadata and citation counts, repository licences and an honest reuse verdict. No public repository combines multi-USV seabed coverage, an intermittent radio link and task reallocation. The credibility argument therefore rests on model forms from the literature, closed-form checks and log reconstruction.
- **Simulator hooks.** `model.run` gained `predictor=` and `recovery=`; both default to off. Re-running the frozen keys with the hooks off matches `results/core/runs.json` (tested). Recovery travel is flagged `transit`, is never a claim, and `analysis.validate_snapshot`/`reconstruct` accept it. Legacy logs are unaffected because the key appears only when true.
- **New modules.** `predictors.py` (EWMA, Kalman, Gilbert HMM, logistic, MLP, fade oracle; counted work and memory), `hardware.py` (four processor profiles with explicit assumption ranges), `mapping.py` (synthetic seabed, S-44 TVU noise, IDW fill) and `extension.py` (tune/evaluate/analyze). Tests: `tests/test_extension.py`, 13 tests.
- **Freeze incident.** The first extension freeze fitted the Gilbert transitions from successful samples only. Along fixed routes a faded exchange never succeeds, so all transitions were zero. The defect was found from the tuning output before any evaluation result was inspected. The bundle was deleted, `fit_gilbert` was changed to use the pilot fade sequence as a labelled calibration campaign, and the design was re-frozen (sha256 `a36193c7e359…`) and re-run.
- **Results.** 1980 extension runs, all reconstructed. Recovery: 180/180 completions for every policy. S4-T minus S2 is −108 to −175 s; S4-T minus S3 is +13 to +28 s (S3 better); no predictor, not even the oracle (held-out F1 0.85), beats S3. Deployable predictors' F1 is 0.185–0.193, except logistic at 0.106. Projected worst-case decision latency is 0.41 ms (MLP, Cortex-M4F). Synthetic map RMSE: core S2 2.50 m (34% S-44 1a), all extension policies 0.33–0.35 m.
- **Report.** Added `sections/03b_extension.tex`, `sections/appendix_extension.tex`, 14 BibTeX entries (12 generated from Crossref, plus IHO S-44 and the arXiv hardware source), and edits to the introduction, discussion, conclusion and AI-use paragraph. No LaTeX distribution is installed locally. A static check found no missing citations, labels, inputs or images, but the document has **not been compiled**. Expect about one extra main-body page.
- **Verification actually run.** Core suite 32/32 and extension suite 13/13 pass with the venv at `%USERPROFILE%\.venvs\rmsw`. The first core run inside the OneDrive path failed one dashboard test with a Windows long-path DLL error, an environment issue. The 900 copied core raw logs match `raw-log-sha256.json`.
- **Not done.** No push, PR update, Overleaf upload, compilation or browser QA of the dashboard (the dashboard does not yet show extension policies). There has been no human review.

## 27 October 2026: dashboard redesign, extension view, tutorial, IT/EN, paper-style figures (Claude Code)

Requested by Andrea: show the extension in the dashboard, restyle the dashboard and its presentation after the earlier USV·PAC slides (Lovable deck source supplied as a ZIP), explain where the computation happens, add a tutorial for every feature and a first-simulation path, add English/Italian, and make downloaded PNGs look like a scientific paper. Local branch `ui/dashboard-redesign` from `improve/simulation-literature`; nothing pushed. Stack decision: stay on Python + vanilla HTML/CSS/JS (no Node, build or CDN); the React/ObsidianUI/Tremor prompt was not applied because the project is not a React app. Summary note: `dashboard-redesign-2026-10-27.md`.

- **No scientific change.** `model.py`, `predictors.py`, `experiment.py`, `workflow.py` and all retained results are untouched. `analysis.py`, `extension.py` and `plots.py` changed only in how figures are drawn (now `figures.py` + `plotstyle.py`).
- **Server.** `dashboard.py` gained the read-only `extension` dataset (trace, raw, whitelisted downloads, `/api/extension` summary with per-condition mean map curves), `RUN_NAME` accepting `S4-[TPEKGLMO]`, whitelisted `/api/figure` PNGs drawn from retained summaries under a lock, and whitelisted static assets/fonts.
- **Frontend.** New `tokens.css` (single palette, also parsed by `plotstyle.py`), rewritten `index.html`, `app.js`, `style.css`, new `i18n.js` (EN/IT parity tested) and local OFL fonts (Poppins, Inter copied from the installed system fonts; DM Sans/DM Mono were not downloaded). Views: Live map, Radio link, Run log, Core study, Extension, Runs & jobs, Guide, Presentation; guided tour; motion pause.
- **Figures.** `scripts/build_figures.py` redrew the five report figures from retained CSV/JSON (core `condition-summary.csv` byte-identical to the report copy), so plotted values are unchanged. Changed files: `paper/Final_Report/generated/{mission-time,resource-tradeoff}.{png,pdf}` and `generated/extension/{extension-mission-time,predictor-cost-quality,map-rmse-time}.{png,pdf}`. Additions are visual only: open markers / hatching for censored runs, a 7200 s cutoff line, and a note when no run was censored. The report has not been recompiled.
- **Verification actually run.** Full suite 52/52 (`python -m unittest discover -s tests`), including new interface, i18n, palette, extension-API, figure-whitelist and font tests. `validation/headless-replay-qa.cjs` updated for the new UI and passing (6 traces × 3 layers × 4 times). Browser QA in the in-app browser at 1440 × 900 and 375 × 812: every view, IT/EN switch and persistence, the tour across views, an extension trace replay, and a browser-submitted five-policy run (`results/lab/20261027T113039-20e7b702/`, passed; its bundle figure uses the new style). No horizontal overflow at 375 px. Screenshots: `validation/redesign-*.png|jpg`.
- **Limits.** Peak RAM per run is not recorded and is shown as such. Live browser charts export as paper-themed PNG; only the mission-time and contrast cards (and the listed publication figures) are matplotlib renders. No human review.

### Second pass, kthais.com style (27 October, afternoon)

Andrea asked for the kthais.com style with numbers that respond to the user, replacing the moving dot field. Same local branch, new commit, nothing pushed, no simulation or data change. Replaced the dot field with a USV digit field whose digits are only recorded dBm values; added rolling numbers (KPIs, link counts, warning scores, new per-policy headline cells in Core study and Extension, slide facts), serif hero numbers, a scroll timeline for the first-simulation steps, (serif) bold headings in EN/IT and a static bathymetric texture. Verified: full unittest suite OK; `headless-replay-qa.cjs` passes, now also checking that rolled values are monotonic, never overshoot, end exactly and switch instantly with motion paused; the i18n test now also fails if a key escapes its language block (this caught a real placement bug). Browser: guide, core condition change (rolled value ends on the exact formatted mean), presentation title, 375 px without horizontal overflow. Found and fixed: in a hidden tab animation frames stop, so a timer now always writes the exact final value. Screenshots `validation/redesign-v2-*`.

Follow-up the same afternoon: removed the parenthesised serif titles (EN/IT, incl. presentation) and moved the large numbers from serif to the heading font, on Andrea's request; digit field and rolling numbers unchanged. Dashboard tests pass; checked in the browser.

## 11 November 2026 — event-based presentations and tutor checkpoint deck

Requested by Andrea for the 12 November tutor meeting: show different presentations according to scheduled events, keep the existing deck as the final-presentation draft, and add a checkpoint deck following his outline (recap, way of working and simulation separation, policies, algorithms, data/3D datasets, first results, next steps), compared with the research plan and its schedule.

- `web/app.js`: `SCHEDULE` (plan Section 3.1 milestones plus the two deck events) and `DECKS`; deck picker above the deck; default deck = next event on or after today's local date; `?deck=` override. The final deck's slide code is unchanged; the checkpoint deck renders from `cp.*` strings (EN/IT, 117 keys each).
- First-results slide states the 11 Nov verification finding (`/mnt/project-files/notes/verifica-scientifica-2026-11-11.md`, `scripts/warning_baseline.py` on its own branch): at the frozen 4 dB margin the fixed-route clear-state signal (−86.02 dBm) is 0.02 dB below the warning level, so F1 0.175 equals a constant alarm (0.1755). The arithmetic was rechecked here; the 3.9 dB figures are quoted from that report.
- `web/style.css`: picker, grids, schedule table, status tags; slide charts now get `width: 100%` (the core-outcome bar chart previously rendered at a tiny default size in both decks); phone layout stacks the schedule table and wraps the slide dots.
- `tests/test_dashboard.py`: `cp.section.` family count (8).
- No change to the simulator, results, CI or paper.

Checks: `python -m unittest tests.test_dashboard` (18 tests) passes on Linux/Python 3.11. Playwright on the local dashboard: every slide of both decks in IT and EN at 1440 px with no console warnings, no missing i18n key and no deck-body overflow; at 390 px no horizontal page scroll. Not checked on Windows or in native fullscreen.

### Follow-up (same day): schematic deck, live slides, margin explanation

Andrea asked for less text, an interactive view of the simulations with the policies, the dataset slide on hold for Ettore, and a clear explanation of the warning-margin finding.

- Checkpoint deck now has ten slides: text cut to short labels; schedule as a Gantt with a today line; workflow as box diagrams; results as large numbers; two live slides (policies, algorithm pipeline) on the recorded core missions `1000-1-5-{S1,S2,S3,S4-T,S4-P}`; a warning-margin slide with a slider over the recorded S1 mission (persistence warns at a received sample exactly when its signal is below threshold + margin); a procedure slide (frozen before evaluation, no margin beats the constant alarm, keep the core and add the baseline; optional separately frozen study as proposed in `/mnt/project-files/notes/proposta-sensibilita-warning-2026-11-11.md`).
- Independent recomputation of the margin finding (scratch script, not committed): regenerated the S1 fixed routes for pilot seeds 0–9 and evaluation seeds 1000–1029 and replayed both rules at margins 0–6 dB. Constant alarm F1 0.1524 (pilot) / 0.1755 (evaluation); for m ≥ 3.98 dB both rules warn on ≥ 99.8 % of received samples; the best pilot F1 below that is 0.131 (trend, 2–3 dB). This agrees with the verification thread's numbers.
- Browser QA used a scratch copy of `results/core` with those five raw logs regenerated (their gzip bytes differ from the frozen hashes, so the copy's hash inventory was updated; the repository's `results/core` was not modified).

Checks: `python -m unittest tests.test_dashboard` (18 tests) passes. Playwright: all ten checkpoint slides and seven final-draft slides in IT and EN at 1440 px without console warnings or overflow; policy switching, play/restart/speed and the margin slider (0 → 0 %, 2 → 20 %, 3.9 → 52 %, 4 → 100 % of the 95 received S1 samples) exercised; no horizontal scroll at 390 px. Not checked on Windows, in native fullscreen, or against the hosted export.

### Follow-up (same day): slides removed on Andrea and Ettore's decision

- Removed the schedule (Gantt) and workflow slides and the tutor questions on the last slide, which now shows only the 12–25 November plan. The checkpoint deck has eight slides; their code, strings and styles were removed with them (`SCHEDULE` stays: it drives the deck picker).
- Checks: `python -m unittest tests.test_dashboard` passes; Playwright on both decks in IT and EN at 1440 px (no console warnings, no overflow) and at 390 px (no horizontal scroll).

## 12 November 2026 - local-first split deployment

Added the Windows menu and the two-service deployment on dev-code-deploy. The engine connects to a local or hosted web gateway over an outbound WebSocket. The existing loopback dashboard still dispatches and verifies every job. The web forwards the existing API and attachments and fans out sampled positions, observed cells and radio state during browser-submitted scenarios. Native and Docker engines write to the existing lab job directory. See [deployment.md](deployment.md) for local testing and hosted configuration.

Local checks on Windows: all 21 simulator tests and 13 extension tests passed. Across all five policies at seed 1000, slowdown enabled and fade length 5, enabling the sample callback reproduced the same mission outcomes, warning sessions and stopping times. The existing headless replay check passed for six traces, three knowledge layers and four times. Docker Compose configuration, JavaScript syntax, Python compilation and the Windows menu were checked.

End-to-end startup and interactive browser verification are pending. This runner could not reach the Docker Linux daemon, fetch the missing aiohttp and psutil dependencies or launch Edge under Playwright. CI now exercises the real gateway on Docker/Linux and native Windows, including a new job, two live viewers, replay, figure and archive downloads. The Linux job also exercises the browser. No hosted instance was provisioned.

### 12 November 2026 - deployment browser check

In [run 34](https://github.com/ADreLOI/RMSW-Project/actions/runs/43258819268/job/131324235256#step:8:275), the Ubuntu Docker stack started and the API checks completed. The browser check stopped on the Guide page because both its Presentation shortcut and the main navigation matched the same selector. The test now selects each view within the main navigation. A local check found one button and one target section for each of the eight views. The Windows Docker launcher still needs an end-to-end check on the demo PC.

### 12 November 2026 - simulator, web app and branch checks

The Windows menu now lives in Manage-Lab.cmd and Manage-Lab.ps1 at the repository root. code/simulator contains the model, job engine, research scripts and results. code/webapp contains the relay, browser assets and running-stack test. Both packages install from code/. The docs folder holds operating guides and prior validation records. New evidence bundles include the source of both packages and the core fixtures used by their tests.

The CI workflow targets main, dev and the dev-code prefix. A PR from dev-paper skips the jobs. Windows uses the native launcher on a GitHub-hosted machine. Ubuntu starts both services with Docker and runs the browser check. Local validation passed for 21 simulator and 13 extension tests, independent reconstruction and reference comparison for all five smoke policies, headless replay on six traces, wheel contents, the Windows menu and Docker Compose configuration. All 31 tracked result and example files match the original Git blobs. Live container and browser integration still need a runner with Docker access. The local dashboard unit suite could not import psutil in this environment.

The automatic Windows and Ubuntu lab integration jobs were subsequently removed. The scientific CI job still runs on Ubuntu. The local menu and the running-stack test remain available for manual testing.

## 12 November 2026 — post-hoc link-loss analysis after the tutor meeting

At the 12 November meeting the tutor said the results do not show the trends that matter for this work: how often the link is lost, outcomes normalised "out of 100 broken links", a measure of resilience, and a cost comparison. Summary and action list: `/mnt/project-files/notes/meeting-tutor-2026-11-12-azioni.md` (automatic transcript next to it). Andrea asked to start implementing the corrections.

- New `usv_sim/linkloss.py` and `usv_sim/linkloss_figures.py`; output in `code/simulation/results/posthoc/link-loss-2026-11-12/` (six CSV tables, five figures as PNG/PDF, `manifest.json` with input hashes, `README.md` with definitions, findings and limits).
- It is a declared post-evaluation analysis. It reads `results/core/runs.json`, `mechanism-diagnostics.csv` and `frozen-design.json` and writes nothing there; the CLI refuses an output path inside the core bundle. No model, predictor, margin or frozen result changed.
- One addition executes new runs: an ideal-link reference (300 runs: evaluation seeds, both progress settings, five policies, fade stream disabled) used only to define retention. These are not core evidence and are stored only in the post-hoc bundle.
- Main readings (details in the bundle README): in completed online missions 31–50 % of missed exchanges are distance failures; S4-T reserved before 82 % of eligible outages without a better outcome than S3; among completed missions fades delay S3/S4 by 12–32 s on average, so the loss is concentrated in stalls; fade exposure correlates weakly with restricted time (Spearman 0.26–0.34) for online policies; traffic follows mission duration.
- Not done: no change to the report, the slides or the dashboard; no energy conversion (the plan excludes joules); literature review of reported metrics, formal objective statement and the constant-alarm baseline table remain open (actions A5, A6, B1 in the notes).

Checks actually run (Linux, Python 3.13): `python -m unittest discover -s tests` passes, 57 tests, including five new ones in `tests/test_linkloss.py` (Spearman with ties, outage counts equal to the frozen `outage-diagnostics.csv`, 900 derived rows, S1 balanced fade exposure equal to its measured unavailability, core file hashes unchanged after a run). The five figures were inspected by eye. Nothing pushed. No human review yet.

## 24 November 2026 — post-hoc critical-window analysis

Andrea found the results weak: the graphs show no pattern. Inspecting individual runs showed that online outcomes are bimodal and that every stall starts at the same point of the route. New `usv_sim/critical.py` and `usv_sim/critical_figures.py` make this reproducible; output in `code/simulation/results/posthoc/critical-window-2026-11-24/` (CSV tables, four figures, `manifest.json`, `README.md`, and `report-draft.tex` with proposed report text that is not yet in `paper/`).

- Finding: the boats first leave radio range at 260 s under every online policy. If the exchanges at 240 s and 250 s are both faded, the 230 s allocation leaves them 326 m apart (10 m out of range) and the mission stalls. The rule agrees with 180/180 S3, 178/180 S4-T and 176/180 S4-P frozen runs. Stall probability q(1 − 1/L) explains the non-monotonic pattern across L as sampling noise.
- New runs, diagnostic only and stored only in the post-hoc bundle: 1080 intervention runs (window forced faded or clear on the 540 online scenarios) and 2145 blackout-map runs on the fade-free balanced mission.
- No change to the model, the frozen results, the report or the slides. The finding was identified after seeing the results; the intervention is the check.

Checks actually run (Linux, Python 3.13): `python -m unittest discover -s tests` passes, 63 tests, including six new ones in `tests/test_critical.py` (derived window and range, rule agreement on S3, theory against the stream generator, Wilson interval, intervention flip on one scenario, core hashes unchanged). The four figures were inspected by eye. Nothing pushed.

## 25 November 2026 - integrate Andrea's analyses into the deployment branch

Integrated `dev-code` (c8f5387) into `dev-code-deploy`, resolving additions under
old paths into `code/simulator`. The critical-window and link-loss modules use
the new default core path; their figure modules live under `usv_sim/charts`.
Retained post-hoc outputs are included in the engine image and mounted read-only
by Compose. The evidence snapshot now includes mechanism/outage diagnostic
fixtures required by the added tests. README documents native and Docker commands.
No model, core/extension data, frontend, relay, engine or paper source changed.
36 retained post-hoc files match Andrea's Git blobs exactly; the remaining README
only changes the working-directory instruction. The dashboard does not yet add
views for these post-hoc analyses. Hosting is still under discussion.

Validation on Windows with the assistant's Python 3.12 runtime: all 63 tests
passed; the smoke pipeline reconstructed five missions, produced figures and
packaged evidence in `code/simulator/results/lab/integration-20261125/` (ignored).
The verifier matched all five scientific runs exactly against core and checked
all 71 inventoried artifact hashes. All nine post-hoc figure sets regenerated from retained tables into temporary
storage. Headless replay passed on six traces, three knowledge layers and four
times. Compose configuration and Git whitespace checks passed. Dependencies were
installed in temporary storage, not in the project or the user's global Python.
Docker build/start and interactive browser QA remain unverified: the runner cannot
access Docker Desktop's Linux engine (permission denied). No service was published.
Merge prepared for the user's review; no commit or push performed.

## 25 November 2026 — Pages build and Render relay

Implemented the agreed static Pages frontend plus authenticated Render relay.
The Pages exporter publishes retained core/extension summaries, figure downloads
and five regenerated demo replays from the independently verified smoke bundle.
It removes the runtime token, operator jobs and host environment from the public
catalog. Relative assets work under the repository's Pages subpath. The public
site uses these snapshots while offline and enables new jobs after connecting
to the PC engine. Post-hoc analyses remain integrated as above; no new scientific
interpretation or post-hoc dashboard view was added.

Cross-origin API requests require the browser password and exact allowed origin.
Single-use, 30-second, origin-bound tickets authenticate live WebSockets without
putting the password or engine key in a URL. Passwords stay in tab memory.
Authenticated downloads include streamed response CORS headers; the browser
buffers the file for saving. The relay reads Render's public URL and PORT and
exposes a credential-free health endpoint. Local standalone/relay modes remain.

The existing simulator workflow retains scientific checks and adds relay/JS
tests and a Pages build. Only a successful push to main publishes Pages and
requests a Render deployment of that tested commit through the private hook.
The hook job reports acceptance, not completion of Render's build. PRs and
development pushes only test/build. Render/Pages setup is in deployment.md.

Validation performed with the assistant's runtime on Windows:

- 63 simulator/dashboard tests passed in the smoke pipeline.
- Five missions independently reconstructed and exactly matched retained core
  scientific values; all 75 artifact hashes verified. Bundle:
  `code/simulator/results/lab/pages-20261125/` (ignored).
- Seven relay tests passed, including origin/auth rejection, one-use/expired
  tickets, local access, streamed downloads and a real engine job with live
  samples, verified replay and ZIP download.
- Five JavaScript transport tests passed (mocked browser environment): Pages
  subpath, offline data/jobs, credentials/tickets, invalid URLs, stale responses
  and incorrect-password retry behavior.
- Final static artifact generated under `.pages-artifact/final/` (ignored):
  92 mapped endpoints, 900 core records, five replay/raw pairs with matching
  hashes, relative assets present, 18.8 MiB. It contains no catalog token or PC jobs.
- Headless replay passed six traces, three knowledge layers and four times;
  report and relay logs are under results/lab with the pages-20261125 prefix.
- Compose configuration, JavaScript syntax and Git whitespace checks passed.

Actual browser interaction/layout, Docker image build/start, GitHub Actions,
Pages and Render deployment remain unverified. Docker daemon access was denied
in this session and browser control is unavailable. No hosted service was
created, no generated secrets were read, and no commit/push was performed.

## 2026-11-26 — Automatic public relay connection

User-authorized change on `dev-code-public-relay`, based on main. No commit,
push, Render setting change or hosted deployment was performed in this session.

- Pages builds opt in with `--public-access`, use the public `LAB_RELAY_URL`
  configuration and start relay watching after loading the published catalog.
  Password controls are hidden in this mode; disconnects restore offline data
  and disable mission submission while connection retries continue.
- Render separately opts in with `LAB_PUBLIC_ACCESS=1`. Existing browser
  passwords are ignored only in that mode. Engine authentication, browser
  origin/host checks and downstream validation remain. Offline submissions are
  rejected, not queued for future reconnection. Public access intentionally
  permits visitors to use allowed engine actions and evidence while connected.
- Launcher menu 9 saves URL and a DPAPI-encrypted PSCredential for the current
  Windows user/PC in ignored `.lab-launcher/remote.xml`. Engine-only starts use
  it; combined local starts retain local configuration; explicit environment
  settings take precedence. No real user credential was created or read.
- Deployment and architecture docs explain activation and the public-access
  implications. Scientific code, frozen evidence and paper were not modified.

Validation:
- Seven JavaScript transport tests passed, including public initialization,
  credential-free requests, offline fallback and manual URL fallback.
- Three new middleware access checks passed by driving their immediate
  coroutines directly, without creating an event loop: explicit public opt-in,
  retained engine/host/origin checks and offline 503 without queueing. Their
  normal unittest execution and real socket lifecycle tests remain in CI.
- PowerShell AST parsed; isolated launcher checks with dummy credentials passed
  encrypted round-trip/no plaintext, saved remote settings, local isolation,
  environment overrides and missing-key rejection. Docker calls were mocked.
- Simulator suite: 57 passed; six HTTP integration tests failed with Windows
  socket permission error 10013 in this environment. The relay integration
  suite could not complete because local networking/event-loop sockets were
  blocked and was interrupted. Docker Desktop access was also denied.
- Regenerated five missions using run_bundle, independently reconstructed logs,
  inventoried the bundle and exactly compared scientific values with core.
  This was a direct export check, not a successful full test pipeline.
  Bundle: `code/simulator/results/lab/public-20261126/` (ignored). The older
  pages-20261125 directory was incomplete in this checkout and was not reused.
- Public exporter generated 92 endpoints in `.pages-artifact/public-20261126/`
  (ignored); all mapped files exist and config contains only the public relay
  URL and mode flags. No engine key is included.
- Headless replay passed six traces across three knowledge layers/four times.
  JavaScript syntax and git diff whitespace checks passed.

Actual browser layout/interactions and network integration remain to be checked
in an unrestricted environment and GitHub Actions before merging to main.

## Coastal evaluation · 2026-12-02

The coastal results view reads a single evaluation job. June calibration replays stay on the map. The date selector and spatial layers use the recorded window. Both predictor variants are scored against the same recorded S1 trajectory for each site/date/radio. The launcher waits for the 42 verified SWAN inputs before submitting the 924 missions to the local Docker engine.

Mission history now labels the run ID and shows the percentage beside the progress bar. The coastal campaign also displays its verified mission count in Italian and English. Checked the JavaScript syntax and opened the local dashboard in Edge during the existing campaign. The row showed 316 of 924 missions verified (34.2%).

## Coastal follow-up on 3 December 2026

Verified 126 supplementary simulations on six site–date blocks. The eighteen nominal controls reproduced primary sonar time, end time and MAC traffic. Archived the per-mission results, component benchmarks, seven tables and six bilingual figures. Verified the archived results and chart links in Edge in both languages with the engine offline. The separate final report uses the English figures and a generated mission-time table. The [protocol](estensioni-costiere.md) explains how to reproduce each intervention.
## Tutor meeting on 4 December 2026

The bilingual December presentation has 14 slides at `?deck=december#presentation`. It opens with the engine offline and uses the existing deck controls. The maps show the target and emerged-land strips from the dashboard's June pilot geometry. Figures and tables refer to the 924 coastal missions, the 168 shared forecast routes and the separate 126-run sensitivity study.

On the strategies' own routes, 71 of 443 timely motion warnings and 16 of 78 timely persistence warnings led to confirmed reserves. The queue slide counts dates with a positive verified `no_pass_offline` value and reports boat-minutes summed over both boats. Rechecked these numbers against the primary archive. Traversed every slide in Edge in English and Italian at desktop and narrow widths and in presentation focus. The simulator and the report were unchanged for this presentation.

Added an offline two-state WAM-V battery budget in `usv_sim.battery`. The user supplies working and waiting electrical loads. Two unit tests check fleet totals, individual bounds and capacity classifications. A CLI check processed all 924 archived coastal missions using illustrative loads. The output is a sensitivity estimate for the survey window. Neither the frozen mission trajectories nor the archived scientific results were regenerated.

Started the 42-date sensitivity extension with S2, S3 and both predictors, 2,352 cases on the 2.4 GHz profile. Its change-of-plan intervention triggers at half the sonar target covered. Reconstructing the Rainsford S2 recording from 2 July gave a trigger at 3,657 seconds, with 49 unfinished withdrawn passes in both notification arms. The launcher checks the 336 nominal controls against the primary archive and records case hashes. Separate raw output and compact export paths are in the [protocol](estensioni-costiere.md).

The revised 16-slide December presentation and Coastal results now share ten exhibits. The presentation goes from the synthetic study to the coastal design and sources, then covers the research questions and tutor follow-ups. A bilingual component check rendered every slide, compared the ten exhibit bodies, exercised the seven CSV and one SVG export callbacks and verified the three linked PNG assets. The six English coastal figures referenced by the separate report match the dashboard files by SHA-256. Full-screen layout and interactive browser downloads were not rechecked for this revision.

Revised the December opening in both languages. The core archive records 900 runs and 180 per strategy. The separate recovery extension gives a 21.46 s average time difference between S4-T and S3 across six equal-sized conditions. The design slide spells out the six coastal strategies and the 924-run matrix.

Shortened the opening to two separate lines, one for each experiment.

The opening now uses two downloadable figures generated by `export_opening_figures.py` from the core runs and recovery summary. Both the slide and Coastal results render the same localized pair. The completion chart includes all five policies. The time chart uses a common zero baseline to show the size of the mean difference.

Added the four opening PNGs to the asset list used by the local relay and standalone dashboard. The Docker web service mounts static files but loads that Python list from its image. A menu stop and start rebuilds it. Added a relay test for all four PNG requests. The redesigned December deck now shares all 16 panels with Coastal results. Rendered the 32 language/slide combinations offline, checked chart labels, checked PNG signatures with Pillow, and verified that every image URL resolves to a permitted asset. The running Docker service and full-screen browser were inaccessible during this check.

December slide 2 now pairs the old and coastal designs under six selectable topics in the deck and Results. Checked both languages, selected states, paired panels and map assets in a component test. Revised the corresponding section of the speaker notes.

Reworked slide 2 into seven comparisons ordered from the environment and survey instrument to the experiment design. The sea panel plots all 24 archived buoy observations from 08:00 to 15:40 UTC on 2 July, verified against the source SLL-3425 CSV. Hull, sonar, coverage and radio schematics work offline; manufacturer photographs and literature open through credited links. Checked the seven selections in Italian and English, the two radio instances, figure labels and shared Results rendering. Updated only slide 2 in the speaker notes.

The policy comparison pairs the five original policies with their coastal versions using identical base labels, separate change tags and a sixth coastal-only rendezvous row. The tutor deck now skips the standalone environment, design and sources slides. Those panels remain in Coastal results. Renumbered the 13 sections of the speaker notes.

Moved the December radio model to the final backup slide, after the conclusions. Checked deck order and speaker-note numbering. Headless Edge could not start in this sandbox.

The 4 December results now open with six policies across four selectable site/radio scenarios. Checked completion counts and survey times for all 24 cells against the 924 archived missions. Rendered the overview and RQ1–3 components in Italian and English, exercised all four scenario controls, checked warning lead times against 168 reference traces, and matched the 14 speaker-note sections to the deck. Full-screen rendering on the presenter’s machine remains unverified.

Revised the reading guide for RQ1. RQ2 shows two absolute mean times at The Narrows on 5 GHz and keeps the four paired estimates in Coastal results. RQ3 shows event recall and alert precision with count denominators in the results table. Checked both language renderings against the archived mission and warning records and updated the speaker notes.

The December presentation now has nine slides. RQ2 shows all four site/band combinations for S3, S4-P and S4-T, with both time measures and completed-map counts. Slide 7 collects meeting questions and follow-up analyses in 11 selectable tables, including the trip energy budget. Checked rendered Italian and English tables, tab switching, note numbering, and the figures against the archived primary, queue and energy datasets. Full-screen appearance in the presenter’s browser was not verified.

Slide 7 now uses eight labelled charts and three tables. The power plot connects the three tested transmit levels, and the battery chart shows the estimated range for each device. Verified chart values against the shared question data, SVG export attributes and all 11 underlying tables in Italian and English. Updated the speaker cues. Full-screen rendering on the presenter’s machine remains unverified.

Aligned the December feedback slide and speaker notes with the five action items in the meeting minutes. Survey completion times, original S3 diagnostics and open scenario tests are explicit. CPU time is identified as a host benchmark per forecast. Replayed and hash-checked 420 archived 5 GHz missions, wrote queue-memory-5GHz.csv, and checked the four scenario summaries against the two 42-day queue archives. Tested the five feedback controls and evidence selectors in both languages; presenter-screen layout remains unverified.

Expanded the December slide 7 area/band comparison to all six coastal strategies and aligned the conclusions and speaker notes with a fixed departure and recovery port per site. Verified all 24 displayed counts against primary.json and generated both language versions. The presenter-screen layout remains unverified.

Reviewed quantities and denominators across the nine December slides in both languages, including the 15 feedback panels and shared Results charts. Added a click-and-point walkthrough to docs/copione-4-dicembre.txt. Checked generated slide markup, the four scenario tables, chart unit labels and image paths, JavaScript syntax, and the seven web connection tests. Full-screen visual layout was not verified.

Revised the December deck and Italian speaker notes to end with observed mission outcomes and describe CPU measurements and modeled energy directly. Checked all nine slides in both languages, including all 15 feedback panels, the speaker notes, JavaScript syntax and diff whitespace.

Added the battery-aware return discussion as December slide 9 and the worked allocation example as backup slide 10. The coastal channel backup is slide 11. Updated the Italian speaker cues and shared Results exhibits. Verified both languages, slide order, numeric examples, JS syntax and diff whitespace. Presenter-screen layout was not verified.

Removed the standalone conclusions from the December presentation. Updated the battery discussion to depletion under the existing survey policy, renumbered both backup slides and Italian notes, and checked all ten slides in both languages.

Identified the coastal assignment rule as an adaptation of Lagoudakis et al. (2005) BidMaxPath in December slide 9 and its speaker notes. Checked the bilingual rendered exhibit, source link and corresponding citation in the local report.

Rewrote the Italian December speaker script as a read-aloud talk and added an English version in docs/copione-4-dicembre-en.txt. Kept screen cues separate, with slides 9–10 and optional slide 7 answers after the main talk. Checked slide order and the quoted survey comparisons against primary.json.

2026-12-08. Added two dated Presentation entries for the 11 December rehearsal and 15 December seminar. Both use the same eight-slide bilingual draft. Mission results includes the four-scenario completion table and the warning comparison with counts and denominators. Checked all 24 scenario counts and time totals against the 924 recordings and both predictors against the 168 reference routes. Navigated all slides in both languages in headless Edge at desktop and narrow window sizes with offline assets. The seven connection tests passed. Reconcile the draft with the next report revision before the final seminar.
Replaced the preliminary grid recap in both December seminar drafts with a related-work slide on task allocation (Lagoudakis et al., 2005) and signal prediction (Parasuraman et al., 2023). Verified slide 03/08, both paper links and layout in headless Edge for both events and languages.

2026-12-09. Mission results now opens the 75-date coastal campaign in Italian and English. The historical 42-date records remain available. Confirmed all 1,650 rows against the campaign report, all 300 unique reference evaluations, and the 120 reconstructed residual masks against the recorded pixel counts. Checked all four scenario selectors, the six analysis views, language switching, the archive selector and the exported PNG and CSV in the operator's running Docker dashboard. The source remains on dev-ettore.

From `code/simulator`, run `python scripts/coastal_native_access.py results/lab/coastal-all75/data results/lab/coastal-inputs-20261201/coastal.tif results/lab/coastal-all75/access75.json`, then `python scripts/export_coastal_all75.py results/lab/coastal-all75 --access results/lab/coastal-all75/access75.json`. This updates the 75-day entry in `code/webapp/static/coastal-review/primary.json`. Energy uses the first full-coverage second or the recorded end. S5 survey energy is bounded where logs leave rendezvous versus waiting time ambiguous. The ideal continuation divides the remaining wet pixel centres along a serpentine sweep, tests both assignments to the boats, and takes the longer concurrent route at constant 4 kn. Return uses the survey grid to each entrance and the native NOAA DEM to the nearest reachable harbour cell at design water level −1.985 m, with 1.28 m required depth and a two-pixel erosion on all sides. Harbour-approach lengths and gaps to the shore reference are in the packaged access metadata.

2026-12-09. Split Results into dedicated pages for the original grid, the 42-date coastal archive and the 75-date study. Each opens on completion counts and research-question tables. Moved radio diagnostics and mission history under Simulation. Verified the three distinct datasets and the coastal scenario switch in the running Docker lab.

Moved the grid tools into a disclosure below the original grid results and linked E1-E3 from its detailed findings. The coastal replay now links to its outage log, and launch controls link to saved engine runs. Verified the grid disclosure, radio log, return link and saved runs in the local Docker dashboard. Seven connection tests passed.

2026-12-09. The survey map now selects the 75-date case directly, shows synchronized sonar and radio timelines and two vessel cards, and launches either a single case or the 1,650-mission campaign with engine-reported progress. In the rebuilt Docker lab, loaded The Narrows / 2026-09-30 / 5 GHz / S2, submitted one new mission, observed 05:55:00 simulated out of 07:30:00, and confirmed successful packaging. Both charts and the replay showed 02:52:30 after seeking in the sonar chart. The full campaign was not rerun.

2026-12-10. Added the final presentation as its own deck ("Final presentation", 11 December, `?deck=tutor-final`); the earlier eight-slide draft stays listed for 11 and 15 December. Ten slides follow the agreed outline: cover, problem statement, background, setup, strategies, RQ1+RQ3, RQ2 with energy, conclusions, future work and questions. Text and numbers come from the 75-date final report (Overleaf, read 10 December). The cover, problem, strategies and questions slides replay recorded boat positions from The Narrows, 6 July 2026, 2.4 GHz, for all six policies. `code/simulator/scripts/export_final_talk.py results/lab/coastal-all75` exports them to `code/webapp/static/final-talk/` (positions every 10 s, contact, finished passes, outages, warning-triggered orders). The deck code is isolated in `final-talk/deck.js`, `deck.css` and `strings.js` (bilingual). Checked all ten slides in English and Italian in headless Chromium against the local dashboard; dashboard tests passed. Presenter-screen layout remains to be checked on the operator's machine.

2026-12-13. The presentation view now opens the final presentation by default even after 11 December; before, a link without a valid `?deck=` opened the hidden 15 December deck, which then vanished from the picker once another deck was chosen. Checked in headless Chromium against the local dashboard (default, `?deck=tutor-final`, `?deck=december`); dashboard and connection tests passed.

2026-12-13. Strategies slide of the final deck: choosing a strategy now plays a short cut of its recorded mission instead of starting at 0:00, with a numbered caption per cut (English and Italian). Cut times come from `final-talk/narrows.json`: S2 and S4-P stop with both boats idle from about 4450 s to 13290 s after the link drops at 4333 s; S4-T is warned at 3604 s and 3802 s and keeps working; S3 keeps surveying through the 9907-10657 s outage; S5 boats close from 188 m to 10 m at 2110-2410 s; S1 and S2 end incomplete at 7:30. Restart replays the cut from its first clip. On the results slides, chart text was enlarged, the left margin widened, the first and last time labels anchored inside the axis, and the "mean" label of the paired chart moved to the empty side of the bars with a white halo. Checked in the in-app browser against the local native dashboard: an in-page audit of every RQ1, RQ3 and RQ2 chart tab and scenario, in English and Italian, found no label overlapping another label, a bar, the mean line or the chart edge; the cut sequence and captions were read back for S2 and S4-T; connection tests passed.

2026-12-13. Results slides of the final deck: every chart now names its axes in English and Italian (completion curves, paired S4-T − S2 differences, and a header row on the bar lists for completed surveys and Wh per hectare). On RQ3 the "Caught vs false" and "Notice" tabs are replaced by a scatter with false alarms on x (share of warnings with no outage) and outages announced on y (share of outages), one point per predictor (S4-P, S4-T) and scenario (four), with the ideal top-left corner marked; the counts table stays as a second tab, with each percentage and count placed directly above its own bar. The points are the report's counts, which equal the sums of the `references` scores in `coastal-review/primary.json`. No threshold curve was added: the campaign stores one operating point per predictor and the replay export holds positions only, so other thresholds would need the predictors re-run on the raw link logs. The two The Narrows S4-P points (15.2%/5.1% and 15.8%/5.0%) overlap by data. Checked in the in-app browser against the local native dashboard with the label-overlap audit over all chart tabs and scenarios in both languages, and by measuring the table cell positions; connection tests passed.

2026-12-13. Slide 7 of the final deck: the energy shares in "Where it goes" are rounded to tenths by largest remainder and now add up to 100.0% (97.6 / 2.0 / 0.4) instead of 100.4%. The "Queue memory" tab is now "Queue length (lines held)" / "Lunghezza coda (linee in mano)" and shows the longest queue in survey lines (peak bytes / 4: S3 133, S4-T 70 at The Narrows 2.4 GHz); the summary row and the slide take follow the same unit, and the Italian summary prints "+1,3 kWh". Checked the energy gap on the campaign rows (central load scenario, 3 W computer, 73 dates both completed at The Narrows 2.4 GHz): S4-T minus S3 is +1,271 Wh per mission, of which +1,405 Wh come from finishing 15.5 min later (2 boats at motor plus electronics load) and −134 Wh from 3.3 more boat-minutes of waiting; S4-T also sails 1.81 km more (74.05 against 72.24 km) for the same area. Texts read back in both languages in the in-app browser.

2026-12-13. Final deck, further presentation changes. Slide 7: the queue tab is "Queue length (lines ahead)" / "Lunghezza coda (linee in anticipo)" and shows lines and bytes together (S3 133 lines, 532 B; S4-T 70 lines, 280 B), also in the summary row. Slide 5: the montage captions became a note card drawn by `Scene.annotate`: it rings the boats, highlights the radio line, circles the meeting point or marks the lines still unsurveyed, and joins them to the card with an arrow; the card takes the free corner farthest from the boats and only moves when a boat comes close. Presentation view: a "Download PDF" button (final deck only) lays out all ten slides as 12 × 6.75 in sheets (maps frozen at fixed recorded moments, charts on their default tabs) and opens the print dialog; `?print=tutor-final` prepares the same sheets on load so headless Chrome can print them (`chrome --headless=new --print-to-pdf=... "http://127.0.0.1:8768/?deck=tutor-final&print=tutor-final#presentation"`). Checked in the in-app browser (annotations for S2, S4-T and S5; sheets 1, 6, 7 and 8 at print size) and by printing with headless Chrome: 10 pages of 864 × 486 pt. Connection tests passed.

2026-12-13. Final deck, slide 5: the strategy montage now loops instead of stopping; Restart and the 180×/360×/720× speed buttons were removed (only Pause stays). In the final deck the left/right arrow keys on slide 5 step through S1…S5 first and only then move to the neighbouring slide; coming back from slide 6 lands on S5. Checked in the in-app browser: arrow sequence 4 → 5/S1 … 5/S5 → 6 and back 6 → 5/S5 → 5/S4-T; the S2 montage cycled 1/3 → 2/3 → 3/3 → 1/3. Connection tests passed.

2026-12-13. Final deck PDF: the browser print path (window.print) laid the slides out differently from the screen and Andrea reported the download as broken. "Download PDF" now downloads a prebuilt file, `final-talk/II2202-final-presentation-<en|it>.pdf`, chosen by the page language. `code/webapp/scripts/export_final_deck_pdf.py` builds it with the dashboard running: headless Chrome screenshots each slide at 1152 × 648 (scale 2) through `?print=tutor-final&sheet=N`, and Pillow joins the ten images. Both PDFs are listed in `webapp.REVIEW_ASSETS` so the local dashboard serves them; Pages copies the static folder. The printed strategies slide now highlights S4-T, the strategy its map shows. Checked: both PDFs have 10 pages of 2304 × 1296 px; a contact sheet of all 20 pages was inspected (no overlaps, default tabs, frozen maps); the local server returns 200 for both files. Connection tests passed. Rerun the export after any change to the deck.


2026-12-14. Final presentation export. The Python exporter and the print-only path in final-talk/deck.js now keep the 10 talk slides and add 16 appendix sheets after Questions. Five show the other recorded strategy end states. Nine cover the remaining RQ1 views and all four RQ3 count tables, with separate scenario labels for the last Rainsford pair. Two show the remaining RQ2 and energy tabs. PDF links use the translated control bounds, with a return link on each appendix sheet. The interactive talk and the two existing PDF downloads are unchanged.

Run `python code/webapp/scripts/export_final_deck_pdf.py --lang en` or `--lang it` against the updated dashboard, with Chrome or Edge, Pillow and ReportLab available. Use `--check` to validate the browser index without writing a file, or `--slides 10` for the main slides only. Output remains `code/webapp/static/final-talk/II2202-final-presentation-<lang>.pdf`. The download button serves these static files.

Validation used Node with the campaign data and both dictionaries, simulated control rectangles, and Python with mocked PDF and screenshot output. Both plans had 26 reachable pages and 132 links, including returns. The 10-page mode omitted appendix links. Invalid destinations and a missing ready flag were rejected. Node syntax and git diff checks passed. Headless Edge returned no DOM in this environment and the local preview timed out. Visual layout and real PDF link placement remain unverified. No PDF was generated, per request.


2026-12-14. Follow-up to the export change above. The local Download PDF button was still serving the old ten-page files. It now generates the linked deck directly in the browser, with progress, using the same index as the optional Python exporter. It embeds local fonts and maps, renders the frozen sheets in groups of up to five and saves a 16:9 PDF. The presentation picker, cover and export use 15 December 2026 for tutor-final. Rehearsal remains on 11 December. Neither tracked PDF was overwritten. Direct links to those older static files still serve ten pages.

Verified the button on the running Docker lab at 127.0.0.1:8768 in Edge. The English download before batching and the Italian download after batching each passed strict pypdf parsing with 26 pages and 132 internal links. Checked the page destinations, link bounds, appendix returns, cover dates and contact sheets. The live picker still shows ten slides. The browser test took about one to two minutes per download. No deployment or course submission.
