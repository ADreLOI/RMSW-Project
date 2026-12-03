# Documentation

| I want to… | Open |
| --- | --- |
| Understand the simulator, relay, dashboard and replay data flow | [Architecture](architecture.md) |
| Start the lab, connect a PC engine or publish the dashboard | [Deployment and operation](deployment.md) |
| Use the dashboard and understand its controls and metrics | [Dashboard guide](dashboard-guide.md) |
| Run the 924-mission coastal experiment or reproduce its pilot | [Coastal simulator and verification (Italian)](esperimento-costiero.md) |
| Find the code implementing a research-plan requirement | [Plan to code](plan-to-code.md) |
| Interpret the frozen study or its computational cost metrics | [Results and limits](results-and-review.md) · [Operation counts](operation-counts.md) |
| Resume development or check what was verified on a particular date | [Agent handoff](agent-handoff.md) · [Work log](work-log.md) |

The [simulator README](../code/simulator/README.md) contains reproduction commands. The [project README](../README.md) gives a first-time visitor the dashboard link and quick start.

## Past checks and project history

The [coastal experiment proposal (Italian)](proposta-esperimento-costiero.md) is a working design for the next evaluation and includes a guide to the final report's citations.

The [archive](archive/README.md) holds dated project updates and earlier designs. Its [validation records](archive/validation/README.md) document particular runs. For example, the [full reproduction record](archive/validation/full-reproduction.json) reports how many mission results matched, and the [exported map](archive/validation/map-export.png) shows the file produced during a dashboard download check.

Checks you can run today live with the [simulator tests](../code/simulator/tests/) and [webapp tests](../code/webapp/tests/). The [images folder](images/) holds illustrations used by the current documentation.
