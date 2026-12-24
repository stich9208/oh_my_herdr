// CPU and memory of each agent, with every program it started, one section per computer.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, machines, theme, props, run, closeOverlay, checking } from "herdr";
import { measure } from "./measure.js";

const EVERY = 5000;
const kept = new Map(); // machine ("" is this Mac) -> { pids, last, error }
const state = (m) => { const k = m ?? ""; if (!kept.has(k)) kept.set(k, { pids: new Map(), last: null, error: null, busy: false }); return kept.get(k); };

const size = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);
const percent = (v) => `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
const machineOf = (a) => { const i = a.address.lastIndexOf("/"); return i < 0 ? null : a.address.slice(0, i); };
const inside = (a) => a.address.slice(a.address.lastIndexOf("/") + 1);
const on = (machine) => agents().filter((a) => machineOf(a) === machine);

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
    for (const m of machines()) if (m.layout === "ready") this.readOne(cx, m.name);
  }

  // Each computer on its own: a slow one holds no other back.
  readOne(cx, machine) {
    const st = state(machine), addresses = on(machine).map((a) => a.address);
    if (st.busy || (machine && !addresses.length)) return;
    st.busy = true;
    cx.spawn(async (cx) => {
      try { st.last = await measure(machine, addresses, st.pids); st.error = null; }
      catch (e) { st.error = String(e?.message ?? e).slice(0, 160); }
      finally { st.busy = false; }
      cx.notify();
    });
  }

  section(t, { name, layout }) {
    const st = state(name), ready = layout === "ready";
    const rows = on(name).map((a) => ({ a, s: st.last?.byAddress.get(inside(a)) }))
      .sort((x, y) => (y.s?.[this.sort] ?? -1) - (x.s?.[this.sort] ?? -1));
    const sum = (k) => rows.reduce((n, r) => n + (r.s?.[k] ?? 0), 0);
    const max = rows[0]?.s?.[this.sort] ?? 0;
    const note = !ready ? layout === "loading" ? "Connecting…" : "Not connected" : !rows.length ? "No agents" : st.error ? `Couldn't read: ${st.error}` : !st.last ? "Measuring…"
      : `${rows.length} ${rows.length === 1 ? "agent" : "agents"} · ${size(sum("mb"))} of ${size(st.last.totalMb)} · CPU ${percent(sum("cpu"))}`;
    return v_flex().flex_none().gap(2)
      .child(h_flex().h(30).px(10).gap(8).flex_none().items_center().border_b(1).border_color(t.border)
        .child(svg(`mods/workspace-chrome/${name ? "server" : "monitor"}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(name ?? "This computer"))
        .child(div().flex_none().max_w(360).truncate().text_size(12).text_color(st.error && ready ? t.blocked : t.muted).child(note)))
      .children(rows.map((r) => this.row(t, r, max)));
  }

  header(t, key, label, width) {
    const chosen = this.sort === key;
    return div().id(`sort-${key}`).w(width).flex_none().text_right().cursor_pointer().text_color(chosen ? t.foreground : t.dim)
      .hover((s) => s.text_color(t.foreground)).tooltip(`Sort by ${label}`)
      .on_click((_e, cx) => { this.sort = key; cx.notify(); }).child(chosen ? `${label} ↓` : label);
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
    return v_flex().id("agent-resources").size_full().min_h(0).p(14).gap(8).bg(t.popover).text_color(t.foreground).text_size(13)
      .track_focus(this.focus)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); closeOverlay(this.overlay); } })
      .child(h_flex().flex_none().px(10).items_center()
        .child(div().flex_1().min_w(0).text_size(16).font_semibold().child("Agent Resources"))
        .child(div().id("res-close").size(26).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover)).tooltip("Close").on_click(() => closeOverlay(this.overlay)).child(svg("mods/pane/close.svg").size(14))))
      .child(h_flex().flex_none().pl(10).pr(22).gap(10).text_size(11).child(div().flex_1())
        .child(this.header(t, "mb", "Memory", 80)).child(this.header(t, "cpu", "CPU", 60)))
      .child(v_flex().id("res-list").pr(12).flex_1().min_h(0).gap(14).overflow_y_scrollbar().children(machines().map((m) => this.section(t, m))));
  }
}
