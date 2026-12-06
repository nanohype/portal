# portal

The self-hosted front door to the nanohype stack. Portal puts OpenTofu runs, AWS
accounts, EKS clusters and eks-agent-platform tenants behind one UI, one API and
one audit trail, so running the substrate stops meaning laptops, pasted plans,
hand-written manifests and `kubectl`.

**New here? Start with the [overview](docs/overview.md)**, which covers the
problem, the benefits, and a tour of every surface.

![A tour of portal: the fleet overview, the operations feed, clusters, tenants and the catalog](docs/images/tour.gif)

<sub>Screens use the demo dataset from `task seed:demo`.</sub>

## Why portal

- **Plans and applies off laptops.** Runs execute on the worker or in ephemeral
  Kubernetes pods, with credentials encrypted server-side. The apply runs exactly
  the configuration whose plan was approved.
- **Ordering infrastructure is a form, not a manifest.** Vend a cluster or create
  a tenant in the UI; portal renders the manifest, commits it to the GitOps repo,
  and ArgoCD applies it.
- **You see what actually happened.** In-cluster watchers project live cluster,
  ArgoCD and EKS state into the UI, including the live tofu phase and error while
  a cluster builds. The cluster always wins over the database.
- **Guardrails are enforced, not suggested.** Team-scoped RBAC, admin-curated
  tenant templates with server-side caps, and approval gates on applies.
- **One record of everything.** Every mutation is audit-logged with before/after
  state and secrets redacted.

## What it does

One domain model, four surfaces:

- **Infrastructure execution**: OpenTofu and Terragrunt workspaces (Terragrunt
  auto-detected), plan → approve → apply with a rendered plan diff and live log
  streaming, state versions you can browse and diff, `org → pipeline → workspace`
  variable inheritance with tag deep-merge, multi-stage pipelines that pass
  outputs between stages, and push-to-plan VCS webhooks.
- **Fleet**: AWS accounts (stored assume-role credentials, the base for
  cross-account work) and EKS clusters. Clusters vend through a clusters GitOps
  repo with a live vend timeline (queued → committed → building → active), a
  deprovision watch, a break-glass unwedge flow, per-cluster ArgoCD and EKS
  control-plane health badges, and an org-wide ops feed.
- **Tenant management**: a per-cluster watcher keeps an inventory of the
  `platform.nanohype.dev` Tenant CRDs. The create form covers the whole Platform
  vocabulary (persona, budget, compliance, datastores, identity), helm-renders the
  eks-agent-platform tenant chart and commits it for ArgoCD. Curated templates
  carry admin-set defaults and caps that the server enforces.
- **Access control**: teams with four roles (`owner > admin > operator >
  viewer`). Non-admins see only what their teams hold, admins see everything and
  manage the grants, and a unified catalog plus a `⌘K` command palette reach
  every entity a user can see.

Write paths commit rendered manifests to GitOps repos for ArgoCD; read paths
are in-cluster watchers that project live substrate state onto DB rows. The UI
reads the projection, and the cluster always wins.

## Quick Start

Prerequisites: Go 1.26+, Node.js 22+, Docker, [Task](https://taskfile.dev).

```bash
git clone https://github.com/nanohype/portal.git && cd portal
task setup
task dev
```

`docker compose up -d` starts Postgres, Redis, and MinIO and runs migrations. `task dev`
migrates, then starts server + worker + web in parallel. Open
http://localhost:5173 and click **Dev Login** — no GitHub OAuth needed locally,
the first user gets the `owner` role.

| Process | Address | Purpose |
|---------|---------|---------|
| server | `:8080` | Go API — auth, CRUD, WebSocket log streaming |
| worker | `:8081` | River job processor — runs `tofu` / `terragrunt` |
| web | `:5173` | Vite dev server — React SPA with HMR |

## Docs

- [overview.md](docs/overview.md) — what portal is for, the benefits, and a tour of every surface. Start here.
- [architecture.md](docs/architecture.md) — the three processes, how they talk, and the cluster ops surface.
- [configuration.md](docs/configuration.md) — the full env-var reference, including the S3 static-key and IRSA paths and the watcher knobs.
- [variables.md](docs/variables.md) — the org → pipeline → workspace scopes, precedence, and tag deep-merge.
- [pipelines.md](docs/pipelines.md) — sequential workspace runs with output passing between stages.
- [deployment.md](docs/deployment.md) — the deployment hub: docker-compose for dev, the Helm chart, and the runbook index.

Runbooks (the runbook index in [deployment.md](docs/deployment.md) tells you which to follow):

- [docs/in-cluster-on-kx.md](docs/in-cluster-on-kx.md) — run portal in-cluster on the kx (kind) hub with watchers on.
- [docs/deploy-on-hub.md](docs/deploy-on-hub.md) — deploy portal on a real EKS hub (IRSA + the cross-account IAM wiring).
- [docs/runbook.md](docs/runbook.md) — operate a deployed portal: metrics, alert conditions, failure-mode playbooks.

## License

[Apache License 2.0](LICENSE).
