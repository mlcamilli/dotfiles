// Shared by the feed views: running herdr-feed, worktree spaces, small formatters.

import { exec, notify, openOverlay } from "herdr";

// Runs ~/.local/bin/herdr-feed in WSL (exec without `on` is this computer's
// shell, the same way the projects mod runs `sh -c`) and parses its JSON.
// Arguments go through "$@", never into the shell string.
export async function feed(args, timeout = 60_000) {
  let r;
  try {
    r = await exec("sh", ["-c", 'exec "$HOME/.local/bin/herdr-feed" "$@"', "herdr-feed", ...args], { timeout });
  } catch (e) {
    return { ok: false, error: String(e) };
  }
  try {
    return JSON.parse(r.stdout);
  } catch {
    const msg = (r.stderr || r.stdout || "").trim().split("\n")[0];
    return { ok: false, error: msg || `herdr-feed exited ${r.code}` };
  }
}

let projectsCache = null;

// herdr-plus projects: [{ name, folder, repo: "owner/name" | null }].
export async function projects() {
  if (projectsCache) return projectsCache;
  const r = await feed(["projects"]);
  if (!r.ok) throw new Error(r.error);
  projectsCache = r.projects;
  return projectsCache;
}

// Makes the branch exist locally (tracking origin, or a fork PR's head), then
// lets Herdr's shipped worktree dialog check it out as a new space.
export async function openWorktree(folder, branch, pr) {
  const r = await feed(["prep-branch", folder, branch, ...(pr ? ["--pr", String(pr)] : [])], 180_000);
  if (!r.ok) {
    notify({ title: "Worktree", body: r.error, level: "error" });
    return;
  }
  openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260, props: { folder, machine: null, branch } });
}

export function ago(iso) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (86400 * 30))}mo`;
}

export function storeGet(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function storeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
