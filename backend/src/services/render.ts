// Renders a page to print-styled HTML for server-side PDF export (R19).
// All user text is HTML-escaped (also XSS-safe).
import { prisma } from "../db.ts";
import type { Block } from "@prisma/client";
import type { BlockProps, Mark, RichText } from "../shared/types.ts";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TEXT_COLORS: Record<string, string> = {
  gray: "#787774", brown: "#9F6B53", orange: "#D9730D", yellow: "#CB912F",
  green: "#448361", blue: "#337EA9", purple: "#9065B0", pink: "#C14C8A", red: "#D44C47",
};
const HIGHLIGHT_COLORS: Record<string, string> = {
  gray: "#F1F1EF", brown: "#F4EEEE", orange: "#FAEBDD", yellow: "#FBF3DB",
  green: "#EDF3EC", blue: "#E7F3F8", purple: "#F6F3F9", pink: "#FAF1F5", red: "#FDEBEC",
};

function styleForColor(token: string, kind: "color" | "highlight"): string {
  const map = kind === "color" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const resolved = map[token] || (/^#|rgb/.test(token) ? token : "");
  if (!resolved) return "";
  return kind === "color" ? `color:${resolved}` : `background-color:${resolved}`;
}

export function renderRichText(content: RichText): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((leaf) => {
      let html = escapeHtml(leaf.text ?? "");
      if (html === "") return "";
      const marks: Mark[] = leaf.marks ?? [];
      let href: string | null = null;
      const styles: string[] = [];
      let pre = "";
      let post = "";
      for (const m of marks) {
        switch (m.type) {
          case "bold": pre += "<strong>"; post = "</strong>" + post; break;
          case "italic": pre += "<em>"; post = "</em>" + post; break;
          case "underline": pre += "<u>"; post = "</u>" + post; break;
          case "strike": pre += "<s>"; post = "</s>" + post; break;
          case "code": pre += '<code class="inline-code">'; post = "</code>" + post; break;
          case "link": href = m.value ?? "#"; break;
          case "color": if (m.value) styles.push(styleForColor(m.value, "color")); break;
          case "highlight": if (m.value) styles.push(styleForColor(m.value, "highlight")); break;
        }
      }
      let inner = pre + html + post;
      const styleAttr = styles.filter(Boolean).length
        ? ` style="${styles.filter(Boolean).join(";")}"`
        : "";
      if (styleAttr) inner = `<span${styleAttr}>${inner}</span>`;
      if (href) {
        const safeHref = /^(https?:|mailto:|\/)/i.test(href) ? href : "#";
        inner = `<a href="${escapeHtml(safeHref)}">${inner}</a>`;
      }
      return inner;
    })
    .join("");
}

interface TreeBlock {
  block: Block;
  children: TreeBlock[];
}

function buildTree(blocks: Block[]): TreeBlock[] {
  const byParent = new Map<string | null, Block[]>();
  for (const b of blocks) {
    const key = b.parentId;
    const arr = byParent.get(key) ?? [];
    arr.push(b);
    byParent.set(key, arr);
  }
  function level(parentId: string | null): TreeBlock[] {
    const items = (byParent.get(parentId) ?? []).sort((a, b) => a.position - b.position);
    return items.map((block) => ({ block, children: level(block.id) }));
  }
  return level(null);
}

function renderTreeBlocks(nodes: TreeBlock[]): string {
  let out = "";
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    const type = node.block.type;
    if (type === "bulleted_list" || type === "numbered_list") {
      const tag = type === "bulleted_list" ? "ul" : "ol";
      let group = "";
      while (i < nodes.length && nodes[i].block.type === type) {
        const li = nodes[i];
        const text = renderRichText(li.block.content as unknown as RichText);
        const childHtml = li.children.length ? renderTreeBlocks(li.children) : "";
        group += `<li>${text}${childHtml}</li>`;
        i++;
      }
      out += `<${tag}>${group}</${tag}>`;
      continue;
    }
    out += renderSingle(node);
    i++;
  }
  return out;
}

function renderSingle(node: TreeBlock): string {
  const b = node.block;
  const props = (b.props as unknown as BlockProps) ?? {};
  const text = renderRichText(b.content as unknown as RichText);
  const childHtml = node.children.length ? renderTreeBlocks(node.children) : "";
  switch (b.type) {
    case "heading1": return `<h1>${text}</h1>`;
    case "heading2": return `<h2>${text}</h2>`;
    case "heading3": return `<h3>${text}</h3>`;
    case "quote": return `<blockquote>${text}</blockquote>`;
    case "divider": return `<hr/>`;
    case "todo": {
      const checked = props.checked ? "checked" : "";
      const cls = props.checked ? ' class="checked"' : "";
      return `<div class="todo"><input type="checkbox" ${checked} disabled/><span${cls}>${text}</span></div>`;
    }
    case "toggle":
      return `<div class="toggle"><div class="toggle-head">▸ ${text}</div><div class="toggle-body">${childHtml}</div></div>`;
    case "callout": {
      const emoji = escapeHtml(props.emoji || "💡");
      return `<div class="callout"><span class="callout-emoji">${emoji}</span><div>${text}${childHtml}</div></div>`;
    }
    case "code": {
      const lang = escapeHtml(props.language || "");
      const codeText = (b.content as unknown as RichText).map((l) => escapeHtml(l.text ?? "")).join("");
      return `<pre class="code"><div class="code-lang">${lang}</div><code>${codeText}</code></pre>`;
    }
    case "image": {
      const src = props.url || "";
      if (!/^(https?:|data:|\/)/i.test(src)) return "";
      const caption = props.caption ? `<figcaption>${escapeHtml(props.caption)}</figcaption>` : "";
      return `<figure><img src="${escapeHtml(src)}"/>${caption}</figure>`;
    }
    default:
      return `<p>${text || "<br/>"}</p>${childHtml}`;
  }
}

const PRINT_CSS = `
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; color: #37352f; line-height: 1.5; margin: 0; padding: 48px 64px; font-size: 15px; }
  .cover { width: 100%; height: 180px; object-fit: cover; border-radius: 6px; margin-bottom: 16px; }
  .page-icon { font-size: 56px; line-height: 1; margin-bottom: 6px; }
  h1.title { font-size: 38px; font-weight: 700; margin: 4px 0 20px 0; }
  h1 { font-size: 28px; font-weight: 600; margin: 28px 0 4px; }
  h2 { font-size: 22px; font-weight: 600; margin: 22px 0 2px; }
  h3 { font-size: 18px; font-weight: 600; margin: 18px 0 2px; }
  p { margin: 3px 0; }
  ul, ol { margin: 2px 0; padding-left: 26px; }
  li { margin: 2px 0; }
  blockquote { border-left: 3px solid #37352f; margin: 8px 0; padding-left: 14px; color: #5f5e5b; }
  hr { border: none; border-top: 1px solid #e9e9e7; margin: 16px 0; }
  .todo { display: flex; align-items: flex-start; gap: 8px; margin: 3px 0; }
  .todo input { margin-top: 4px; }
  .todo span.checked { text-decoration: line-through; color: #9b9a97; }
  .toggle-head { font-weight: 500; }
  .toggle-body { padding-left: 22px; }
  .callout { display: flex; gap: 10px; background: #f7f6f3; border-radius: 6px; padding: 14px 16px; margin: 10px 0; }
  .callout-emoji { font-size: 18px; }
  pre.code { background: #f7f6f3; border-radius: 6px; padding: 14px 16px; margin: 10px 0; overflow-x: auto; font-family: 'SFMono-Regular', Consolas, monospace; font-size: 13px; }
  pre.code .code-lang { color: #9b9a97; font-size: 11px; text-transform: uppercase; margin-bottom: 6px; }
  code.inline-code { background: rgba(135,131,120,0.15); color: #eb5757; border-radius: 3px; padding: 1px 5px; font-family: 'SFMono-Regular', Consolas, monospace; font-size: 13px; }
  figure { margin: 12px 0; }
  figure img { max-width: 100%; border-radius: 6px; }
  figcaption { color: #9b9a97; font-size: 13px; margin-top: 4px; }
  .subpage { margin-top: 40px; padding-top: 24px; border-top: 1px solid #e9e9e7; page-break-before: always; }
  table.db { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 14px; }
  table.db th, table.db td { border: 1px solid #e9e9e7; padding: 6px 10px; text-align: left; }
  table.db th { background: #f7f6f3; font-weight: 500; }
`;

async function renderPageBody(pageId: string, isRoot: boolean): Promise<string> {
  const page = await prisma.page.findUnique({ where: { id: pageId } });
  if (!page || page.trashedAt) return "";

  const blocks = await prisma.block.findMany({
    where: { pageId: page.id },
    orderBy: { position: "asc" },
  });

  let html = isRoot ? "" : '<div class="subpage">';
  if (page.cover) html += `<img class="cover" src="${escapeHtml(page.cover)}"/>`;
  if (page.icon) html += `<div class="page-icon">${escapeHtml(page.icon)}</div>`;
  html += `<h1 class="title">${escapeHtml(page.title || "Untitled")}</h1>`;
  html += renderTreeBlocks(buildTree(blocks));

  if (page.kind === "database") {
    const [properties, rowPages] = await Promise.all([
      prisma.dbProperty.findMany({ where: { pageId: page.id }, orderBy: { position: "asc" } }),
      prisma.page.findMany({ where: { parentId: page.id, kind: "row", trashedAt: null }, orderBy: { position: "asc" } }),
    ]);
    const rowIds = rowPages.map((r) => r.id);
    const values = await prisma.rowValue.findMany({ where: { rowPageId: { in: rowIds } } });
    const byRow = new Map<string, Map<string, unknown>>();
    for (const v of values) {
      const m = byRow.get(v.rowPageId) ?? new Map();
      m.set(v.propertyId, v.value);
      byRow.set(v.rowPageId, m);
    }
    html += '<table class="db"><thead><tr><th>Name</th>';
    for (const p of properties) html += `<th>${escapeHtml(p.name)}</th>`;
    html += "</tr></thead><tbody>";
    for (const r of rowPages) {
      html += `<tr><td>${escapeHtml(r.title || "Untitled")}</td>`;
      const m = byRow.get(r.id) ?? new Map();
      for (const p of properties) {
        html += `<td>${escapeHtml(formatValue(m.get(p.id), p.type, p.options as any))}</td>`;
      }
      html += "</tr>";
    }
    html += "</tbody></table>";
  } else {
    // Append non-row sub-pages (each starts a new page in the PDF).
    const children = await prisma.page.findMany({
      where: { parentId: page.id, kind: { not: "row" }, trashedAt: null },
      orderBy: { position: "asc" },
    });
    for (const child of children) {
      html += await renderPageBody(child.id, false);
    }
  }

  if (!isRoot) html += "</div>";
  return html;
}

function formatValue(value: unknown, type: string, options: { id: string; name: string }[]): string {
  if (value == null || value === "") return "";
  if (type === "checkbox") return value ? "✓" : "";
  if (type === "select") {
    const opt = options.find((o) => o.id === value);
    return opt ? opt.name : String(value);
  }
  if (type === "multi_select" && Array.isArray(value)) {
    return value.map((id) => options.find((o) => o.id === id)?.name ?? id).join(", ");
  }
  return String(value);
}

export async function renderPageHtml(pageId: string): Promise<string | null> {
  const page = await prisma.page.findUnique({ where: { id: pageId } });
  if (!page) return null;
  const body = await renderPageBody(pageId, true);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${PRINT_CSS}</style></head><body>${body}</body></html>`;
}
