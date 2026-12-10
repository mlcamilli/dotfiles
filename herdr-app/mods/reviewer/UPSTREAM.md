# reviewer — vendored copy

Copied once from https://github.com/vytasgavelis/herdr-reviewer at commit
`01e6d108a8fcc6aeaa07df5c068af59bdd642117` (v0.6.0, 2026-11-09). This folder
is the source of truth now; it never pulls from upstream. To take an upstream
change, diff it against this folder, audit it, and copy it in by hand.

## Audit (2026-12-04)

sha256 of the audited files, unchanged from upstream:

```
2893c8245718662a7e14ad0fd3d858a8415b0e247d567315e5da63c18a0c097c  ask.js
fdbe0a9c9ab65b44a0aa9986ac24a0ba785e84dd3169df4ebdbc97240eb53060  dialog.js
4efe69a638e1a0cd9b80bac5eb53da99730de2eca57994de20d67c6acf924ae5  highlight.js
ed87df4b140376f6e1b5e4f189f87701fb6ffd3d1ecf0cc16e0bbe8a6afdb80c  main.js
619e45c40e7a5daefc99e927bfbeb2096e4417584c5ca16dd495777f2b481ff5  palette.js
30896a6d69a6095b4b67bc1ea349d8272307141054d7e491ecadac01b1a3e015  mod.json
```

- Imports only `gpui-kit`, `gpui-base`, `herdr` and its own files. No
  `fetch`, URLs, sockets, `eval`, `new Function`, dynamic `import()` or
  `fs/promises`.
- Reads only the git repo of the focused pane (`git rev-parse
  --show-toplevel` from its folder, else the space's folder): `status`,
  `diff`, `log`, `show`, and files under that root. Read-only git calls pass
  `--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false`
  and diffs use `--no-ext-diff --no-textconv`, so repo config can't run
  programs. Commit refs starting with `-` are refused.
- Writes no files. Drafts, scope and the full-file toggle live in the app's
  shared state.
- Code leaves the panel only on Send / Ask: `hc send <agent> <text>` types
  the comments into an agent's input (asks before `--force` on a busy agent).
- Kept on purpose: the commit box (`git add -A` then `git commit -m`, which
  runs git hooks) and, when no agent is running in the space, starting the
  most-used installed agent in a new tab with the review as its task.

## Local changes

The hashes above are the upstream files as audited. Changes made here since:

- `mod.json`: `"focusable": true`, so `pane.go` (`C-Space h/l`) moves the
  keyboard into and out of the panel.
- `main.js`: handles the `"focus"` command by focusing its own handle, and
  publishes whether it holds the keyboard as shared `reviewer.keyboard`
  (polled every 150ms, written only on change). The `prefix` mod reads it so
  `C-Space z` maximizes the panel instead of zooming a terminal pane. On
  `"focus"` with no file open it opens the first changed file.
- `main.js`: reviewr-style keyboard review while the panel has the keyboard
  and no comment box is open (`navKey`): a line cursor (`j/k`, arrows,
  `ctrl-d/u`, `g/G`), `]`/`[` change blocks (crossing files), `f`/`F` files,
  `v` range select, `c` comment, `e`/`d` edit/delete the comment under the
  cursor, `s` submit, `o` full file, `Esc` clears the selection. `c`/`e` focus
  the comment box 30ms later so the key isn't typed into it. The cursor and
  selection are drawn with the same accent as a clicked target.
- `main.js`: `commentHeight` estimates word-wrapped lines (`wrappedLines`)
  with a 10% wider character, so a wrapping comment card no longer overlaps
  the next diff row.

- `main.js`: the comment box opens inline, right under the commented lines,
  instead of floating over the top-right of the diff (or docked under it on a
  narrow panel). A list row can't hold an input, so `rebuild` adds an empty
  `composer` spacer item sized by `boxHeight()` (fixed-height parts in `BOX`)
  and `render` draws the box over it from the list's scroll offset, polled
  every 30ms while the box is open. The edited comment's own card is hidden
  while the box replaces it.

- `main.js`: the open file is marked in the file list with an accent bar and
  bold name, and the list scrolls to keep it in view when `f`/`F`, `]`/`[`
  or another mod's open request switches files (`fileScroll`).
- `main.js`: `b` toggles the scope between the branch vs its base (the
  pull-request view) and the uncommitted changes.

`LICENSE` (MIT) and `THIRD-PARTY-NOTICES` (Apache-2.0 for the parts cloned
from Herdr's `changes` mod, ISC for the Lucide icons) must stay with the code.
