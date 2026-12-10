// Linear view: issues assigned to you from `herdr-feed linear`, which reads
// the key from the kernel keyring (cached there by `herdr-feed unlock`).
// Read-only: Enter opens the issue, w makes a worktree space on its branch,
// y / Y copy the identifier / branch name.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { notify } from "herdr";
import { ago, projects, openWorktree, storeGet, storeSet } from "./lib.js";

const GROUP = "feed.linear.group"; // true: grouped by project, false: flat by recency
const REPO_FOR = "feed.linear.repoFor"; // Linear project name -> herdr-plus project name
const PRIORITY = { 1: "ansi1", 2: "ansi3", 3: "ansi4", 4: "dim" };
const NO_PROJECT = "No project";

// Set priorities first (1 urgent .. 4 low), then most recently updated.
const byPriority = (a, b) => (a.priority || 9) - (b.priority || 9) || Date.parse(b.updated) - Date.parse(a.updated);
const byRecent = (a, b) => Date.parse(b.updated) - Date.parse(a.updated);

function list(data, s) {
  const m = data.modes ?? {};
  if (s.mode === "next") return [...(m.next ?? []), ...(s.backlog ? (m.backlog ?? []) : [])];
  return m[s.mode] ?? [];
}

export default {
  title: "Linear",
  modes: [["now", "Now"], ["flight", "In flight"], ["next", "Up next"]],
  state: { backlog: false, group: storeGet(GROUP, true) },
  locks: true,

  args: () => ["linear"],

  subtitle(s) {
    const parts = [s.group ? "by project" : "by recency"];
    if (s.mode === "next") parts.push(s.backlog ? "incl. backlog" : "todo only");
    return parts.join(" · ");
  },

  keys: {
    b: (s) => ((s.backlog = !s.backlog), "render"),
    s: (s) => ((s.group = !s.group), storeSet(GROUP, s.group), "render"),
  },

  hints: "1-3 mode · s group · b backlog · ⏎ open · w worktree · y id · Y branch · u unlock",

  empty: {
    now: "Nothing In Progress",
    flight: "Nothing in review",
    next: "Nothing to do next",
  },

  count: (data, s, mode) => list(data, { ...s, mode }).length,

  rows(data, s, { match, folded }) {
    const items = list(data, s).filter(match);
    if (!s.group) return [...items].sort(byRecent).map((i) => ({ kind: "item", key: i.id, item: i }));
    const groups = new Map();
    for (const i of items) {
      const name = i.project ?? NO_PROJECT;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(i);
    }
    const names = [...groups.keys()].sort((a, b) => (a === NO_PROJECT) - (b === NO_PROJECT) || a.localeCompare(b));
    const out = [];
    for (const name of names) {
      const key = `h:${name}`;
      const isFolded = folded.has(key) && !s.filter;
      out.push({ kind: "head", key, label: name, count: groups.get(name).length, folded: isFolded });
      if (!isFolded) for (const i of groups.get(name).sort(byPriority)) out.push({ kind: "item", key: i.id, item: i });
    }
    return out;
  },

  text: (i) => `${i.id} ${i.title} ${i.project ?? ""} ${i.status} ${i.branch ?? ""}`,

  render(t, i, s) {
    return v_flex()
      .flex_1()
      .min_w(0)
      .gap(2)
      .child(
        h_flex()
          .gap(6)
          .min_w(0)
          .child(div().flex_none().text_size(11).text_color(t.dim).child(i.id))
          .child(div().truncate().text_color(t.foreground).child(i.title)),
      )
      .child(
        h_flex()
          .gap(6)
          .text_size(11)
          .text_color(t.dim)
          .when(!s.group && !!i.project, (el) => el.child(div().truncate().child(i.project)))
          .when(s.mode !== "now", (el) => el.child(div().text_color(i.type === "backlog" ? t.dim : t.muted).child(i.status)))
          .when(!!i.priorityLabel, (el) => el.child(div().text_color(t[PRIORITY[i.priority]] ?? t.dim).child(i.priorityLabel)))
          .when(!!i.pr, (el) => el.child(div().text_color(t.accent).child(i.pr.label)))
          .when(!!i.due, (el) => el.child(div().child(`due ${i.due}`)))
          .child(div().flex_1())
          .child(div().flex_none().child(ago(i.updated))),
      );
  },

  url: (i) => i.url,
  copy: (i) => [i.id, `Copied ${i.id}`],
  copyAlt: (i) => (i.branch ? [i.branch, "Copied branch"] : null),

  // An issue isn't tied to a repo: pick a herdr-plus project, remembered per Linear project.
  async worktree(i, host) {
    if (!i.branch) {
      notify({ title: "Worktree", body: `${i.id} has no branch name.`, level: "warning" });
      return;
    }
    let all;
    try {
      all = await projects();
    } catch (e) {
      notify({ title: "Worktree", body: String(e.message ?? e), level: "error" });
      return;
    }
    const remembered = storeGet(REPO_FOR, {})[i.project ?? NO_PROJECT];
    host.pick(`Repo for ${i.id}`, all, remembered, (p) => {
      storeSet(REPO_FOR, { ...storeGet(REPO_FOR, {}), [i.project ?? NO_PROJECT]: p.name });
      openWorktree(p.folder, i.branch);
    });
  },
};
