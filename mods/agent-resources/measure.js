import { exec, hc } from "herdr";

const SCRIPT = `/usr/sbin/sysctl -n hw.ncpu hw.memsize
echo @env
/bin/ps -axEww -o pid=,command= | /usr/bin/sed -nE 's/^ *([0-9]+) .* HC_TERMINAL_ID=([^ ]+).*/\\1 \\2/p'
echo @top
/usr/bin/top -l 2 -s 2 -n 5000 -stats pid,ppid,cpu,mem,command`;
const UNIT = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 };
const LINE = /^(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)([BKMG])[+-]?\s+(.*)$/;

export function parse(text) {
  const [head, rest = ""] = text.split("@env\n");
  const [envText, topText = ""] = rest.split("@top\n");
  const [cores, bytes] = head.trim().split("\n").map(Number);
  const env = new Map(envText.trim().split("\n").filter(Boolean).map((l) => { const [p, t] = l.split(" "); return [Number(p), t]; }));
  const procs = new Map();
  // The first of top's two samples has no CPU figures.
  for (const l of topText.split(/^PID .*$/m).pop().split("\n")) {
    const m = l.match(LINE);
    if (m) procs.set(Number(m[1]), { parent: Number(m[2]), cpu: Number(m[3]), mb: Number(m[4]) * UNIT[m[5]], name: m[6].trim() });
  }
  return { cores, totalMb: bytes / 1048576, env, procs };
}

// Counts each process once, for the nearest terminal above it, else the terminal it was started in.
export function assign({ cores, totalMb, env, procs }, roots) {
  const byAddress = new Map();
  for (const [pid, p] of procs) {
    let q = pid, owner = null;
    for (let i = 0; i < 64 && q > 1 && procs.has(q); i++) {
      if (roots.has(q)) { owner = roots.get(q); break; }
      q = procs.get(q).parent;
    }
    owner ??= env.get(pid);
    if (!owner) continue;
    const s = byAddress.get(owner) ?? { mb: 0, cpu: 0, count: 0, top: null };
    s.mb += p.mb;
    s.cpu += p.cpu / cores;
    s.count++;
    if (!/^(claude|codex)/i.test(p.name) && p.mb > (s.top?.mb ?? 0)) s.top = { name: p.name, mb: p.mb };
    byAddress.set(owner, s);
  }
  return { byAddress, totalMb };
}

// `machine`: null for this Mac. Its terminals are "t1" there and "<machine>/t1" here.
export async function measure(machine, addresses, pids) {
  const there = (a) => (machine ? a.slice(machine.length + 1) : a);
  const missing = addresses.filter((a) => !pids.has(a));
  await Promise.all(missing.map(async (a) => {
    try { const pid = JSON.parse((await hc(["get", a])).stdout).pid; if (pid) pids.set(a, pid); } catch {}
  }));
  const r = await exec("sh", ["-c", SCRIPT], { on: machine, timeout: 20_000 });
  const read = parse(r.stdout);
  if (!read.procs.size) throw new Error(r.stderr || "No process list");
  // A restarted terminal has a new process: ask for it again next time.
  for (const [a, pid] of pids) if (!read.procs.has(pid)) pids.delete(a);
  return assign(read, new Map([...pids].map(([a, pid]) => [pid, there(a)])));
}
