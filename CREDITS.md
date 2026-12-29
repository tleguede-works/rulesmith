# Credits

Rulesmith was created by LEGUEDE Komlagan Thibaut Legrand.

## Where it comes from

*Project Rule Architect*, a skill published on skills.sh, became *Forge Rules*, the
`forge-rules` skill of Forge. Rulesmith was extracted from it (see
[ADR-0001](docs/adr/0001-purpose.md)). All three are by the same author.

## Conventions and standards it builds on

The templates are written for Rulesmith and cite their sources; their generator notes, under
[`skills/rulesmith/templates/`](skills/rulesmith/templates/), list what each one was checked
against. Thank you to the people who write and maintain these:

| Area | Source |
|---|---|
| Command-line design | [Command Line Interface Guidelines](https://clig.dev) by Aanand Prasad, Ben Firshman, Carl Tashian and Eva Parish (CC BY-SA 4.0), [NO_COLOR](https://no-color.org) |
| Agent instruction files | [AGENTS.md](https://agents.md) |
| Commits, versions, changelog | [Conventional Commits](https://www.conventionalcommits.org), [Semantic Versioning](https://semver.org), [Keep a Changelog](https://keepachangelog.com) |
| Code review | [Google Engineering Practices](https://google.github.io/eng-practices/), [Conventional Comments](https://conventionalcomments.org) |
| Security | [OWASP](https://owasp.org) (ASVS, Top 10, Top 10 for LLM Applications) |
| Accessibility | [WCAG](https://www.w3.org/TR/WCAG22/) (W3C) |
| HTTP and APIs | [IETF RFCs](https://www.rfc-editor.org) (9110, 9457, 9700), [OpenAPI](https://www.openapis.org) |
| Architecture and documentation | [MADR](https://adr.github.io/madr/), [C4](https://c4model.com), [arc42](https://arc42.org), [Diátaxis](https://diataxis.fr) |

Each technology overlay also rests on the documentation of the framework it covers. Naming a
project here does not mean it endorses Rulesmith.

## Third-party material in this repository

- [`scripts/audit_cli.py`](scripts/audit_cli.py), used in CI, comes from the `cli-design` skill,
  which adapts the Command Line Interface Guidelines. It is **not** covered by the Apache
  License: it is shared under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It is not part of the
  published package.
