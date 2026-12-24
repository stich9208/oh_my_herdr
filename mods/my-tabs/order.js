// Order of the items at the right of the tab row, and where a dragged one lands.
export const ITEMS = ["files", "changes", "database", "usage"];

// The saved order without unknown or repeated names, then the items it lacks.
export function cleanOrder(saved) {
  const known = Array.isArray(saved) ? [...new Set(saved)].filter(id => ITEMS.includes(id)) : [];
  return [...known, ...ITEMS.filter(id => !known.includes(id))];
}

// `left` is where the dragged item's left edge is, from the left edge of the first item.
export function dropAt(shown, widths, id, left) {
  const others = shown.filter(item => item !== id);
  let slot = 0, slotLeft = 0, x = 0;
  others.forEach((item, i) => {
    x += widths[item] ?? 0;
    if (Math.abs(x - left) < Math.abs(slotLeft - left)) { slot = i + 1; slotLeft = x; }
  });
  return { order: [...others.slice(0, slot), id, ...others.slice(slot)], slotLeft };
}

// The new order of the shown items; items not on screen keep their places.
export function mergeOrder(full, shown) {
  const next = [...shown];
  return full.map(id => shown.includes(id) ? next.shift() : id);
}
