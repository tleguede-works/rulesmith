# Template · Delivery and Infrastructure

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: how the code reaches production — the CI/CD pipeline and its hardening,
container images, infrastructure as code, environments, configuration, release
and rollback.

Does not own: which checks the pipeline runs (`quality-gates.md`), secrets in
code (`security.md`), the build's dependency supply chain
(`dependency-security.md`), schema changes during a deploy
(`database-migrations.md`). It references them.

Detection: a `Dockerfile` or compose file, CI workflow files
(`.github/workflows`, `.gitlab-ci.yml`, `azure-pipelines.yml`, Jenkinsfile),
Terraform / OpenTofu / Pulumi / CloudFormation files, Kubernetes manifests or a
Helm chart.

Standards, verified December 2026:
- Docker build best practices: multi-stage builds; pin the base image version,
  to a digest; switch to a non-root `USER`; a `.dockerignore`.
- Kubernetes Pod Security Standards: Privileged, Baseline, Restricted; the
  Restricted profile requires containers to run as non-root.
- GitHub Actions security hardening: lock workflow dependencies with the
  workflow dependency lockfile where the repository adopts it, else pin
  third-party actions to a full-length commit SHA; the default `GITHUB_TOKEN`
  permission is read-only, raised per job; OIDC instead of long-lived cloud
  secrets.
- The Twelve-Factor App: store config in the environment.
-->

## Definition of Done

A change to the pipeline, an image or the infrastructure is done when **ALL**
of:

1. It is code in the repository and reviewed like code; nothing is changed by
   hand in a console.
2. The pipeline still runs every gate of `quality-gates.md`, in the same order.
3. An infrastructure change shows its plan (`{{terraform plan | the tool's
   preview}}`) in the PR before it is applied.
4. It can be rolled back (§Release and Rollback).

## Pipeline

- **Workflow dependencies are locked**: {{the workflow dependency lockfile |
  every third-party action pinned to a full commit SHA}}. A floating tag
  (`@v4`, `@main`) can change under the build.
- **The token is read-only by default** (`permissions: contents: read` at the
  top), and a job that needs more asks for it.
- **Cloud access uses OIDC federation**, not a long-lived key stored as a secret.
- **A workflow triggered by a fork never sees a secret**, and untrusted input
  (a PR title, a branch name) is never interpolated into a shell step.

## Container Images

- **Multi-stage build**: the final image holds the runtime and the built
  artefact only, no compiler, no package manager cache, no source.
- **The base image is pinned** (`{{image}}:{{version}}@sha256:…`) and updated by
  {{Dependabot | Renovate}}.
- **The process runs as a non-root `USER`**, with a read-only root filesystem
  where the runtime allows it.
- **A `.dockerignore` excludes** `.git`, `.env*`, local build output and test
  data. No secret is passed as a build argument or copied into a layer.

## Infrastructure as Code

- **Every resource is declared in `{{IaC tool}}`** under `{{infra path}}`, with
  remote, locked state. Drift found in an environment is brought back into the
  code, not left.
- **Workloads meet the {{Restricted | Baseline}} Pod Security Standard**:
  non-root, no privilege escalation, no host namespaces, resource requests and
  limits set.

## Environments and Configuration

- **Configuration comes from the environment**, read and validated once at
  startup (`{{config module}}`); a missing required value stops the start.
- **The same artefact is promoted** from {{staging}} to production; only the
  configuration differs. Nothing is rebuilt per environment.
- **`.env.example` lists every variable** with a fake value; a real `.env` is
  never committed.

## Release and Rollback

- **A deploy is reversible in one step**: {{redeploy the previous image tag |
  blue-green switch | helm rollback}}, and the step is written in the runbook.
- **A deploy that includes a schema change follows `database-migrations.md`
  §Changes Without Downtime**, so the previous version still runs after it.
- **Production deploys are triggered by the pipeline**, never from a laptop.

## Banned Patterns

- `latest` as a base image or a deployed tag.
- A secret in a workflow file, a Dockerfile, or a build argument.
- `permissions: write-all`.
- `curl … | sh` in a build step.

## When Blocked

- **The target platform is unknown** → ask the owner; record it as a decision.
- **An action cannot be pinned or locked** → vendor it or replace it; never
  leave it floating.
