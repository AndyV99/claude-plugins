# status-line

A Claude Code mod that replaces the status line under the prompt with one that tells you what to do next, not only where you are:

```
~/dev/app main ●3 ↑1 │ Opus 5.5 │ ⚡ rtk 19.6k saved │ cache 52m │ ctx 12% · ~14 turns left │ 5h 34% · on pace
```

- **Folder and git**: branch, `●` uncommitted files, `↑`/`↓` commits ahead of or behind the remote.
- **Model**: as `/model` shows it.
- **rtk**: tokens saved by [rtk](https://github.com/rtk-ai/rtk), when it is installed.
- **Prompt cache**: a live countdown until the cache goes cold, yellow near the end. Cold, it says how many tokens your next message re-sends, so you know whether to reply now.
- **Context runway**: how full the context is and about how many turns fit before compaction, from the average growth of your last turns. Yellow at 5 turns, red at 2.
- **5-hour limit**: the share used and whether it lasts until it resets at your rate so far (`on pace`, `out in ~40m`, `out · back in 2h`). The pace shows from 15 minutes into the window and 3% used, on a Claude subscription.

It draws in the terminal and takes the place of any `statusLine` command in your settings while installed.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install status-line --marketplace AndyV99/claude-plugins
```

From a shell:

```
claude plugin install status-line --marketplace AndyV99/claude-plugins
```
