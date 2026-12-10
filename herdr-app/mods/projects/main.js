import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, theme } from "herdr";
import { PROJECTS_DIR, loadProjects, openProject } from "./projects.js";

export default class Projects extends View {
  init(_props, cx) {
    this.projects = [];
    this.query = "";
    this.selected = 0;
    this.status = "Loading…";
    this.input = InputState.new({ value: "" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      this.selected = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.openSelected(cx));
    this.input.focus();
    cx.timer.after(50, () => this.input.focus());
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      try {
        this.projects = await loadProjects();
        this.status = this.projects.length ? null : `No projects in ${PROJECTS_DIR}`;
      } catch (error) {
        this.status = `Couldn't read projects: ${error?.message ?? error}`;
      }
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  visible() {
    const query = this.query.trim().toLowerCase();
    if (!query) return this.projects;
    return this.projects.filter((p) => `${p.name} ${p.description ?? ""} ${p.working_dir ?? ""}`.toLowerCase().includes(query));
  }

  move(by, cx) {
    const count = this.visible().length;
    if (!count) return;
    this.selected = (this.selected + by + count) % count;
    cx.notify();
  }

  key(e, cx) {
    if (e.key === "escape") this.close();
    else if (e.key === "down" || e.keystroke === "ctrl-n" || e.keystroke === "ctrl-j") this.move(1, cx);
    else if (e.key === "up" || e.keystroke === "ctrl-p" || e.keystroke === "ctrl-k") this.move(-1, cx);
    else if (e.key === "enter") this.openSelected(cx);
    else return;
    cx.stop_propagation();
  }

  openSelected(cx) {
    const project = this.visible()[this.selected];
    if (!project || this.opening) return;
    this.opening = true;
    this.status = `Opening ${project.name}…`;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await openProject(project, cx);
        this.close();
      } catch (error) {
        this.opening = false;
        this.status = `Couldn't open ${project.name}: ${error?.message ?? error}`;
        cx.notify();
      }
    });
  }

  row(project, index) {
    const t = theme();
    const selected = index === this.selected;
    return h_flex()
      .id(`project-${project.name}`)
      .px(12)
      .py(7)
      .gap(10)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .when(selected, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.selected = index;
        this.openSelected(cx);
      })
      .child(div().text_color(t.foreground).font_medium().child(project.name))
      .child(div().flex_1().text_color(t.dim).text_size(11.5).child(project.working_dir ?? ""));
  }

  render() {
    const t = theme();
    const items = this.visible();
    if (this.selected >= items.length) this.selected = Math.max(0, items.length - 1);
    return v_flex()
      .id("projects")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .min_h(0)
      .p(12)
      .gap(8)
      .bg(t.popover)
      .text_size(13)
      .child(
        Input.new(this.input)
          .h(34)
          .px(10)
          .rounded(8)
          .border_1()
          .border_color(t.accent)
          .bg(t.background)
          .text_color(t.foreground),
      )
      .when(Boolean(this.status), (el) => el.child(div().px(4).text_size(12).text_color(t.muted).child(this.status)))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().children(items.map((p, i) => this.row(p, i))));
  }
}
