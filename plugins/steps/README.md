# steps

A Claude Code mod that keeps Claude's multi-step plan in a side panel, so you never scroll back to find it.

The panel shows:

- **Now**: the step Claude is working on
- **Next**: the step after it
- **Needs you**: steps only you can do (accounts, API keys, payments, DNS, decisions)
- **Plan**: every step, with ✓ done, ▶ in progress, ○ to do, and skipped steps struck through

Claude updates it through a `plan` tool and checks steps off as it goes. Guidance added to Claude's system prompt tells it when to plan and how to write the steps. The plan is saved per project folder (the one Claude was started in), so it comes back after a restart, and it is handed back to Claude after the conversation is compacted. Type `/steps` to open the panel. Panels opened automatically need a terminal at least 144 columns wide.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install steps --marketplace AndyV99/claude-plugins
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install steps --marketplace AndyV99/claude-plugins
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `AndyV99/claude-plugins`, then Add plugin.

## Develop

```
claude --plugin-dir plugins/steps     # run a session with this checkout loaded
claude plugin test plugins/steps       # run the tests
claude plugin validate plugins/steps   # check the manifest and hooks module
```
