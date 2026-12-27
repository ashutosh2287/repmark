import type { Root, Table, Heading } from "mdast";

function text(node: { value?: string; children?: unknown[] }): string {
  if (typeof node.value === "string") return node.value;
  return (node.children || []).map(child => text(child as Parameters<typeof text>[0])).join("");
}

// Older Coach responses often put every day in one table. Split them into
// smaller day-specific tables, preserving every exercise and column.
export function remarkWorkoutDays() {
  return (tree: Root) => {
    const first = tree.children[0];
    if (first?.type === "paragraph" && first.children[0]?.type === "strong") {
      const [title, ...rest] = first.children;
      const next = rest[0];
      if (text(title).length <= 120 && (!next || next.type === "break" || (next.type === "text" && /^\s*\n/.test(next.value)))) {
        const heading: Heading = { type: "heading", depth: 1, children: title.children };
        const remaining = rest.filter((child, index) => !(index === 0 && (child.type === "break" || (child.type === "text" && !child.value.trim()))));
        tree.children.splice(0, 1, heading, ...(remaining.length ? [{ ...first, children: remaining }] : []));
      }
    }
    tree.children = tree.children.flatMap(node => {
      if (node.type !== "table" || text(node.children[0]?.children[0] || {}).trim().toLowerCase() !== "day") return [node];

      const groups: { label: string; rows: Table["children"] }[] = [];
      for (const row of node.children.slice(1)) {
        const label = text(row.children[0] || {}).trim();
        const previous = groups.at(-1);
        if (label && label !== previous?.label) groups.push({ label, rows: [] });
        const group = groups.at(-1);
        if (!group) return [node];
        group.rows.push({ ...row, children: row.children.slice(1) });
      }

      if (groups.length < 2) return [node];
      return groups.flatMap(group => {
        const heading: Heading = {
          type: "heading",
          depth: 3,
          children: [{ type: "text", value: /^day\b/i.test(group.label) ? group.label : `Day ${group.label}` }],
        };
        const table: Table = {
          ...node,
          align: node.align?.slice(1),
          children: [
            { ...node.children[0], children: node.children[0].children.slice(1) },
            ...group.rows,
          ],
        };
        return [heading, table];
      });
    });
  };
}
