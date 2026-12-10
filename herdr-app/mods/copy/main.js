import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, focused, panes, terminalRows } from "herdr";

const DEFAULT_PAGE = 20;
const NAMED_KEYS = ["left", "right", "up", "down", "pageup", "pagedown", "home", "end", "enter", "escape", "space"];

function charClass(ch) {
  if (!ch || /\s/.test(ch)) return 0;
  return /[\p{L}\p{N}_]/u.test(ch) ? 1 : 2;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export default class Copy extends View {
  init(_props, cx) {
    const target = focused();
    this.terminal = target?.terminal ?? null;
    this.anchor = null;
    this.lineMode = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(50, () => this.handle.focus());
    if (!this.terminal) {
      this.dismiss();
      return;
    }
    run("terminal.select", { terminal: this.terminal, at: "cursor" });
    this.cursor = focused()?.selection?.end ?? this.bottomLeft();
    this.show();
  }

  bottomLeft() {
    return { row: Math.max(0, this.totalRows() - 1), col: 0 };
  }

  totalRows() {
    return terminalRows(this.terminal, 0, 0)?.total ?? 1;
  }

  pageRows() {
    const pane = panes().find((p) => p.terminal === this.terminal);
    return pane?.scroll?.len || DEFAULT_PAGE;
  }

  rowChars(row) {
    const cells = terminalRows(this.terminal, row, 1)?.rows?.[0]?.cells ?? [];
    const chars = [];
    for (const cell of cells) {
      chars.push(cell.text);
      if (cell.wide) chars.push(cell.text);
    }
    return chars;
  }

  lastCol(row) {
    return Math.max(0, this.rowChars(row).length - 1);
  }

  textEnd(row) {
    const chars = this.rowChars(row);
    let col = chars.length - 1;
    while (col > 0 && charClass(chars[col]) === 0) col--;
    return Math.max(0, col);
  }

  textStart(row) {
    const chars = this.rowChars(row);
    const col = chars.findIndex((ch) => charClass(ch) !== 0);
    return col < 0 ? 0 : col;
  }

  moveTo(row, col) {
    const lastRow = this.totalRows() - 1;
    const nextRow = clamp(row, 0, lastRow);
    this.cursor = { row: nextRow, col: clamp(col, 0, this.lastCol(nextRow)) };
    this.show();
  }

  wordForward() {
    let { row, col } = this.cursor;
    let chars = this.rowChars(row);
    const start = charClass(chars[col]);
    while (col < chars.length && start !== 0 && charClass(chars[col]) === start) col++;
    for (;;) {
      while (col < chars.length && charClass(chars[col]) === 0) col++;
      if (col < chars.length || row >= this.totalRows() - 1) break;
      row++;
      col = 0;
      chars = this.rowChars(row);
    }
    this.moveTo(row, col);
  }

  wordBackward() {
    let { row, col } = this.cursor;
    let chars = this.rowChars(row);
    col--;
    for (;;) {
      while (col >= 0 && charClass(chars[col]) === 0) col--;
      if (col >= 0 || row === 0) break;
      row--;
      chars = this.rowChars(row);
      col = chars.length - 1;
    }
    if (col < 0) {
      this.moveTo(row, 0);
      return;
    }
    const cls = charClass(chars[col]);
    while (col > 0 && charClass(chars[col - 1]) === cls) col--;
    this.moveTo(row, col);
  }

  wordEnd() {
    let { row, col } = this.cursor;
    let chars = this.rowChars(row);
    col++;
    for (;;) {
      while (col < chars.length && charClass(chars[col]) === 0) col++;
      if (col < chars.length || row >= this.totalRows() - 1) break;
      row++;
      col = 0;
      chars = this.rowChars(row);
    }
    const cls = charClass(chars[col]);
    while (col < chars.length - 1 && charClass(chars[col + 1]) === cls) col++;
    this.moveTo(row, col);
  }

  show() {
    const from = this.anchor ?? this.cursor;
    run("terminal.select", {
      terminal: this.terminal,
      at: from,
      to: this.cursor,
      mode: this.anchor && this.lineMode ? "line" : "cell",
    });
  }

  startSelection(lineMode) {
    if (this.anchor && this.lineMode === lineMode) this.anchor = null;
    else {
      this.anchor = this.anchor ?? { ...this.cursor };
      this.lineMode = lineMode;
    }
    this.show();
  }

  yank() {
    if (!this.anchor) {
      this.anchor = { row: this.cursor.row, col: 0 };
      this.lineMode = true;
      this.show();
    }
    run("terminal.copy", {});
    this.dismiss();
  }

  copyKeep() {
    if (this.anchor) run("terminal.copy", {});
  }

  dismiss() {
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  async close() {
    if (!this.terminal) return;
    run("terminal.clear_selection", { terminal: this.terminal });
    run("terminal.scroll", { terminal: this.terminal, to: "bottom" });
  }

  press(e, cx) {
    cx.stop_propagation();
    const key = NAMED_KEYS.includes(e.key) ? e.key : (e.key_char ?? e.key);
    const ctrl = e.modifiers?.control;
    const { row, col } = this.cursor;
    const page = this.pageRows();
    if (ctrl) {
      if (e.key === "u") this.moveTo(row - Math.floor(page / 2), col);
      else if (e.key === "d") this.moveTo(row + Math.floor(page / 2), col);
      else if (e.key === "b") this.moveTo(row - page, col);
      else if (e.key === "f") this.moveTo(row + page, col);
      else if (e.key === "c") this.dismiss();
      cx.notify();
      return;
    }
    switch (key) {
      case "h": case "left": this.moveTo(row, col - 1); break;
      case "l": case "right": this.moveTo(row, col + 1); break;
      case "k": case "up": this.moveTo(row - 1, col); break;
      case "j": case "down": this.moveTo(row + 1, col); break;
      case "pageup": this.moveTo(row - page, col); break;
      case "pagedown": this.moveTo(row + page, col); break;
      case "w": this.wordForward(); break;
      case "b": this.wordBackward(); break;
      case "e": this.wordEnd(); break;
      case "0": case "H": case "home": this.moveTo(row, 0); break;
      case "^": this.moveTo(row, this.textStart(row)); break;
      case "$": case "L": case "end": this.moveTo(row, this.textEnd(row)); break;
      case "g": case "K": this.moveTo(0, 0); break;
      case "G": case "J": this.moveTo(this.totalRows() - 1, 0); break;
      case "v": case "space": this.startSelection(false); break;
      case "V": this.startSelection(true); break;
      case "y": case "enter": this.yank(); return;
      case "Y": this.copyKeep(); break;
      case "escape":
        if (this.anchor) {
          this.anchor = null;
          this.show();
        } else this.dismiss();
        break;
      case "q": this.dismiss(); return;
      default: break;
    }
    cx.notify();
  }

  render() {
    const t = theme();
    const mode = !this.anchor ? "COPY" : this.lineMode ? "V-LINE" : "VISUAL";
    return h_flex()
      .id("copy")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.press(e, cx))
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.popover)
      .text_size(12)
      .child(div().text_color(t.accent).font_semibold().child(mode))
      .child(div().text_color(t.dim).child("hjkl wbe H L J K C-u/d  v V  y Y copy  q quit"));
  }
}
