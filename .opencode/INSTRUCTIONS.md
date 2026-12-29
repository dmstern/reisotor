# OpenCode-Anweisungen (Reisotor)

Ergänzung zu [`AGENTS.md`](../AGENTS.md) ausschließlich für OpenCode-Sessions. Wird über `opencode.json` (`"instructions": [".opencode/INSTRUCTIONS.md"]`) geladen.

## Skills & Slash-Commands

Alle Skills unter `.agent/skills/` laufen in Antigravity und OpenCode (`.opencode/skills` verweist auf `.agent/skills`). `opencode.json` registriert folgende Slash-Commands (alternativ `@<skill-id>`):

- `/triage`, `/plan-execute`, `/pr-review`, `/review-polish`, `/release-audit`, `/release-notes-review`, `/ui-audit`, `/pr-screenshots`, `/view-refactor`.

Voraussetzung für GitHub-Skills (`pr-review`, `review-polish`, `release-audit`, `triage`, `view-refactor`, `pr-screenshots`): `gh` CLI muss im PATH verfügbar sein.

## Tool-Übersetzung (Antigravity → OpenCode)

| Antigravity                                                                   | OpenCode                                                                                                                                                                                              |
| :---------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoke_subagent(TypeName: "self", Workspace: "inherit")`                     | `subagent`-Tool mit `agent: "general"`; liefert sofort eine `sessionID` und das Ergebnis asynchron als `<background-result>` — strikt sequenziell, nächsten Subagenten erst nach dem Ergebnis starten |
| `define_subagent` / `invoke_subagent(TypeName: "code-fixer", Model: "flash")` | Custom-Agent [`code-fixer`](agents/code-fixer.md) über `subagent` mit `agent: "code-fixer"` starten                                                                                                   |
| `define_subagent` / `invoke_subagent(TypeName: "coder", Model: "flash")`      | Custom-Agent [`coder`](agents/coder.md) über `subagent` mit `agent: "coder"` starten                                                                                                                  |
| `send_message` an Subagent                                                    | `subagent`-Tool mit derselben `sessionID` fortsetzen                                                                                                                                                  |
| `ask_question`                                                                | `question`-Tool                                                                                                                                                                                       |
| `read_file` / `view_file`                                                     | `read` (Bilddateien bleiben tabu — nie per Read-Tool öffnen)                                                                                                                                          |
| `exit_plan_mode` (Auto-Modellwechsel)                                         | entfällt; manuell Modell wechseln oder Fix-/Coder-Subagent starten                                                                                                                                    |
| `run_command` als Hintergrund-Task                                            | Shell-Tool mit `background: true` (Turn beenden, Benachrichtigung bei Abschluss)                                                                                                                      |

## `coder`-Subagent in OpenCode

Der kanonische, harness-neutrale Body inkl. Modell-Mapping liegt in [`.agent/agents/coder.md`](../.agent/agents/coder.md). [`.opencode/agents/coder.md`](agents/coder.md) enthält denselben Body mit OpenCode-Frontmatter:

- `mode: subagent`
- `model: opencode-go/deepseek-v4.1-flash` (nur bei Workspace-Region `Global` verfügbar; sonst `opencode-go/claude-haiku-5-5` oder `opencode-go/kimi-k3.2-flash`)
- Aufruf über das `subagent`-Tool mit `agent: "coder"`.
