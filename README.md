# Dotfiles

To utilize this first install packages

`make & sudo make install`

Install tmux plugins
`<Ctrl-Space> + I`

# Windows
Be sure to set the following env var:
`export BROWSER=/usr/bin/wslview`

in the ~.env_file.


## Setup Instructions

1. Install a [Nerd Font](https://www.nerdfonts.com/)(Hack)
2. Install [Wezterm](https://wezterm.org/)
3. Install git
4. Clone the repo `git clone git@github.com:mlcamilli/dotfiles.git`
5. Run `make install`

## Language versions

Managed by [mise](https://mise.jdx.dev/). Global versions live in
`.config/mise/config.toml`, symlinked to `~/.config/mise/config.toml` by `make link`.

- `mise install` — install everything in the config
- `mise use -g node@24` — bump a global version (edits the symlinked config)
- `mise use node@24` — pin a version for the current project (writes `mise.toml`)

## herdr app

The [herdr](https://herdr.dev/) desktop app runs on Windows and talks to
herdr-core inside WSL. Everything for it is in `herdr-app/`.

### Setup

One-time, in WSL:

1. Turn on systemd: `systemd=true` under `[boot]` in `/etc/wsl.conf`, then
   `wsl --shutdown`.
2. `loginctl enable-linger $USER`
3. Create `~/.zshenv.local` (not tracked; `.zshenv` sources it):
   ```sh
   export HERDR_FEED_GH_ORG=...         # GitHub org for the PR panel (unset = every org)
   export HERDR_FEED_LINEAR_OP_REF=...  # 1Password ref for the Linear API key
   export UG_CLAUDE_PROVIDER=...        # gateway provider for claude()
   ```
4. For the Linear panel: install the 1Password CLI on Windows
   (`winget install AgileBits.1Password.CLI`) and turn on Settings →
   Developer → Integrate with 1Password CLI.

Then:

```
make link       # also links the herdr-plus projects that mods/projects reads
make herdr-app  # herdr-app-linux + herdr-app-windows
```

- `herdr-app-linux` links `herdr-core.service` and `mods/feed/herdr-feed`
  into place and enables the service.
- `herdr-app-windows` copies keys, mods, layouts and themes to
  `C:\Users\<you>\.config\herdr-app`. Pass `WIN_HOME=/mnt/c/Users/<name>` for
  a different Windows user.

### What's here

| Path | What it is |
|---|---|
| `keys.json` | default keys plus `ctrl-space` for the prefix popup |
| `mods/prefix` | tmux-style `C-Space` + key; `?` lists the keys |
| `mods/goto` | tab picker with vim modes (`C-Space w`) |
| `mods/projects` | opens herdr-plus projects (`C-Space ↑`) |
| `mods/copy` | vim copy mode (`C-Space v`) |
| `mods/reviewer` | diff review with comments sent to the agent (`C-Space r`); vendored, see its `UPSTREAM.md` |
| `mods/feed` | GitHub (`C-Space g`) and Linear (`C-Space L`) panels, fed by `herdr-feed` |
| `mods/sheet-tabs-plus` | sheet tabs where "+" adds a project tab |
| `layouts/main-reviewer.json` | the stock `main` layout with the reviewer panel, Dracula and Hack Nerd Font |
| `themes/dracula.json` | Dracula |
| `herdr-core.service` | systemd user unit that keeps herdr-core running |

### herdr-feed

- GitHub goes through `gh`'s own login.
- Linear: `herdr-feed unlock` (or `u` in the panel) reads the key from
  1Password once and keeps it in the kernel keyring for 12 hours.
  `herdr-feed lock` drops it early.
- Needs `gh` and `keyutils` (in `pkglist`).

### Notes

- Edit files here, then `make herdr-app-windows`; the app reloads mods live.
  The copy overwrites the Windows files, including panel sizes the app saved
  to `main-reviewer.json`. Changes made in the app's Settings aren't saved
  back here.
- herdr-core reads its environment from `.zshenv` and `~/.zshenv.local` when
  it starts. After changing either, run `systemctl --user restart herdr-core`;
  `hc server restart` keeps the old environment. Don't set `HC_SOCKET` or
  `XDG_RUNTIME_DIR`.
- After an app update, `keys.json` doesn't get new default shortcuts, and
  `main-reviewer.json` doesn't get changes to `main` (re-clone it with
  `herdr-app do layout.clone` and swap the `changes` block for `reviewer`).
  Re-diff `goto` against the shipped `picker` mod.
- Check a mod with
  `herdr-app.exe check 'C:\Users\<you>\.config\herdr-app\mods\<name>'`.
- Files derived from Herdr are listed in `THIRD-PARTY-NOTICES`
  (Apache-2.0, see `LICENSE-APACHE`).
