import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { checking, closeOverlay, exec, home, keys, machines, notify, openOverlay, panes, props, run, setShared, shared, spaces, window } from "herdr";
import { coreMachines, DEFAULT_COLOR, PALETTE, markFill, place } from "./spaces.js";

export function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

export function icon(name, size) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
}

export class SidebarMenu {
  constructor(options, cx) {
    this.options = options;
    this.at = 0;
    this.colors = false;
    this.pickTerminal = false;
    this.terminals = [
      { id: "auto", label: "Auto" },
      { id: "ghostty", label: "Ghostty" },
      { id: "iterm", label: "iTerm2" },
      { id: "terminal", label: "Terminal" },
    ];
    this.focus = cx.focus_handle();
    this.focus.focus();
    this.scroll = ScrollHandle.new();
    if (options.menu !== "space") {
      cx.spawn(async cx => {
        try { this.coreMachines = await coreMachines(); cx.notify(); } catch {}
      });
      return;
    }
    if (!checking()) {
      cx.spawn(async cx => {
        try {
          const res = await exec(`${home()}/.local/bin/herdr-open-terminal`, ["--list"], { timeout: 5000 });
          if (res.code === 0) {
            const parsed = JSON.parse(res.stdout);
            if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
              this.terminals = parsed.items;
              cx.notify();
            }
          }
        } catch {}
      });
    }
    const space = spaces().find(s => s.id === options.space);
    const cwd = space && place(space, panes());
    if (!cwd) return;
    cx.spawn(async cx => {
      try {
        const on = space.machine;
        const [top, common] = await Promise.all([
          exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
          exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
        ]);
        if (top.code === 0 && common.code === 0) {
          this.git = common.stdout.replace(/\n$/, "") === `${top.stdout.replace(/\n$/, "")}/.git` ? "main" : "linked";
          cx.notify();
        }
      } catch {}
    });
  }

  machines() {
    const close = () => closeOverlay(props().overlay);
    const active = spaces().find(s => s.active)?.machine ?? null;
    const next = machinesFromSpaces();
    const names = new Set([...machines(), ...(this.coreMachines ?? [])].map(m => m.name).filter(Boolean));
    for (const remote of [...names].sort()) {
      if (!next.has(remote)) next.set(remote, null);
    }
    return [
      ...[...next].map(([name, space]) => ({
        label: name ?? "This computer", icon: name ? "server" : "monitor", checked: name === active,
        action: () => {
          close();
          if (space) run("space.select", { id: space.id });
          else run("space.new", { machine: name ?? "" });
        },
      })),
      { label: "Add machine", icon: "plus", action: () => { close(); run("mod.open", { name: "machine-add" }); } },
      { label: "Manage machines", icon: "settings", action: () => { close(); run("app.settings", { section: "machines" }); } },
    ];
  }

  spaceItems() {
    const { space: id } = this.options;
    const command = (label, icon, name) => ({ label, icon, hint: formatShortcut(keys().find(b => b.section === "global"
      && (b.action === name || b.action === `${name}:${id}`))?.keys, window()?.platform === "macos"), action: () => {
      closeOverlay(props().overlay);
      run(name, { id });
    } });
    const worktree = (label, action) => ({ label, icon: "git-branch", action: () => {
      closeOverlay(props().overlay);
      openOverlay({ mod: "worktree", kind: "dialog",
        ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }),
        props: { space: id, action } });
    } });
    const termApp = shared("open-terminal.app") || "auto";
    const termLabel = this.terminals.find(x => x.id === termApp)?.label ?? termApp;
    const openInTerminal = () => {
      const space = spaces().find(s => s.id === id);
      if (!space) { closeOverlay(props().overlay); return; }
      const allPanes = panes();
      const tabIds = new Set((space.tabs ?? []).map(t => t.id));
      const activeTab = (space.tabs ?? []).find(t => t.active) ?? space.tabs?.[0];
      const targetPane = (activeTab && (
        allPanes.find(p => p.tab === activeTab.id && p.terminal && p.focused)
        ?? allPanes.find(p => p.tab === activeTab.id && p.terminal)
      )) ?? allPanes.find(p => tabIds.has(p.tab) && p.terminal);
      const title = space.name || "Herdr";
      const args = targetPane?.terminal
        ? ["--terminal", targetPane.terminal, "--title", title, "--app", termApp]
        : (!space.machine && space.folder ? ["--folder", space.folder, "--title", title, "--app", termApp] : null);
      if (!args) {
        notify({ title: "Open in Terminal", body: "이 워크스페이스에 연결할 터미널이 없습니다.", level: "warning", timeout: 4000 });
        closeOverlay(props().overlay);
        return;
      }
      exec(`${home()}/.local/bin/herdr-open-terminal`, args, { timeout: 15000 }).then((res) => {
        if (res.code !== 0) {
          notify({ title: "Open in Terminal 실패", body: (res.stderr || res.stdout || "").trim() || `종료 코드 ${res.code}`, level: "error", timeout: 6000 });
        }
      }).catch((e) => {
        notify({ title: "Open in Terminal 실패", body: String(e), level: "error", timeout: 6000 });
      });
      closeOverlay(props().overlay);
    };
    return [
      command("Rename", "square-pen", "space.rename"),
      { label: "Open in Terminal", icon: "terminal", action: openInTerminal },
      { label: "Terminal app", icon: "settings", hint: termLabel, action: () => { this.pickTerminal = !this.pickTerminal; if (this.pickTerminal) this.colors = false; } },
      ...(this.git ? [worktree("New worktree", "new"), worktree("Open worktree", "open")] : []),
      ...(this.git === "linked" ? [worktree("Remove worktree", "remove")] : []),
      { label: "Color", icon: "circle-check", action: () => { this.colors = !this.colors; this.colorAt = -1; if (this.colors) this.pickTerminal = false; } },
      { ...command("Close", "x", "space.close"), separated: true },
    ];
  }

  chooseTerminal(appId) {
    setShared("open-terminal.app", appId);
    this.pickTerminal = false;
  }

  chooseColor(token) {
    const id = this.options.space;
    if (spaces().some(s => s.id === id)) setShared("space.colors", { ...(shared("space.colors") ?? {}), [id]: token });
    closeOverlay(props().overlay);
  }

  render(t) {
    const menu = this.options.menu === "space" ? this.spaceItems() : this.machines();
    const selected = shared("space.colors")?.[this.options.space] ?? DEFAULT_COLOR;
    const selectedTerm = shared("open-terminal.app") || "auto";
    const needsScroll = Boolean(this.scroll) && (menu.length > 9 || this.pickTerminal);
    return v_flex().id("sheet-side-menu").track_focus(this.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(needsScroll, el => el.h(328).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.colors) { this.colors = false; this.colorAt = -1; }
          else if (this.pickTerminal) { this.pickTerminal = false; }
          else closeOverlay(props().overlay);
        } else if (e.key === "up" || e.key === "down") {
          this.colorAt = -1;
          this.at = (this.at + (e.key === "down" ? 1 : menu.length - 1)) % menu.length;
          this.scroll?.scroll_to_item(this.at);
        } else if (this.colors && (e.key === "left" || e.key === "right")) {
          const count = PALETTE.length;
          this.colorAt = this.colorAt < 0 ? (e.key === "right" ? 0 : count - 1)
            : (this.colorAt + (e.key === "right" ? 1 : count - 1)) % count;
        } else if (e.key === "enter") {
          if (this.colors && this.colorAt >= 0) this.chooseColor(PALETTE[this.colorAt][0]);
          else menu[this.at]?.action();
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(menu.flatMap((item, i) => {
        const color = item.label === "Color";
        const term = item.label === "Terminal app";
        const row = h_flex().id(`menu-item-${i}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .text_color(t.foreground).when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => {
            this.at = i;
            item.action();
            cx.notify();
          })
          .child(icon(item.icon, 14).text_color(t.muted))
          .child(div().flex_1().truncate().child(item.label))
          .when(Boolean(item.hint), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(item.hint)))
          .when(item.checked, el => el.child(icon("check", 14)))
          .when(color, el => el.child(icon(`chevron-${this.colors ? "down" : "right"}`, 11).text_color(t.dim)))
          .when(term, el => el.child(icon(`chevron-${this.pickTerminal ? "down" : "right"}`, 11).text_color(t.dim)));
        if (item.separated) return [v_flex().flex_none().child(div().mx(7).my(4).h(1).bg(t.border)).child(row)];
        if (term && this.pickTerminal) {
          return [row, v_flex().pl(20).pr(4).py(2).gap(1).flex_none().children(this.terminals.map((opt) =>
            h_flex().id(`term-opt-${opt.id}`).h(27).px(8).gap(8).rounded(6).items_center().cursor_pointer()
              .text_size(12).text_color(opt.id === selectedTerm ? t.foreground : t.muted)
              .hover(s => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => { this.chooseTerminal(opt.id); cx.notify(); })
              .child(div().flex_1().truncate().child(opt.label))
              .when(opt.id === selectedTerm, el => el.child(icon("check", 13).text_color(t.accent)))))];
        }
        if (!color || !this.colors) return [row];
        return [row, h_flex().h(33).px(6).gap(3).items_center().children(PALETTE.map(([token, name], j) =>
          h_flex().id(`swatch-${token}`).size(28).items_center().justify_center().rounded(5)
            .tooltip(name).cursor_pointer().hover(s => s.bg(t.hover))
            .when(j === this.colorAt, el => el.bg(t.selected))
            .on_click(() => this.chooseColor(token))
            .child(h_flex().size(16).items_center().justify_center().rounded(4).bg(markFill(t, token))
              .when(token === selected, el => el.child(icon("check", 11).text_color(t.chrome))))))];
      }));
  }
}

function machinesFromSpaces() {
  const result = new Map([[null, null]]);
  for (const space of spaces()) {
    const name = space.machine ?? null;
    if (!result.get(name) || space.active) result.set(name, space);
  }
  return result;
}
