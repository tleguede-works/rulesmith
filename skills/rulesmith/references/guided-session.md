# Guided session

The procedure in `SKILL.md` says what the agent does. This file says how the owner is
taken along. The owner may never have heard of Rulesmith. They typed `/rulesmith`,
"rulesmith", or "help me set up rules", and that is all they will type. The failure it
prevents: an agent that runs the whole procedure in silence, then hands back a wall of
output, three terminal commands and nine questions that nobody explained.

**It applies whenever an owner is in the session.** That includes a skill loaded with no
instruction, or with plain words instead of a command. It does not apply to a run nobody
watches, such as CI or a headless call: there the procedure runs as written, and each
question goes to `rulesmith ask` without waiting.

The guidance never changes the procedure: same steps, same order, same audit. It adds
four moves around them.

## 1. Situate, before any command the owner did not ask for

Run `rulesmith status --json` and read `data.journey`. Then tell the owner the following, in
six lines at most. Speak the language the owner writes in, or the project language when they
have written nothing. The rule files stay in the project language.

1. What Rulesmith does here, in one sentence. For example: "It writes the rules the
   coding agents follow in this project, and checks every commit against them."
2. The situation, from `journey.situation` and `journey.why`: a new project or an
   existing one, and what that means for the rules.
3. The path: the steps of `journey.steps`, the done ones marked. Name the ones that are
   theirs (`who: owner`): two commands in their terminal and a few questions.
4. What you start with now.

Never open with a list of commands, a template name or a domain name. A person who does
not know the tool reads those as noise.

## 2. Settle the goal, once, before drafting

**New project:** the goal is implied. Ask only what the code cannot show yet: the stack,
when no manifest names it, and the structure choices that
[stack detection](stack-detection.md) marks as decided.

While the stack question is open, draft only what does not depend on it: the core tier
and the domains the README or the owner's words name. The stack's overlay, its commands
and its tools wait for the answer. A rule written for a stack nobody chose is a guess (R4),
and the first real line of code contradicts it.

**Existing project:** ask one question. Ask it with the tool's question tool when the
session has one, with the recommended option first:

| Option | What it means | Protocol |
|---|---|---|
| **Rules for new code** (recommended) | The existing code stays as it is. Every new commit follows the rules and cannot make a measured gate worse. | [Existing project](existing-project-protocol.md) Option 1, Preserve. The rules record that the existing code is out of scope. |
| **Rules and a plan for the old code** | The same, plus a staged plan to bring the existing code in line | Option 2, Migrate: `MIGRATION.md` with its stages |
| **Clean up now** | Offered only when the `approve` step is done | §Clean-up below |

Record the question with
`rulesmith ask --domain workflow --text "<question>" --options "<a>|<b>" --recommended "<a>"`.
Record the reply word for word with `rulesmith answer`. The decision then shapes Step C of
the existing-project protocol, dimension by dimension.

## 3. Walk the steps with the owner

**Owner steps.** Give the command in a block of its own, with one sentence on why it is
theirs and not the agent's. Then keep working: an owner step never stops the drafting.

| Command | The sentence |
|---|---|
| `rulesmith init --confirm` | "These are the commands every commit will run. You confirm them, so no gate is one the agent picked for itself." |
| `rulesmith approve --by "<name>"` | "You sign off this version of the rules. From now on every commit is checked against it, and any change to a rule needs your approval again." |
| `rulesmith baseline --update` | "You record the new, better level, so it can never slide back." |

**Questions.**
- Put one round at a time, each question answerable in one line, with the recommended
  option first.
- Write each question (`rulesmith ask --text`, its options) in the language the owner writes
  in: the round is put to them word for word, and `approve` shows it to them again.
  Separate the options with `|`, and give the recommendation as one of them, written the
  same way.
- Use the tool's question tool when the session has one: `question` in OpenCode,
  `AskUserQuestion` in Claude Code. Otherwise use a numbered list.
- The owner replies **here, in their own words**. You record each reply. Never ask them to
  type `rulesmith answer`: the command is yours. Their own commands are only the ones in the
  table above.
- Record each reply word for word with `rulesmith answer <Qn> --answer "<reply>" --by "<name>"`.
- **Never answer a question yourself.** Leave it open in `rulesmith questions` when it gets
  no reply, when the question tool fails or is refused, or when the session turns out to be
  unattended. Drafting goes on around it, and the closing message lists it for the owner.
  `rulesmith answer` records only words the owner wrote. "recommended", or "owner to confirm
  at approve", is not a reply.

**Checkpoints.** After the scan, after the questions and once the audit passes, write
three plain lines: what was done, what was found, what comes next.

Explain each term the first time it appears:
- a **gate** is a command a commit must pass;
- the **baseline** is today's measured level, and new code cannot make it worse;
- a **path-scoped rule file** loads only when the agent works on the files it governs.

## 4. Close

Close when `rulesmith status` exits 0, or when only owner steps are left. Say:

- how many rule files were written, and which ones load only with their files;
- what the next commit goes through: the gates and the review;
- the owner step that is left, as in §3.

For an existing project whose `journey.cleanup` has items, say how many there are and
offer the clean-up. Do not start it unasked.

## The three situations

| | New project | Existing project: rules for new code | Existing project: clean-up |
|---|---|---|---|
| Signal | `journey.situation: new-project` | `existing-project`, `approve` not done | `existing-project`, `approve` done, `journey.cleanup` not empty |
| The scan says | Gates may be absent: say so, and propose the tools (baseline scan §What to do when a tool is missing) | A red gate is recorded debt. A new commit cannot make it worse (the ratchet). | The debt is listed in `journey.cleanup` |
| The owner answers | Stack and structure choices | The goal (§2), the git strategy, the structure choices | Which items, in which order |
| The rules | Targets the first code follows | Describe the code as it is (adoption), and say that the existing code is out of scope or under migration | Each finished migration row loses its coexistence rule |
| The owner runs | `init --confirm`, `approve` | `init --confirm`, `approve` | `baseline --update` after each stage; `approve` again when a rule changed |

## Clean-up

Bring the existing code in line with approved rules. **It needs an approved rule set:**
without one, there is nothing to clean up against. It is never mixed with feature work.

1. **Inventory.** Read `rulesmith status --json` → `data.journey.cleanup`: red gates,
   indicators past their limit or never measured, and open `MIGRATION.md` rows. Run
   `rulesmith quality` for today's numbers. Show the owner a short list. Size each item
   in files affected, with the effort scale of the existing-project protocol (small,
   medium, large).
2. **Plan.** Write or update `MIGRATION.md`, in the columns and stages of the
   existing-project protocol Option 2. Stop the bleeding first, and move the shared
   contracts before the leaves.
3. **Let the owner pick.** Ask one question: which items first. Recommend the smallest
   item that turns a red gate green.
4. **One item per commit.**
   - Fix the item and run the module's commands.
   - Stage the change and run `rulesmith check --staged`: the gates, then the review.
   - Commit it as `refactor(<scope>): …` or `fix(<scope>): …`.
   - A clean-up commit does not change behaviour. A test that had to change is named in
     the commit message.
5. **Lock the gain.** When `rulesmith baseline --check` reports `improved`, ask the owner
   to run `rulesmith baseline --update` (§3). Until then, the ratchet still holds the old
   level.
6. **Finish a migration row.**
   - Mark the row done in `MIGRATION.md`.
   - Delete the deprecated path and its coexistence rule: stage 4 of the protocol.
   - A rule file changed, so the owner approves again.
7. **Report** against the inventory: done, left, and why for each one left.
