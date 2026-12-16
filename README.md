# AndyV99's Claude Code plugins

A Claude Code plugin marketplace. Add it once, then install any plugin from it.

## Plugins

| Plugin | What it does |
| --- | --- |
| [steps](plugins/steps) | Keeps Claude's multi-step plan in a side panel: now, next, what needs you, and checkmarks on what's done. |
| [usage-limits](plugins/usage-limits) | Claude and Codex usage limits above the prompt: a bar per window and a countdown to its reset. |
| [status-line](plugins/status-line) | A status line with git, rtk tokens saved, a prompt-cache countdown, context runway in turns and the 5-hour limit's pace. |

## Install

At the prompt of a Claude Code terminal session:

```
/plugin marketplace add AndyV99/claude-plugins
/plugin install steps@andyv99
/plugin install usage-limits@andyv99
/plugin install status-line@andyv99
```

From a shell:

```
claude plugin marketplace add AndyV99/claude-plugins
claude plugin install steps@andyv99
claude plugin install usage-limits@andyv99
claude plugin install status-line@andyv99
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `AndyV99/claude-plugins`, then Add plugin.

## Adding a plugin

Put it in `plugins/<name>/` with its own `.claude-plugin/plugin.json`, and add an entry to `.claude-plugin/marketplace.json`.
