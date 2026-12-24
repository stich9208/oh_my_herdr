// What the tab row shows for the space on screen. Nothing here touches the app.
import { AGENTS } from "./usage-agents.js";

const usageId = program => AGENTS.find(a => a.icon === program.icon)?.id ?? null;

// The space's agent programs, one each, the one being looked at first.
// `last` is the program last looked at in this space, for when a shell has the focus.
export function spaceAgents(panes, tabs, last) {
  const mine = panes.filter(p => tabs.includes(p.tab) && p.program?.agent);
  const found = new Map();
  for (const p of mine) if (!found.has(p.program.key))
    found.set(p.program.key, { key: p.program.key, name: p.program.name, icon: p.program.icon, tint: p.program.tint, id: usageId(p.program) });
  const focused = mine.find(p => p.focused)?.program.key;
  const front = found.has(focused) ? focused : found.has(last) ? last : [...found.keys()][0];
  return [...found.values()].sort((a, b) => Number(b.key === front) - Number(a.key === front));
}

// One of an agent's limits: the fullest short window (five hours), else the fullest long one.
// A long window that is nearly used up goes first.
const NEARLY_OUT = 90;
export function pickRow(rows) {
  const live = rows.filter(x => !x.reset);
  const fullest = list => [...list].sort((a, b) => b.pct - a.pct)[0];
  const long = fullest(live.filter(x => x.weekly || x.month)), short = fullest(live.filter(x => !x.weekly && !x.month));
  if (long?.pct >= NEARLY_OUT && long.pct >= (short?.pct ?? 0)) return long;
  return short ?? long ?? rows[0] ?? null;
}
