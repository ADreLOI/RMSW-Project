# RMSW Project · II2202

Andrea Lo Iacono and Ettore Mugisha Cirillo study how two simulated unmanned surface vehicles coordinate seabed coverage when their radio link drops. The dashboard lets you replay recorded missions, compare five coordination policies and run new experiments.

[Open the dashboard](https://adreloi.github.io/RMSW-Project/#map) · [Documentation](docs/README.md)

## Run the lab

- **Explore the published results.** Open the dashboard and select a mission to replay.
- **Run a new mission from the public dashboard.** On the engine PC, start Docker Desktop and open `Manage-Lab.cmd`. Configure the remote connection once with option **9**. Use **1** to start the engine and **5** to stop it. While connected, it accepts experiments from public visitors.
- **Run everything locally on Windows.** In the same menu choose **3** to start the engine and dashboard with Docker, then **7** to stop them. See the [deployment guide](docs/deployment.md) for setup and native Python options.

![Dashboard guide](docs/images/dashboard-guide.png)

## Repository map

| Location | Contents |
| --- | --- |
| [code/simulator/](code/simulator/) | Python model, experiment results, tests and reproduction commands |
| [code/webapp/](code/webapp/) | Browser interface, static site builder, relay and web integration checks |
| [.github/workflows/](.github/workflows/) | GitHub Actions checks and publication |
| [docs/](docs/README.md) | Operating guides, code documentation and an index of archived records |
| [paper/](paper/) | Retained research plan, templates and report sources |

## Branch workflow

Active development here concerns the code and dashboard. The final report is now maintained separately; the existing `paper/` material is retained for reference.

| Branch | Purpose | Merge into |
| --- | --- | --- |
| `dev-*` (for example `dev-ettore`) | Develop and validate code, dashboard and supporting documentation. | `dev` |
| `dev` | Integrate and check development changes. | `main` when ready to publish |
| `main` | Hold the published version; successful checks trigger Pages publication and a Render deployment request. | - |

Working branches start from `dev`. Bring its latest changes into your branch before each round of edits, then open a pull request with **`dev` as the base branch**.

On pushes to `main`, `dev` or a branch starting with `dev-`, CI runs automated tests, verifies five reference missions and builds the dashboard. Pull requests use the same target branches. A successful push to `main` also publishes GitHub Pages and requests a Render relay deployment.
