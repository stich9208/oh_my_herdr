// CPU and memory of each agent on this computer, with every program it started.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, theme, props, run, closeOverlay, checking } from "herdr";
import { measure } from "./measure.js";

const EVERY = 5000;
const pids = new Map();
let last = null;

const size = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);
const percent = (v) => `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
const local = () => agents().filter((a) => !a.address.includes("/"));

export default class AgentResources extends View {
  init(_p, cx) {
    this.overlay = props()?.overlay ?? null;
    this.sort = "mb";
    this.focus = cx.focus_handle();
    this.focus.focus();
    if (checking()) return;
    this.timer = cx.timer.every(EVERY, (cx) => this.read(cx));
    this.read(cx);
  }

  close() { this.timer?.cancel(); }

  read(cx) {
    if (this.busy) return;
    this.busy = true;
    const addresses = local().map((a) => a.address);
    cx.spawn(async (cx) => {
      try { last = await measure(addresses, pids); this.error = null; }
      catch (e) { this.error = String(e?.message ?? e).slice(0, 160); }
      finally { this.busy = false; }
      cx.notify();
    });
  }

  header(t, key, label, width) {
    const on = this.sort === key;
    return div().id(`sort-${key}`).w(width).flex_none().text_right().cursor_pointer().text_color(on ? t.foreground : t.dim)
      .hover((s) => s.text_color(t.foreground)).tooltip(`Sort by ${label}`)
      .on_click((_e, cx) => { this.sort = key; cx.notify(); }).child(on ? `${label} ↓` : label);
  }

  row(t, { a, s }, max) {
    const p = a.program, named = /^\d+$/.test(a.tab_name) ? null : a.tab_name;
    const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "");
    const detail = [a.pane_name ?? named ?? title, s?.top?.mb > 300 && `${s.top.name} ${size(s.top.mb)}`].filter(Boolean).join(" · ");
    return h_flex().id(`res-${a.address}`).h(44).px(10).gap(10).rounded(7).flex_none().items_center().cursor_pointer()
      .hover((st) => st.bg(t.hover)).on_click(() => { closeOverlay(this.overlay); run("pane.focus", { pane: a.pane }); })
      .child(div().size(16).flex_none().when(Boolean(p?.icon), (el) => el.child(p.tint ? svg(p.icon).size(16).text_color(t.muted) : image(p.icon).size(16))))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_color(t.foreground).child(a.space_name || a.address))
        .child(div().truncate().text_size(11).text_color(t.dim).child(detail)))
      .child(div().w(90).h(4).flex_none().rounded(2).bg(t.hover)
        .child(div().h_full().rounded(2).bg(t.accent).w(`${s && max ? Math.min(100, (100 * s[this.sort]) / max) : 0}%`)))
      .child(div().w(70).flex_none().text_right().child(s ? size(s.mb) : "–"))
      .child(div().w(60).flex_none().text_right().text_color(s?.cpu >= 5 ? t.foreground : t.muted).child(s ? percent(s.cpu) : "–"));
  }

  render() {
    const t = theme();
    const rows = local().map((a) => ({ a, s: last?.byAddress.get(a.address) }))
      .sort((x, y) => (y.s?.[this.sort] ?? -1) - (x.s?.[this.sort] ?? -1));
    const sum = (k) => rows.reduce((n, r) => n + (r.s?.[k] ?? 0), 0);
    const max = rows[0]?.s?.[this.sort] ?? 0;
    const note = this.error ? `Couldn't read: ${this.error}` : !last ? "Measuring…"
      : `${rows.length} agents · ${size(sum("mb"))} · CPU ${percent(sum("cpu"))} of this Mac`;
    return v_flex().id("agent-resources").size_full().min_h(0).p(14).gap(8).bg(t.popover).text_color(t.foreground).text_size(13)
      .track_focus(this.focus)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); closeOverlay(this.overlay); } })
      .child(h_flex().flex_none().px(10).items_center()
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(div().text_size(16).font_semibold().child("Agent Resources"))
          .child(div().truncate().text_size(12).text_color(this.error ? t.blocked : t.muted).child(note)))
        .child(div().id("res-close").size(26).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover)).tooltip("Close").on_click(() => closeOverlay(this.overlay)).child(svg("mods/pane/close.svg").size(14))))
      .child(h_flex().flex_none().pl(10).pr(22).gap(10).text_size(11).child(div().flex_1())
        .child(this.header(t, "mb", "Memory", 80)).child(this.header(t, "cpu", "CPU", 60)))
      .child(v_flex().id("res-list").pr(12).flex_1().min_h(0).overflow_y_scrollbar().children(rows.map((r) => this.row(t, r, max))));
  }
}
