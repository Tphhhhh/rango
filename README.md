# rango

**A shared workspace for teams that code with AI agents (Claude Code, Codex).**

Everyone keeps their own agent and their own account. rango lets each agent know
what the rest of the team is doing. When someone changes a file the whole team
depends on, such as an API schema or a data format, every other agent hears about
it on its next prompt, before anything is pushed.

## What you get

- **An app to work with your agents.** Paste a GitHub link to open a repo. Then
  start Claude Code or Codex sessions and approve risky commands with one click.
  It also has worktrees, a terminal, and a Git panel (pull, push, PR + merge).
- **A team view.** See who is working on what, which shared files changed (with
  the diff), and a brief the whole team can edit.
- **Team context for your agents.** Claude Code gets it through hooks, and both
  agents can query it through an MCP server.
- **No cloud, no API key.** A small hub runs on one teammate's computer. rango uses
  the `claude` and `codex` commands you are already signed in to.

## Requirements

- macOS, Linux, or Windows with WSL
- Node.js 22.18 or later. Without it, use the second line of the quick start, which installs it.
- Chrome or Edge for the app window. Any browser works with `rango open`.

Nothing else to install beforehand. When the app starts, rango checks the rest
and, after one question, installs what is missing. That is git and python3 (for
the built-in terminal), Claude Code (or Codex, if you already use it) and GitHub
CLI, each signed in to your account. `npx rango-app setup` checks again.

## Quick start

```bash
npx rango-app app
```

No Node.js on this computer? This line installs it in your folder, then does the same:

```bash
curl -fsSL https://cdn.jsdelivr.net/npm/rango-app/scripts/rango.sh | sh
```

1. **Open a repo.** Paste a GitHub link, which is cloned into `~/rango`, or pick a
   folder on your computer.
2. **Start a session.** Pick Claude Code or Codex and type what you want done.

To add rango to your desktop or app launcher, run:

```bash
npx rango-app app --shortcut
```

The app switches between light and dark mode, and between English and French
(the buttons at the top).

## Work as a team

1. **Create the team.** Open the team repo in the app (it must be on GitHub). Go to
   the **Team** tab and click **Create team**. Your computer now hosts the team,
   so keep the app open.
2. **Invite people.** Type a teammate's GitHub username and click **Invite**. Send
   them the line it gives you.
3. **They paste the line in a terminal.** It installs what is missing (Node.js,
   git, Claude Code, GitHub CLI), connects GitHub, clones the repo, shows what will
   be shared, and asks for their consent.

**Teammate on another network?** Tick **From anywhere** before inviting. The
invitation then goes through [Tailscale Funnel](https://tailscale.com/kb/1223/funnel).
Only the host needs Tailscale.

**Declare your shared files (optional).** In the repo, run `rango init` to pick
the files the team depends on. Then commit `.harness/contracts`. rango calls these
files *contracts*. When one changes, every agent is told.

**Hosting from Windows (WSL) for teammates on the same Wi-Fi?** WSL must use
mirrored networking. To turn it on, add `networkingMode=mirrored` under `[wsl2]`
in `%UserProfile%\.wslconfig`, then run `wsl --shutdown`. The app tells you when
this is missing. If Windows blocks your teammates, it shows a button to allow
network access.

## What is shared

- **Shared with your team:** your GitHub username, and the title of each session
  (the first line of its first message, with secrets masked). Also shared: the
  branch, the changed files, the commits, and the diffs of contract files.
- **Never shared:** the rest of your messages, transcripts, `.env` files, and keys.
- **Secrets are removed on your computer** before anything is sent: API keys,
  tokens, and private keys.
- **Only sessions you start from the rango app are shared.** Claude Code or Codex
  used elsewhere stays private.

## Commands

`hm` is a short alias for `rango`.

| Command | What it does |
| --- | --- |
| `rango app` | Open the app in its own window |
| `rango setup` | Check the tools rango needs and install what is missing |
| `rango open` | Open the app in a browser tab (`--demo` adds a made-up team) |
| `rango status` | Show what the team is doing |
| `rango doctor` | Check what is broken on this computer |
| `rango card preview` | Show exactly what would leave this computer |
| `rango pause` / `rango resume` | Stop or restart sharing |
| `rango member list` / `rango member revoke <name>` | List or remove teammates |
| `rango uninstall` | Remove rango from this repo |

You can also run a team from the terminal, without the app:

```bash
npx rango-app hub --team my-team    # start the hub; it prints your own join line
npx rango-app join hm1.…            # run in the team repo with that line
rango init                          # pick the contract files
rango invite alex                   # print a single-use line for a teammate
rango invite alex --via funnel      # same, for a teammate on another network
```

## Run rango on a server, with the Claude app

On a computer that stays on (a home server, a VPS), rango can run as a service and
share its Claude conversations with the Claude app on your phone and in Claude Desktop,
through [Remote Control](https://code.claude.com/docs/en/remote-control). Off by
default: a rango on a laptop works as before.

```bash
rango open --serve --port 7490 --host myserver.tailnet.ts.net --remote-control
tailscale serve --bg 7490   # HTTPS on your tailnet only; run it as the Tailscale operator
```

Then open `https://myserver.tailnet.ts.net/?t=<key>` once. The full link, with its
key, is in `~/.local/state/rango/app/server.json`. The app installs under its own
name, for example "rango · myserver".

- **Phone button.** It hands a conversation over to the Claude app. rango stops its
  own Claude process and resumes the conversation with
  `claude --resume <id> --remote-control` in a tmux session. What is said in the app
  shows up in rango as it happens. Write in rango and the conversation comes back
  here, as soon as Claude is not answering in the app.
- **After each answer.** The conversation goes to the app by itself 20 seconds after
  each answer in rango (`HM_REMOTE_AFTER_SEC`, default 20; a negative value turns
  this off). The app keeps the same entry for it each time. Reply in rango within
  those 20 seconds and the same Claude process answers.
- **When you leave.** After 5 minutes with no rango page in view, the most recent
  conversations go to the app by themselves (`HM_REMOTE_AWAY_MIN`, default 5; `0`
  turns this off), each from the last 12 hours.
- **At most 3 at once** in the app (`HM_REMOTE_MAX`), since each one is a Claude
  Code process of 150 to 250 MB. When another one needs a place, the one rango sent
  there longest ago gives up its place and stays in the app's list as offline, with
  its history. One sent with the Phone button keeps its place.
- **Conversations started from the app.** These come from a `claude remote-control`
  server running in a project folder. They show up in rango, live. Write in one and
  it goes on in rango as a copy (Claude's `--fork-session`). The app keeps the
  original, and the copy appears there as a separate conversation after the answer.
- **Needs** tmux, and Remote Control on your Claude account (a Pro, Max, Team or
  Enterprise plan; not an API key).

As a systemd user service (`~/.config/systemd/user/rango.service`):

```ini
[Service]
Environment=HM_REMOTE_CONTROL=1
Environment=HM_UI_HOSTS=myserver.tailnet.ts.net
Environment=HM_SUPERVISED=1
ExecStart=%h/rango/bin/hm open --serve --port 7490
# Only rango stops: conversations handed over to the Claude app keep running.
KillMode=process
Restart=always

[Install]
WantedBy=default.target
```

With `HM_SUPERVISED=1`, the app's Update button leaves the restart to systemd.

## Development

```bash
npm install
npm test             # unit and end-to-end tests
npm run typecheck
npm run build        # bundles dist/hm.js, which is what npm publishes
npm install -g .     # use rango from this checkout
rango hub --dev      # plain HTTP hub on 127.0.0.1:7480, for local tries
```

The tests never touch your real Claude Code or Codex settings. Each simulated
teammate gets its own home and config folders.

The website is in `site/`: plain HTML, CSS and JavaScript, with no build step.
To look at it, run `python3 -m http.server --directory site` and open
http://localhost:8000. It is online at https://getrango.pages.dev; to publish a
new version, run `npx wrangler pages deploy site --project-name getrango --branch main`.

The site's address is written in four files in `site/`, which are `index.html`
(canonical link, share picture and structured data), `robots.txt`, `sitemap.xml` and `llms.txt`.
Change all four if the site moves. When the text of the page changes, update the
date in `sitemap.xml` and the matching facts in `llms.txt`. `og.png` is the picture
shown when the page is shared; it repeats the headline and the command, so remake it
if one of them changes.

## License

[MIT](LICENSE). rango was previously called harness-multi (npm package
`harness-multi`, command `hm`).
