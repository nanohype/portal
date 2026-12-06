# Portal overview

This page is for someone deciding whether portal is worth running, or trying to
understand what it does before reading the reference docs. It walks through the
problem portal solves, what you can do in it, and how it stays honest about the
state of your infrastructure.

## The problem

The nanohype stack is a set of repositories that each own one layer of the
substrate:

- **landing-zone** holds the AWS organization, accounts and shared networking as
  OpenTofu/Terragrunt.
- **eks-fleet** and **eks-gitops** vend EKS clusters and deliver their workloads
  through ArgoCD.
- **eks-agent-platform** runs the operator that turns a `Tenant` into a namespace,
  quota, network policy, IAM identity, datastores and a budget.

Each layer has its own good tooling, and none of them has a front door. Running
the substrate day to day otherwise means:

- `tofu plan` on a laptop with someone's credentials, and the plan output pasted
  into a chat for approval;
- hand-written manifests committed to a GitOps repo to order a cluster or a
  tenant;
- `kubectl` and the ArgoCD UI to find out whether that commit actually became
  something;
- no single record of who changed what, when, and with what values.

Portal is that front door: one UI, one API and one audit trail over every layer,
self-hosted next to the substrate it operates.

## What you get

| Without portal | With portal |
|---|---|
| Plans run on laptops; credentials live wherever the operator is | Runs execute on the worker or in ephemeral pods; credentials stay server-side, encrypted |
| Approvals happen in chat, against output nobody can re-check | The plan is captured, rendered as a diff, and approved in the UI; the apply runs exactly the configuration that was planned |
| Ordering a cluster or tenant means hand-writing a manifest | A form renders the manifest, commits it to the GitOps repo, and shows its progress |
| "Did it work?" means `kubectl`, the ArgoCD UI and the AWS console | Watchers project live cluster, ArgoCD and EKS state onto the page you are already on |
| Access is whoever holds the credentials | Teams and four roles decide who sees and changes which workspace, tenant and template |
| History lives in shell scrollback and git log | Every mutation lands in an audit log with before/after state and secrets redacted |

## The four surfaces

Portal has one domain model and four surfaces on top of it. The screenshots use
the demo dataset that `task seed:demo` loads.

### 1. Infrastructure execution

Workspaces are the unit of OpenTofu work: a VCS source or an uploaded archive, a
working directory, a tofu version, and variables.

![The workspaces list, with each workspace's environment, last run status and approval gate](images/workspaces.png)

- **Plan, approve, apply.** A run moves `pending → planning → planned`, then
  applies automatically, waits at `awaiting_approval`, or stops at `planned`. The
  run page streams the log live over a WebSocket and renders the plan as a
  per-resource diff (`PlanDiffViewer`).
- **The apply is the plan you read.** A run records the configuration it executes
  (source, branch, working directory, config version, tofu version) when it is
  created, so editing the workspace while a run waits for approval moves the next
  run, not this one.
- **One run at a time.** A workspace holds one active run; the rest queue and are
  handed off automatically. Cancel and approve are race-safe.
- **State you can read.** Every apply writes a state version. The state explorer
  browses resources and outputs, and diffs any two versions. Attribute values are
  withheld below the state-management permission.
- **Terragrunt as a first-class wrapper.** Portal detects `terragrunt.hcl` and
  drives terragrunt instead of tofu. Variable discovery runs `terragrunt render`
  so the UI shows which inputs the committed leaf already sets and which portal
  would override.
- **Variables with inheritance.** Organization → pipeline → workspace, with the
  most specific scope winning, and tag maps (`tags`, `default_tags`, `*_tags`)
  deep-merged so org-wide tags combine with workspace tags. Sensitive values are
  encrypted at rest and decrypted only by the worker at run time. See
  [variables.md](variables.md).
- **Pipelines.** Ordered workspace runs in sequence, passing each stage's outputs
  to the next, with per-stage auto-apply overrides and on-failure handling. The
  bundled `task seed` stands up the landing-zone workspaces and an
  `eks-gitops-prereqs` pipeline as a worked example. See
  [pipelines.md](pipelines.md).
- **Push to plan.** A GitHub `push` webhook (HMAC-verified) plans every matching,
  unlocked workspace with VCS triggers on.

![The eks-gitops-prereqs pipeline: four landing-zone workspaces run in order, network to addons](images/pipeline.png)

### 2. Fleet

![The fleet overview: cluster count, health, Kubernetes versions and environments, with what needs attention called out](images/fleet.png)


- **AWS accounts.** Stored assume-role credentials are the base for cross-account
  operations.
- **Vend a cluster from a form.** Portal renders an eks-fleet `Cluster` CR,
  commits it to the clusters GitOps repo, and ArgoCD and Crossplane do the rest.
  The cluster page then shows a live vend timeline,
  `queued → committed → building → active`. While the cluster builds, it shows the
  current tofu phase and the current tofu error, read from the composed
  Workspaces, so a failure is visible where you ordered the cluster rather than in
  a controller log.
- **Auto-registration.** When the cluster is ready, portal registers it (EKS IAM
  auth, no stored token) and tests the connection, and the cluster flows into
  tenant management.
- **Tear down and break glass.** Deprovision removes the manifest and watches the
  teardown to completion. A vend wedged mid-create has an unwedge flow with its
  own timeline.
- **Health without probes in the request path.** Hub-side watchers keep each
  cluster's ArgoCD sync/health and EKS control-plane status on the cluster row,
  shown as badges on the fleet overview and cluster pages.
- **One operations feed.** `/ops` merges cluster vends and tenant deploys into a
  single activity stream, newest first.

![Clusters with their connection, ArgoCD and EKS health, above the recent vend and teardown orders](images/clusters.png)

![The operations feed: vends, teardowns and tenant deploys in one stream, with the failing tofu error shown inline](images/operations.png)

### 3. Tenant management

![Tenants grouped by the cluster they run on, with each one's observed phase](images/tenants.png)


- **Inventory from the cluster.** A per-cluster watcher walks the
  `platform.nanohype.dev` Tenant CRDs and reconciles a database inventory, so the
  tenant list reflects what is actually deployed.
- **Create from a form.** The form covers the whole Platform vocabulary: persona,
  budget, compliance, datastores, identity capabilities, direct secret reads and
  attribution operators. Portal helm-renders the eks-agent-platform `tenant`
  chart, commits the result to the tenants GitOps repo, and records the
  operation.
- **Templates with guardrails.** Admins publish templates with default values and
  caps. The server enforces them on every create (budget caps, model-family
  intersection, datastore-kind narrowing, required compliance flags), so a cap is
  a rule, not a suggestion in the UI.

![The new-tenant form: template, cluster, persona, budget, compliance, datastores and identity capabilities](images/tenant-create.png)

### 4. Access control

- **Four roles:** `owner > admin > operator > viewer`. The role is read from the
  database on every request, so a demotion takes effect immediately rather than
  when a token expires.
- **Team grants.** Workspace, tenant and template access is granted to teams.
  Non-admins see only what their teams hold; admins see everything and manage the
  grants. A workspace grant can only raise a member's authority on that one
  workspace, capped by their role in the granting team.
- **One catalog.** `/catalog` puts every workspace, pipeline, account, cluster and
  tenant a user can see into one searchable, filterable grid, and `⌘K` / `Ctrl+K`
  opens a command palette from anywhere.

![The catalog: every workspace, tenant, pipeline, cluster and account the user can see, in one grid](images/catalog.png)

## How it stays honest

Portal follows one rule on both sides:

- **Writes go through GitOps or tofu, never around them.** Ordering a cluster or a
  tenant renders a manifest and commits it; ArgoCD applies it. Infrastructure
  changes are tofu runs with captured plans and state. Portal never edits live
  resources behind the repo's back. The one exception is the cluster unwedge
  flow, an explicit break-glass teardown.
- **Reads come from the cluster.** In-cluster watchers project live substrate
  state onto database rows, and the UI reads that projection. If the database and
  the cluster disagree, the cluster wins on the next tick.

That split means portal can be rebuilt from its repositories and clusters, and
that what the UI shows is what is running, not what someone last clicked.

## Security and operations

- **Login:** GitHub OAuth issues a JWT. The token never rides in a URL: the
  login hands it over through a short-lived, single-use HttpOnly cookie, and
  WebSockets authenticate through a subprotocol header.
- **Secrets:** sensitive variables are encrypted with AES-256 and decrypted only
  in the worker. In the Kubernetes executor, values reach the pod through a
  Secret, and state and plan payloads are stripped from the log stream before it
  reaches anyone's browser.
- **Plans and state are projected, not dumped.** The JSON plan API serves only
  the changed attributes and withholds values the plan marks sensitive from
  callers below the state-management permission.
- **Audit:** every mutation is logged with before/after state and secret values
  redacted, and browsable at `/audit-logs`.
- **Isolation:** every query is scoped by organization.
- **Operable:** liveness and readiness probes on both processes, Prometheus
  metrics at `/metrics`, a Helm chart, and a [runbook](runbook.md) with alert
  conditions and failure-mode playbooks.
- **Portal eats its own cooking:** it deploys onto the platform it operates as an
  ordinary tenant ([platform.yaml](../platform.yaml)), with no model access and a
  budget of its own.

## Where to go next

- Try it locally: the [Quick Start](../README.md#quick-start) needs Docker, Go,
  Node and Task, and logs you in as an owner with one click.
- Run it on a kind hub with the watchers on: [in-cluster-on-kx.md](in-cluster-on-kx.md).
- Run it on a real EKS hub: [deploy-on-hub.md](deploy-on-hub.md).
- Understand the internals: [architecture.md](architecture.md).
