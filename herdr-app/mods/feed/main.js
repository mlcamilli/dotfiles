// Feed: the GitHub and Linear panels. Two blocks in main-reviewer's right
// panel stack ("github", "linear") run this mod with props { view }; the
// block id equals the view name. prefix g / L toggle them (prefix mod).
//
// Data comes from ~/.local/bin/herdr-feed as JSON. No token reaches this
// code, and fetched data stays in memory (localStorage only holds layout
// preferences). Fetches only while shown: on show if older than 2 minutes,
// then every 5 minutes; R refreshes now.
//
// Keys (normal mode): j/k ↓/↑ move, g/G top/bottom, 1-n or Tab/S-Tab mode,
// / or i filter (Esc or jj back), ⏎ open (or fold a group), y/Y copy,
// w worktree space, R refresh, q hide the panel, Esc clear filter / back to
// the terminals. Each view adds its own toggles (github.js, linear.js).

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { run, theme, props, layout, nextCommand, shared, setShared } from "herdr";
import { feed } from "./lib.js";
import github from "./github.js";
import linear from "./linear.js";

const VIEWS = { github, linear };
const STALE_ON_SHOW = 2 * 60_000;
const STALE = 5 * 60_000;
const LOCK_POLL = 3_000;
const FOCUS = "feed.focus"; // the prefix mod sets this to a view name to hand it the keyboard
const JJ_MS = 400;

// The layout nodes from the root down to id, or null.
function trail(node, id, above = []) {
  if (!node || typeof node !== "object") return null;
  const here = [...above, node];
  if (node.id === id) return here;
  for (const c of node.children ?? []) {
    const found = trail(c, id, here);
    if (found) return found;
  }
  return null;
}

// Shown: nothing on the way is hidden, and every stack shows the branch leading here.
function isShown(id) {
  const t = trail(layout(), id);
  return !!t && t.every((n, i) => !n.hidden && (n.type !== "stack" || n.active === t[i + 1]?.id));
}

export default class Feed extends View {
  init(_props, cx) {
    this.view = props()?.view in VIEWS ? props().view : "github";
    this.cfg = VIEWS[this.view];
    this.s = { mode: this.cfg.modes[0][0], filter: "", ...JSON.parse(JSON.stringify(this.cfg.state)) };
    this.data = null;
    this.error = null;
    this.locked = false;
    this.loading = false;
    this.fetchedAt = 0;
    this.gen = 0;
    this.at = 0;
    this.folded = new Set();
    this.picker = null; // { title, items, at, onPick }
    this.flash = null;
    this.insert = false;
    this.swallow = null;
    this.lastJ = 0;
    this.shown = false;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "i or / to filter" });
    this.input.on("focus", (_e, cx) => ((this.insert = true), cx.notify()));
    this.input.on("blur", (_e, cx) => ((this.insert = false), cx.notify()));
    this.input.on("change", (_e, cx) => {
      const value = this.input.value();
      if (this.swallow !== null) {
        if (value === this.swallow) {
          this.swallow = null;
          return this.input.set_value(this.s.filter);
        }
        if (value !== this.s.filter) this.swallow = null;
      }
      this.s.filter = value;
      this.at = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.activate(cx));

    cx.timer.every(200, (cx) => this.tick(cx));
    cx.timer.every(30_000, (cx) => this.shown && cx.notify()); // keeps "3m ago" honest
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.refocus();
        else if (c === "refresh") this.refresh(cx, true);
        cx.notify();
      }
    });
  }

  tick(cx) {
    const shown = isShown(this.view);
    if (shown && shared(FOCUS) === this.view) {
      setShared(FOCUS, null);
      this.refocus();
    }
    // Lets prefix z maximize this panel (as it does for the reviewer) while it has the keyboard.
    const has = this.handle.is_focused() || this.insert || !!this.picker;
    if (has !== this.hasKeyboard) {
      this.hasKeyboard = has;
      setShared(`feed.keyboard.${this.view}`, has);
    }
    if (this.flash && Date.now() > this.flash.until) {
      this.flash = null;
      cx.notify();
    }
    const appeared = shown && !this.shown;
    this.shown = shown;
    if (!shown || this.loading) return;
    const age = Date.now() - this.fetchedAt;
    if (this.locked) {
      if (age > LOCK_POLL) this.checkLock(cx);
    } else if (age > (appeared ? STALE_ON_SHOW : STALE)) {
      this.refresh(cx);
    }
    if (appeared) cx.notify();
  }

  refresh(cx, force) {
    if (this.loading && !force) return;
    const gen = ++this.gen;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await feed(this.cfg.args(this.s));
      if (gen !== this.gen) return;
      this.loading = false;
      this.fetchedAt = Date.now();
      this.locked = !r.ok && !!r.locked;
      this.error = r.ok ? null : r.error;
      if (r.ok) this.data = r;
      else if (this.locked) this.data = null;
      cx.notify();
    });
  }

  // While locked: a cheap keyring check (no network) until `herdr-feed unlock` lands.
  checkLock(cx) {
    this.loading = true;
    cx.spawn(async (cx) => {
      const r = await feed(["status"], 10_000);
      this.loading = false;
      this.fetchedAt = Date.now();
      if (r.ok && !r.locked) this.refresh(cx, true);
      cx.notify();
    });
  }

  unlock() {
    run("terminal.open", { argv: ["sh", "-c", 'exec "$HOME/.local/bin/herdr-feed" unlock --pause'], place: "down" });
  }

  refocus() {
    if (this.insert) this.input.focus();
    else this.handle.focus();
  }

  rows() {
    if (!this.data) return [];
    const f = this.s.filter.trim().toLowerCase();
    const match = (item) => !f || this.cfg.text(item).toLowerCase().includes(f);
    return this.cfg.rows(this.data, this.s, { match, folded: this.folded });
  }

  select(at) {
    this.at = at;
    this.scroll.scroll_to_item(at);
  }

  say(text) {
    this.flash = { text, until: Date.now() + 2000 };
  }

  // Enter: fold a group heading, open an item.
  activate(cx) {
    const r = this.rows()[this.at];
    if (!r) return;
    if (r.kind === "head") {
      if (this.folded.has(r.key)) this.folded.delete(r.key);
      else this.folded.add(r.key);
      cx.notify();
      return;
    }
    cx.open_url(this.cfg.url(r.item));
  }

  copy(cx, which) {
    const r = this.rows()[this.at];
    if (r?.kind !== "item") return;
    const got = (which === "alt" ? this.cfg.copyAlt : this.cfg.copy)(r.item);
    if (!got) return;
    cx.write_to_clipboard(got[0]);
    this.say(got[1]);
  }

  // A small chooser drawn in place of the list (Linear's repo pick).
  pick(title, items, preselect, onPick) {
    const at = Math.max(0, items.findIndex((p) => p.name === preselect));
    this.picker = { title, items, at, onPick };
    this.handle.focus();
  }

  setMode(mode, cx) {
    this.s.mode = mode;
    this.select(0);
    cx.notify();
  }

  enterInsert(cx, ch) {
    this.swallow = this.s.filter + ch; // focus moves mid-keystroke; drop the i or / if it lands
    this.insert = true;
    this.input.focus();
    cx.notify();
  }

  enterNormal(cx) {
    this.insert = false;
    this.input.blur();
    this.handle.focus();
    cx.notify();
  }

  pickerKey(ch, k, cx) {
    const p = this.picker;
    if (k === "escape" || ch === "q") this.picker = null;
    else if (ch === "j" || k === "down") p.at = (p.at + 1) % p.items.length;
    else if (ch === "k" || k === "up") p.at = (p.at + p.items.length - 1) % p.items.length;
    else if (k === "enter") {
      this.picker = null;
      p.onPick(p.items[p.at]);
    } else return false;
    cx.notify();
    return true;
  }

  key(e, cx) {
    this.swallow = null;
    const k = e.key;
    const m = e.modifiers ?? {};
    const ch = m.control || m.alt || m.platform ? null : (e.key_char ?? k);
    if (this.picker) {
      if (this.pickerKey(ch, k, cx)) cx.stop_propagation();
      return;
    }
    const rows = this.rows();
    const n = rows.length;
    const down = () => n && this.select((this.at + 1) % n);
    const up = () => n && this.select((this.at + n - 1) % n);
    const modes = this.cfg.modes.map((x) => x[0]);
    const cycle = (by) => this.setMode(modes[(modes.indexOf(this.s.mode) + by + modes.length) % modes.length], cx);

    if (k === "down" || (m.control && (k === "j" || k === "n"))) down();
    else if (k === "up" || (m.control && (k === "k" || k === "p"))) up();
    else if (k === "tab") cycle(m.shift ? -1 : 1);
    else if (this.insert) {
      // Typing goes to the filter; Enter arrives as the input's submit.
      const now = Date.now();
      const jj = ch === "j" && now - this.lastJ < JJ_MS && this.s.filter.endsWith("j");
      this.lastJ = ch === "j" && !jj ? now : 0;
      if (jj) {
        const kept = this.s.filter.slice(0, -1);
        this.input.set_value(kept);
        this.s.filter = kept;
        this.swallow = kept + "j";
      } else if (k !== "escape") return;
      this.enterNormal(cx);
    } else if (k === "escape") {
      if (this.s.filter) {
        this.input.set_value("");
        this.s.filter = "";
      } else run("pane.go", { direction: "left" });
    } else if (ch === "q") run("layout.hide", { id: "panel" });
    else if (ch === "j") down();
    else if (ch === "k") up();
    else if (ch === "g") this.select(0);
    else if (ch === "G") this.select(Math.max(0, n - 1));
    else if (ch === "i" || ch === "/") {
      cx.stop_propagation();
      return this.enterInsert(cx, ch);
    } else if (k === "enter") this.activate(cx);
    else if (ch === "y") this.copy(cx, "main");
    else if (ch === "Y") this.copy(cx, "alt");
    else if (ch === "R") this.refresh(cx, true);
    else if (ch === "w") {
      const r = rows[this.at];
      if (r?.kind === "item") cx.spawn(async (cx) => (await this.cfg.worktree(r.item, this), cx.notify()));
    } else if (ch === "u" && this.cfg.locks) this.unlock();
    else if (ch && /^[1-9]$/.test(ch) && modes[Number(ch) - 1]) this.setMode(modes[Number(ch) - 1], cx);
    else if (ch && this.cfg.keys[ch]) {
      const what = this.cfg.keys[ch](this.s);
      this.select(0);
      if (what === "refetch") this.refresh(cx, true);
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  renderPicker(t) {
    const p = this.picker;
    return v_flex()
      .flex_1()
      .min_h(0)
      .p(6)
      .gap(2)
      .child(div().px(8).py(6).text_size(12).font_semibold().text_color(t.muted).child(p.title))
      .children(
        p.items.map((item, i) =>
          h_flex()
            .id(`pick-${item.name}`)
            .h(30)
            .px(10)
            .gap(8)
            .items_center()
            .rounded(7)
            .cursor_pointer()
            .when(i === p.at, (el) => el.bg(t.hover))
            .hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => {
              this.picker = null;
              p.onPick(item);
              cx.notify();
            })
            .child(div().flex_1().truncate().text_color(t.foreground).child(item.name))
            .child(div().text_size(11).text_color(t.dim).child(item.repo ?? "")),
        ),
      )
      .child(div().px(8).pt(6).text_size(11).text_color(t.dim).child("j/k move · ⏎ pick · Esc cancel"));
  }

  renderList(t, rows) {
    if (this.locked) {
      return v_flex()
        .flex_1()
        .p(16)
        .gap(8)
        .child(div().font_semibold().text_color(t.foreground).child("Linear key isn't cached"))
        .child(div().text_size(12).text_color(t.muted).child("Press u to unlock: a terminal opens below and asks 1Password for the key (approve the prompt). It stays cached for 12 hours."))
        .when(!!this.error && !/isn't cached/.test(this.error), (el) => el.child(div().text_size(11).text_color(t.ansi1).child(this.error)));
    }
    if (!this.data) {
      return div().p(16).text_color(t.dim).child(this.error ? "" : this.loading ? "Loading…" : "Not loaded yet");
    }
    if (!rows.length) {
      return div().p(16).text_color(t.dim).child(this.s.filter ? "Nothing matches the filter" : this.cfg.empty[this.s.mode]);
    }
    return v_flex()
      .id(`feed-list-${this.view}`)
      .flex_1()
      .min_h(0)
      .p(4)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      .children(
        rows.map((r, i) => {
          const on = i === this.at;
          const base = h_flex()
            .id(`row-${r.key}`)
            .flex_none()
            .px(10)
            .gap(8)
            .items_center()
            .rounded(7)
            .cursor_pointer()
            .border_l(2)
            .border_color(on ? t.accent : "#00000000")
            .when(on, (el) => el.bg(t.selected))
            .hover((st) => st.bg(t.hover))
            .on_click((e, cx) => {
              this.select(i);
              if (e.click_count >= 2 || r.kind === "head") this.activate(cx);
              this.handle.focus();
              cx.notify();
            });
          if (r.kind === "head") {
            return base
              .h(28)
              .mt(i ? 6 : 0)
              .text_size(11)
              .font_semibold()
              .text_color(t.muted)
              .child(div().w(10).child(r.folded ? "▸" : "▾"))
              .child(div().flex_1().truncate().child(r.label))
              .child(div().text_color(t.dim).child(String(r.count)));
          }
          return base.py(6).child(this.cfg.render(t, r.item, this.s));
        }),
      );
  }

  render() {
    const t = theme();
    const rows = this.picker ? [] : this.rows();
    if (this.at >= rows.length) this.at = Math.max(0, rows.length - 1);
    const updated = this.fetchedAt && this.data ? Math.floor((Date.now() - this.fetchedAt) / 60_000) : null;
    const status = this.loading
      ? "updating…"
      : this.locked
        ? "locked"
        : updated === null
          ? ""
          : updated < 1
            ? "updated just now"
            : `updated ${updated}m ago`;
    const keyLeft = this.cfg.locks && this.data?.left ? ` · key ${this.data.left}` : "";

    return v_flex()
      .id(`feed-${this.view}`)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .min_h(0)
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .child(
        v_flex()
          .flex_none()
          .px(12)
          .pt(10)
          .pb(8)
          .gap(8)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .child(div().font_semibold().child(this.cfg.title))
              .child(div().flex_1().truncate().text_size(11).text_color(t.dim).child(this.cfg.subtitle(this.s, this.data)))
              .child(div().text_size(11).text_color(this.error && !this.locked ? t.ansi1 : t.dim).child(this.error && !this.locked ? "error" : status + keyLeft)),
          )
          .child(
            h_flex()
              .gap(4)
              .children(
                this.cfg.modes.map(([mode, label], i) => {
                  const on = mode === this.s.mode;
                  const count = this.data ? this.cfg.count(this.data, this.s, mode) : null;
                  return h_flex()
                    .id(`mode-${mode}`)
                    .h(24)
                    .px(8)
                    .gap(5)
                    .items_center()
                    .rounded(6)
                    .text_size(12)
                    .cursor_pointer()
                    .when(on, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
                    .when(!on, (el) => el.text_color(t.muted))
                    .hover((st) => st.bg(t.hover))
                    .on_click((_e, cx) => this.setMode(mode, cx))
                    .child(div().text_size(10).text_color(t.dim).child(String(i + 1)))
                    .child(label)
                    .when(count !== null, (el) => el.child(div().text_size(11).text_color(t.dim).child(String(count))));
                }),
              ),
          )
          .child(
            h_flex()
              .h(30)
              .px(8)
              .gap(8)
              .items_center()
              .rounded(8)
              .border_1()
              .border_color(this.insert ? t.accent : t.border)
              .bg(t.background)
              .child(Input.new(this.input).flex_1().h_full().text_size(12).text_color(t.foreground))
              .child(div().text_size(10).font_semibold().text_color(this.insert ? t.accent : t.dim).child(this.insert ? "INSERT" : "NORMAL")),
          ),
      )
      .when(!!this.error && !this.locked, (el) => el.child(div().px(12).py(6).text_size(11).text_color(t.ansi1).child(this.error)))
      .child(this.picker ? this.renderPicker(t) : this.renderList(t, rows))
      .child(
        div()
          .flex_none()
          .px(12)
          .py(6)
          .border_t(1)
          .border_color(t.border)
          .text_size(10.5)
          .text_color(this.flash ? t.accent : t.dim)
          .child(this.flash ? this.flash.text : this.cfg.hints),
      );
  }
}
