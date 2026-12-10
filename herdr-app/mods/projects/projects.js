// herdr-plus project templates: reading them and laying out their tabs.
// Shared by the projects picker and the sheet-tabs-plus "+" button.
import { run, exec, spaces, panes } from "herdr";

export const PROJECTS_DIR = "$HOME/.config/herdr/plugins/config/cloudmanic.herdr-plus/projects";
const RECORD = "\u001e";
const LIST_SCRIPT = `printf '%s\\n' "$HOME"; for f in "${PROJECTS_DIR}"/*.toml; do [ -f "$f" ] && printf '${RECORD}%s\\n' "$f" && cat "$f"; done`;

function parseValue(text) {
  const quoted = text.match(/^"((?:[^"\\]|\\.)*)"/);
  if (quoted) return JSON.parse(`"${quoted[1]}"`);
  const bare = text.replace(/\s+#.*$/, "").trim();
  if (bare === "true" || bare === "false") return bare === "true";
  const number = Number(bare);
  return Number.isNaN(number) ? bare : number;
}

function parseToml(text) {
  const root = {};
  let current = root;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const table = line.match(/^\[\[([\w.-]+)\]\]/);
    if (table) {
      const path = table[1].split(".");
      let parent = root;
      for (const segment of path.slice(0, -1)) {
        const value = parent[segment];
        parent = Array.isArray(value) ? value[value.length - 1] : value ?? (parent[segment] = {});
      }
      const key = path[path.length - 1];
      current = {};
      (parent[key] ??= []).push(current);
      continue;
    }
    const pair = line.match(/^([\w-]+)\s*=\s*(.+)$/);
    if (pair) current[pair[1]] = parseValue(pair[2]);
  }
  return root;
}

function parseProjects(stdout) {
  const [head, ...records] = stdout.split(RECORD);
  const home = head.trim();
  return records
    .map((record) => {
      const newline = record.indexOf("\n");
      const file = record.slice(0, newline);
      const project = parseToml(record.slice(newline + 1));
      project.name ??= file.split("/").pop().replace(/\.toml$/, "");
      project.folder = (project.working_dir ?? "").replace(/^~(?=\/|$)/, home);
      return project;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadProjects() {
  const result = await exec("sh", ["-c", LIST_SCRIPT]);
  return parseProjects(result.stdout);
}

function argvOf(pane) {
  const command = (pane.command ?? "").trim();
  return command ? command.split(/\s+/) : undefined;
}

function defined(args) {
  return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined && value !== ""));
}

async function waitFor(cx, find, what) {
  for (let elapsed = 0; elapsed < 5000; elapsed += 50) {
    const found = find();
    if (found) return found;
    await cx.sleep(50);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function tabPanes(tabId) {
  return panes().filter((p) => p.tab === tabId);
}

function tabsOf(project) {
  return project.tabs?.length ? project.tabs : [{ panes: [{}] }];
}

async function newSpace(project, head, cx) {
  const before = new Set(spaces().map((s) => s.id));
  run("space.new", defined({ name: project.name, folder: project.folder, argv: argvOf(head), focus: false }));
  const space = await waitFor(cx, () => spaces().find((s) => !before.has(s.id) && s.tabs.length), "the new space");
  return space.tabs[0].id;
}

async function newTab(spaceId, project, head, cx) {
  const before = new Set(spaces().find((s) => s.id === spaceId).tabs.map((t) => t.id));
  run("tab.new", defined({ space: spaceId, folder: project.folder, argv: argvOf(head), focus: false }));
  const tab = await waitFor(cx, () => spaces().find((s) => s.id === spaceId)?.tabs.find((t) => !before.has(t.id)), "the new tab");
  return tab.id;
}

function label(pane, spec) {
  if (spec.label) run("pane.rename", { pane: pane.pane, name: spec.label });
}

// Lays out one project tab: in spaceId, or in a new space for the project when
// spaceId is null. Resolves with the tab, its space and its first pane.
async function buildTab(project, tab, spaceId, cx) {
  const specs = tab.panes?.length ? tab.panes : [{}];
  const tabId = spaceId ? await newTab(spaceId, project, specs[0], cx) : await newSpace(project, specs[0], cx);
  spaceId ??= spaces().find((s) => s.tabs.some((t) => t.id === tabId)).id;
  if (tab.name) run("tab.rename", { id: tabId, name: tab.name });
  let previous = await waitFor(cx, () => tabPanes(tabId)[0], "the first pane");
  const first = previous.pane;
  label(previous, specs[0]);
  for (const spec of specs.slice(1)) {
    const before = new Set(tabPanes(tabId).map((p) => p.pane));
    run("pane.split", defined({ direction: spec.split === "down" ? "down" : "right", pane: previous.pane, argv: argvOf(spec) }));
    previous = await waitFor(cx, () => tabPanes(tabId).find((p) => !before.has(p.pane)), "a split pane");
    label(previous, spec);
  }
  return { tabId, spaceId, first };
}

// Shows the project's space, creating it with every tab when it isn't open.
export async function openProject(project, cx) {
  const existing = spaces().find((s) => s.named && s.name === project.name);
  if (existing) {
    run("space.select", { id: existing.id });
    return;
  }
  let spaceId = null;
  let focusPane = null;
  for (const tab of tabsOf(project)) {
    const built = await buildTab(project, tab, spaceId, cx);
    spaceId = built.spaceId;
    focusPane ??= built.first;
  }
  run("space.select", { id: spaceId });
  const firstTab = spaces().find((s) => s.id === spaceId)?.tabs[0];
  if (firstTab) run("tab.select", { id: firstTab.id });
  if (focusPane) run("pane.focus", { pane: focusPane });
}

// The project a space was opened from (herdr names it after the project).
export function projectFor(space, projects) {
  return space?.named ? projects.find((p) => p.name === space.name) ?? null : null;
}

// Adds another copy of one of the project's tabs to space: the template tab
// named like the space's current tab, else the project's first tab.
export async function addProjectTab(project, space, cx) {
  const tabs = tabsOf(project);
  const current = space.tabs.find((t) => t.active);
  const tab = tabs.find((t) => t.name && current?.named && t.name === current.name) ?? tabs[0];
  const built = await buildTab(project, tab, space.id, cx);
  run("tab.select", { id: built.tabId });
  run("pane.focus", { pane: built.first });
}
