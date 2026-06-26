// Read-only rendering of a page's blocks (public pages, version preview).
import type { BlockDTO, BlockProps, RichText } from "../../lib/types.ts";
import { RichTextView } from "./RichTextView.tsx";

interface TreeNode {
  block: BlockDTO;
  children: TreeNode[];
}

function buildTree(blocks: BlockDTO[]): TreeNode[] {
  const byParent = new Map<string | null, BlockDTO[]>();
  for (const b of blocks) {
    const arr = byParent.get(b.parentId) ?? [];
    arr.push(b);
    byParent.set(b.parentId, arr);
  }
  const level = (parentId: string | null): TreeNode[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((block) => ({ block, children: level(block.id) }));
  return level(null);
}

export function ReadOnlyBlocks({ blocks }: { blocks: BlockDTO[] }) {
  return <div className="space-y-0.5">{renderNodes(buildTree(blocks))}</div>;
}

function renderNodes(nodes: TreeNode[]): React.ReactNode {
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const type = nodes[i].block.type;
    if (type === "bulleted_list" || type === "numbered_list") {
      const items: TreeNode[] = [];
      while (i < nodes.length && nodes[i].block.type === type) {
        items.push(nodes[i]);
        i++;
      }
      const Tag = type === "bulleted_list" ? "ul" : "ol";
      out.push(
        <Tag key={items[0].block.id} className={type === "bulleted_list" ? "list-disc pl-6" : "list-decimal pl-6"}>
          {items.map((it) => (
            <li key={it.block.id} className="my-0.5">
              <RichTextView content={it.block.content} />
              {it.children.length > 0 && renderNodes(it.children)}
            </li>
          ))}
        </Tag>,
      );
      continue;
    }
    out.push(<div key={nodes[i].block.id}>{renderSingle(nodes[i])}</div>);
    i++;
  }
  return out;
}

function renderSingle(node: TreeNode): React.ReactNode {
  const b = node.block;
  const props = (b.props ?? {}) as BlockProps;
  const text = <RichTextView content={b.content as RichText} />;
  const kids = node.children.length > 0 ? <div className="ml-6">{renderNodes(node.children)}</div> : null;
  switch (b.type) {
    case "heading1": return <h1 className="text-[1.875rem] font-bold mt-6 mb-1">{text}</h1>;
    case "heading2": return <h2 className="text-2xl font-semibold mt-5 mb-1">{text}</h2>;
    case "heading3": return <h3 className="text-xl font-semibold mt-4 mb-0.5">{text}</h3>;
    case "quote": return <blockquote className="border-l-[3px] border-ink pl-3.5 my-2 text-ink/80">{text}</blockquote>;
    case "divider": return <hr className="my-4 border-line" />;
    case "todo":
      return (
        <div className="flex items-start gap-2 my-0.5">
          <input type="checkbox" checked={!!props.checked} readOnly className="mt-1.5" />
          <span className={props.checked ? "line-through text-faint" : ""}>{text}</span>
        </div>
      );
    case "toggle":
      return (
        <details className="my-0.5">
          <summary className="cursor-pointer">{text}</summary>
          {kids}
        </details>
      );
    case "callout":
      return (
        <div className="flex gap-2.5 bg-sidebar rounded-md px-4 py-3 my-2">
          <span>{props.emoji || "💡"}</span>
          <div className="flex-1">{text}{kids}</div>
        </div>
      );
    case "code":
      return (
        <pre className="bg-sidebar rounded-md px-4 py-3 my-2 overflow-x-auto font-mono text-[0.85rem]">
          {props.language && <div className="text-faint text-[0.7rem] uppercase mb-1.5">{props.language}</div>}
          <code>{(b.content as RichText).map((l) => l.text).join("")}</code>
        </pre>
      );
    case "image":
      return props.url ? (
        <figure className="my-3">
          <img src={props.url} alt={props.caption || ""} className="max-w-full rounded-md" />
          {props.caption && <figcaption className="text-faint text-sm mt-1">{props.caption}</figcaption>}
        </figure>
      ) : null;
    default:
      return <p className="my-0.5 min-h-[1.6em]">{text}</p>;
  }
}
