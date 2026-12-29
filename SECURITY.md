# Security Policy

## Supported versions

Fixes go into the latest release only.

## Report a vulnerability

Do not open a public issue. Use the
[private report form](https://github.com/tleguede-works/rulesmith/security/advisories/new) with the
version, your operating system, the steps to reproduce and the effect. This is a project with one
maintainer: expect a first answer within two weeks.

## What counts

- A command run by Rulesmith that the owner did not configure or approve.
- A crafted repository, diff or rule file that makes the CLI write outside the project or leak data.
- A way for an agent to pass the gate or the guard **that the documentation does not already
  describe**.

The known limits of the gate and the guard are listed in [docs/limits.md](docs/limits.md). They are
design limits, not vulnerabilities; an idea to close one is welcome as a normal issue.
