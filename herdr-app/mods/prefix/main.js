import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, layout, shared, setShared } from "herdr";

const RESTORE_WIDTH = "review.restoreWidth";
const DEFAULT_PANEL_WIDTH = 368;
// Maximized: the terminals are hidden and the panel fills the sheet. Hidden
// terminals keep their size; squeezing them (an older weight-1000 maximize)
// resized them to ~2 columns and agents redrew their history that narrow.
const LEGACY_MAX_WIDTH = 10000;

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function savedWidth() {
  const width = Number(shared(RESTORE_WIDTH));
  return width > 0 && width < LEGACY_MAX_WIDTH ? width : DEFAULT_PANEL_WIDTH;
}

function isMaximized(panel) {
  return !!findNode(layout(), "main")?.hidden || panel?.size?.weight != null || (panel?.size?.px ?? 0) >= LEGACY_MAX_WIDTH;
}

function restorePanel() {
  run("layout.show", { id: "main" });
  run("layout.resize", { id: "panel", px: savedWidth() });
}

function maximizePanel(panel) {
  const width = panel.size?.px;
  if (width > 0 && width < LEGACY_MAX_WIDTH) setShared(RESTORE_WIDTH, width);
  run("layout.resize", { id: "panel", weight: 1 });
  run("layout.hide", { id: "main" });
}

// Main hidden with the panel hidden too leaves an empty sheet.
function showHiddenMain() {
  const root = layout();
  if (findNode(root, "main")?.hidden && findNode(root, "panel")?.hidden) run("layout.show", { id: "main" });
}

function toggleReview() {
  const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
  if (!panel || !body) return;
  if (!panel.hidden && body.active === "changes") {
    if (isMaximized(panel)) restorePanel();
    run("layout.hide", { id: "panel" });
    return;
  }
  run("layout.select", { stack: "panel-body", child: "changes" });
  run("layout.show", { id: "panel" });
}

// prefix g / L: the feed mod's GitHub and Linear blocks in the same panel
// stack. The feed copy takes the keyboard when it sees its name in FEED_FOCUS.
const FEED_FOCUS = "feed.focus";
function toggleFeed(child) {
  const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
  if (!panel || !body || !findNode(root, child)) return;
  if (!panel.hidden && body.active === child) {
    if (isMaximized(panel)) restorePanel();
    run("layout.hide", { id: "panel" });
    return;
  }
  run("layout.select", { stack: "panel-body", child });
  run("layout.show", { id: "panel" });
  setShared(FEED_FOCUS, child);
}

function zoom(prefix) {
  const panel = findNode(layout(), "panel");
  if (!prefix.fromReviewer || !panel || panel.hidden) {
    run("pane.zoom", {});
    return;
  }
  if (isMaximized(panel)) restorePanel();
  else maximizePanel(panel);
}

const BINDINGS = {
  h: ["pane.go", { direction: "left" }],
  j: ["pane.go", { direction: "down" }],
  k: ["pane.go", { direction: "up" }],
  l: ["pane.go", { direction: "right" }],
  "|": ["pane.split", { direction: "right" }],
  "-": ["pane.split", { direction: "down" }],
  x: ["tab.close", {}],
  X: ["pane.close", {}],
  c: ["tab.new", {}],
  n: ["tab.next", {}],
  p: ["tab.prev", {}],
  z: zoom,
  w: ["mod.open", { name: "goto" }],
  v: ["mod.open", { name: "copy" }],
  up: ["mod.open", { name: "projects" }],
  r: toggleReview,
  g: () => toggleFeed("github"),
  L: () => toggleFeed("linear"),
  "?": ["app.help", {}],
};

export default class Prefix extends View {
  init(_props, cx) {
    showHiddenMain();
    // z maximizes the panel instead of zooming a pane when a panel mod has the keyboard.
    this.fromReviewer = ["reviewer.keyboard", "feed.keyboard.github", "feed.keyboard.linear"].some((k) => shared(k) === true);
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(50, () => this.handle.focus());
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  press(e, cx) {
    cx.stop_propagation();
    if (["shift", "control", "alt", "platform", "function"].includes(e.key)) return;
    const binding = BINDINGS[e.key_char ?? e.key];
    this.dismiss();
    if (typeof binding === "function") binding(this);
    else if (binding) run(binding[0], binding[1]);
  }

  render() {
    const t = theme();
    return h_flex()
      .id("prefix")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.press(e, cx))
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.popover)
      .text_size(12)
      .child(div().text_color(t.accent).font_semibold().child("C-Space"))
      .child(div().text_color(t.dim).child("h j k l  | -  c n p  x X  z  v  w  r g L  ↑  ?"));
  }
}
