// GitHub view: PRs in four modes from `herdr-feed gh`, which goes through
// gh's own login. Read-only: Enter opens the PR, w checks it out as a
// worktree space, y copies the URL.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { notify } from "herdr";
import { ago, projects, openWorktree } from "./lib.js";

const REVIEW = { approved: ["approved", "ansi2"], changes: ["changes requested", "ansi1"], waiting: ["waiting", "dim"] };
const CI = { success: ["✓", "ansi2"], failure: ["✗", "ansi1"], pending: ["●", "ansi3"] };

export default {
  title: "GitHub",
  modes: [["mine", "Mine"], ["review", "Review"], ["involved", "Involved"], ["merged", "Merged"]],
  state: { team: false, all: false },

  args: (s) => ["gh", ...(s.team ? ["--team"] : []), ...(s.all ? ["--all"] : [])],

  // The org comes from herdr-feed (HERDR_FEED_GH_ORG); null there means every org.
  subtitle(s, data) {
    const scope = s.all || (data && !data.org) ? "all orgs" : data?.org ?? "…";
    return s.mode === "review" ? `${scope} · ${s.team ? "incl. team requests" : "requested by name"}` : scope;
  },

  // Return "refetch" when the toggle changes what herdr-feed is asked for.
  keys: {
    t: (s) => ((s.team = !s.team), "refetch"),
    a: (s) => ((s.all = !s.all), "refetch"),
  },

  hints: "1-4 mode · t teams · a all orgs · ⏎ open · w worktree · y url · R refresh",

  empty: {
    mine: "No open PRs of yours",
    review: "Nothing waiting on your review",
    involved: "No other open PRs involving you",
    merged: "Nothing merged in the last 7 days",
  },

  rows(data, s, { match }) {
    const list = (data.modes?.[s.mode] ?? []).filter(match);
    return list.map((pr) => ({ kind: "item", key: pr.url, item: pr }));
  },

  count: (data, s, mode) => (data.modes?.[mode] ?? []).length,

  text: (pr) => `${pr.repo} ${pr.number} ${pr.title} ${pr.author ?? ""} ${pr.branch}`,

  render(t, pr, s) {
    const [reviewText, reviewColor] = REVIEW[pr.review] ?? [null, null];
    const [ciText, ciColor] = CI[pr.ci] ?? [null, null];
    const repo = pr.repo.split("/")[1];
    const when = s.mode === "merged" ? `merged ${ago(pr.merged)}` : ago(pr.created);
    return v_flex()
      .flex_1()
      .min_w(0)
      .gap(2)
      .child(div().truncate().text_color(t.foreground).child(pr.title))
      .child(
        h_flex()
          .gap(6)
          .text_size(11)
          .text_color(t.dim)
          .child(div().truncate().child(`${repo}#${pr.number}`))
          .when(s.mode !== "mine" && s.mode !== "merged" && !!pr.author, (el) => el.child(div().child(pr.author)))
          .when(pr.draft, (el) => el.child(div().px(4).rounded(4).bg(t.raised).text_color(t.muted).child("draft")))
          .when(!!reviewText && s.mode !== "merged", (el) => el.child(div().text_color(t[reviewColor]).child(reviewText)))
          .when(!!ciText && s.mode !== "merged", (el) => el.child(div().text_color(t[ciColor]).child(ciText)))
          .child(div().flex_1())
          .child(div().flex_none().child(when)),
      );
  },

  url: (pr) => pr.url,
  copy: (pr) => [pr.url, "Copied URL"],
  copyAlt: (pr) => [pr.branch, "Copied branch"],

  // The local checkout comes from the herdr-plus project whose origin is this repo.
  async worktree(pr) {
    let all;
    try {
      all = await projects();
    } catch (e) {
      notify({ title: "Worktree", body: String(e.message ?? e), level: "error" });
      return;
    }
    const p = all.find((x) => x.repo?.toLowerCase() === pr.repo.toLowerCase());
    if (!p) {
      notify({ title: "Worktree", body: `No herdr-plus project has ${pr.repo} as its origin.`, level: "warning" });
      return;
    }
    await openWorktree(p.folder, pr.branch, pr.number);
  },
};
