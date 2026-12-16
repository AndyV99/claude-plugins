# usage-limits

A Claude Code mod that puts your usage limits above the prompt: one line per provider, a bar for each window, the share used and a countdown to its reset.

```
Claude   5h ██████░░░░░░░░░░░░  34% 2h 10m     wk ██░░░░░░░░░░░░░░░░  12% 4d 3h
Codex    5h ██████░░░░░░░░░░░░  34% 1h 5m      wk █░░░░░░░░░░░░░░░░░   5% 6d 2h
```

- **Claude**: the 5-hour and weekly windows Claude Code reports, as of the last reply. Shown on a Claude subscription only.
- **Codex**: read from the newest Codex CLI session log of the past week (`~/.codex/sessions`, or `$CODEX_HOME/sessions`), as of your last Codex reply, re-read every minute. Hidden when there is no Codex log.
- Bars turn yellow at 75% and red at 90%. A window whose reset time has passed shows as empty until a new reading arrives.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-limits --marketplace AndyV99/claude-plugins
```

From a shell:

```
claude plugin install usage-limits --marketplace AndyV99/claude-plugins
```
