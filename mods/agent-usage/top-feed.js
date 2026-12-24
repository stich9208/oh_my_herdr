// Feeds the tab row's usage item (my-tabs): the limits of the agent on screen, read on the
// machine it runs on. This Mac's Claude, Codex and Copilot come from the widget's own poll.
import { exec, machines, panes, setShared, shared, spaces, theme, checking, window as app } from "herdr";
import { codexLast, levelColor, limitRows } from "./limits.js";
import { quotaPrefs } from "./subscriptions.js";
import { agentOf } from "./usage-agents.js";
import { pickRow, spaceAgents } from "./top-view.js";

const FEED = "agent-usage.top";
export const READINGS = "agent-usage.topReadings";
const LAST = "agent-usage.topLast";
const POLL = 5 * 60_000, RETRY = 60_000, OLD = 30 * 60_000, TIMEOUT = 40_000;
const COLLECT = 'exec node "$HOME/.config/herdr-app/mods/agent-usage/collect.mjs" "$@"';

const put = (key, next) => {
  if (!checking() && JSON.stringify(next) !== JSON.stringify(shared(key) ?? null)) setShared(key, next);
};

export default class TopFeed {
  constructor(codexRead) {
    this.codexRead = codexRead;
    this.next = new Map();     // "machine|agent" -> when it may be read again
    this.lastInSpace = new Map();
  }

  async read(machine, id) {
    const run = (args) => exec("sh", ["-c", ...args], { on: machine, timeout: TIMEOUT });
    if (id === "codex") {
      const r = await run([`set -- "$HOME/.codex/sessions"\n${this.codexRead}`, "sh"]);
      return r.code === 0 ? codexLast(r.stdout) : null;
    }
    const r = await run([COLLECT, "sh", ...(id === "agy" ? ["--agy-limits", "--agy-quota-network"] : ["--limits", "--no-codex", "--no-copilot"])]);
    const limits = r.code === 0 ? JSON.parse(r.stdout).limits : null;
    if (id === "agy") return limits?.agy ?? null;
    const c = limits?.claude;
    return c && { pct: c.week?.pct ?? null, resets: c.week?.resets ?? null, samples: c.week?.samples ?? [], fiveHour: c.fiveHour ?? null, at: c.at ?? null };
  }

  poll(cx, machine, id) {
    if (checking() || app()?.active === false) return;
    const key = `${machine ?? ""}|${id}`, now = Date.now();
    if (now < (this.next.get(key) ?? 0) || now - (shared(READINGS)?.[machine ?? ""]?.[id]?.at ?? 0) < POLL) return;
    this.next.set(key, now + POLL);
    cx.spawn(async (cx) => {
      let data = null;
      try { data = await this.read(machine, id); } catch {}
      if (!data) return void this.next.set(key, Date.now() + RETRY);
      const all = shared(READINGS) ?? {}, name = machine ?? "";
      setShared(READINGS, { ...all, [name]: { ...all[name], [id]: { at: Date.now(), data } } });
      cx.notify();
    });
  }

  rows(cx, machine, id, own, reachable) {
    if (!id) return [];
    if (!machine && id !== "agy") return own.filter(x => x.agent === id || x.agent.startsWith(`cli:${id}`));
    if (id === "copilot" || id === "opencode") return [];
    if (reachable) this.poll(cx, machine, id);
    const saved = shared(READINGS)?.[machine ?? ""]?.[id];
    if (!saved) return [];
    const now = Date.now(), of = (x) => (id === x ? saved.data : null);
    const prefs = { ...quotaPrefs(shared), codexSources: [], copilotOnline: false, online: true, hidden: {}, links: {} };
    const rows = limitRows(of("claude"), of("codex"), now, null, of("agy"), [], prefs, []);
    const old = !reachable || now - saved.at > OLD;
    return rows.map(x => ({ ...x, label: x.label.replace(/^Agy /, ""), old: x.old || old }));
  }

  publish(cx, on, own, tip) {
    const space = spaces().find(s => s.active);
    if (!on || !space) return put(FEED, null);
    const machine = space.machine ?? null;
    const reachable = !machine || machines().some(m => m.name === machine && m.layout === "ready");
    let list = spaceAgents(panes(), space.tabs.map(t => t.id), this.lastInSpace.get(space.id));
    const last = shared(LAST) ?? {};
    if (list.length) {
      this.lastInSpace.set(space.id, list[0].key);
      if (list[0].id) put(LAST, { ...last, [machine ?? ""]: list[0].id });
    } else {
      const known = agentOf(last[machine ?? ""] ?? (machine ? null : "claude"));
      if (!known) return put(FEED, null);
      list = [{ key: known.id, id: known.id, name: known.name, icon: known.icon, tint: known.tint }];
    }
    const t = theme();
    const each = list.map(a => ({ ...a, rows: this.rows(cx, machine, a.id, own, reachable) }));
    const front = each[0], row = pickRow(front.rows);
    const lines = each.flatMap(a => a.rows.length ? a.rows.map(x => a.id === "agy" ? `Antigravity ${tip(x)}` : tip(x)) : [`${a.name} · No reading yet`]);
    if (machine) lines.unshift(reachable ? machine : `${machine} · not connected, last reading`);
    put(FEED, {
      stack: each.map(a => ({ path: a.icon, tint: Boolean(a.tint) })),
      label: row ? row.weekly ? `${row.label} week` : row.month ? `${row.label} month` : row.label : front.name,
      row: row && { pct: row.reset ? null : row.pct, even: row.even ?? 0, old: Boolean(row.old || row.reset), color: row.old ? t.dim : levelColor(row.level, t) },
      tip: lines.join("\n"),
    });
  }
}
