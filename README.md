# AndyV99's Claude Code plugins

A Claude Code plugin marketplace. Add it once, then install any plugin from it.

## Plugins

| Plugin | What it does |
| --- | --- |
| [steps](plugins/steps) | Keeps Claude's multi-step plan in a side panel: now, next, what needs you, and checkmarks on what's done. |

## Install

At the prompt of a Claude Code terminal session:

```
/plugin marketplace add AndyV99/claude-plugins
/plugin install steps@andyv99
```

From a shell:

```
claude plugin marketplace add AndyV99/claude-plugins
claude plugin install steps@andyv99
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `AndyV99/claude-plugins`, then Add plugin.

## Adding a plugin

Put it in `plugins/<name>/` with its own `.claude-plugin/plugin.json`, and add an entry to `.claude-plugin/marketplace.json`.
