// Public read-only page (R18). No session required; renders only what the
// server returns (published page + sub-pages). No mutation, no member data.
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../../lib/api.ts";
import { ReadOnlyBlocks } from "../editor/ReadOnlyBlocks.tsx";
import { RichTextView } from "../editor/RichTextView.tsx";
import { Spinner } from "../ui/Spinner.tsx";
import type { BlockDTO, DbPropertyDTO, RowValueDTO, SelectOption } from "../../lib/types.ts";

interface PublicNode {
  key: string;
  title: string;
  icon: string | null;
  cover: string | null;
  kind: string;
  blocks: BlockDTO[];
  database?: {
    properties: DbPropertyDTO[];
    rows: { key: string; title: string; icon: string | null; values: RowValueDTO[] }[];
  };
  children: PublicNode[];
}

export function PublicPage() {
  const { publicId } = useParams();
  const [node, setNode] = useState<PublicNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getPublic(publicId!)
      .then((res) => {
        if (cancelled) return;
        setNode(res.page);
        document.title = (res.page.title || "Shared page") + " · Shared";
      })
      .catch((e) => !cancelled && setError(e.message || "This page is not shared."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [publicId]);

  if (loading) {
    return <div className="h-full grid place-items-center"><Spinner /></div>;
  }
  if (error || !node) {
    return (
      <div className="h-full grid place-items-center bg-sidebar px-4">
        <div className="text-center">
          <div className="text-5xl mb-4">🔒</div>
          <h1 className="text-xl font-semibold text-ink">Page not available</h1>
          <p className="text-subtle mt-1.5">{error || "This page is not shared or no longer exists."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-paper">
      <div className="max-w-[820px] mx-auto px-6 sm:px-14 pb-32">
        <PublicNodeView node={node} root />
      </div>
      <div className="text-center text-faint text-xs pb-8">Published with Workspace</div>
    </div>
  );
}

function PublicNodeView({ node, root }: { node: PublicNode; root?: boolean }) {
  return (
    <div className={root ? "" : "mt-12 pt-8 border-t border-line"}>
      {node.cover && <img src={node.cover} alt="" className="w-full h-44 object-cover rounded-md mt-6 mb-2" />}
      {node.icon && <div className="text-6xl mt-6 mb-1">{node.icon}</div>}
      <h1 className="text-4xl font-bold mb-5">{node.title || "Untitled"}</h1>
      <ReadOnlyBlocks blocks={node.blocks} />
      {node.database && <PublicDatabase db={node.database} />}
      {node.children.map((child) => (
        <PublicNodeView key={child.key} node={child} />
      ))}
    </div>
  );
}

function PublicDatabase({ db }: { db: NonNullable<PublicNode["database"]> }) {
  const formatValue = (value: unknown, prop: DbPropertyDTO): React.ReactNode => {
    if (value == null || value === "") return "";
    if (prop.type === "checkbox") return value ? "✓" : "";
    if (prop.type === "select") {
      const opt = prop.options.find((o: SelectOption) => o.id === value);
      return opt ? <Pill opt={opt} /> : String(value);
    }
    if (prop.type === "multi_select" && Array.isArray(value)) {
      return (
        <span className="flex flex-wrap gap-1">
          {value.map((id) => {
            const opt = prop.options.find((o: SelectOption) => o.id === id);
            return opt ? <Pill key={id} opt={opt} /> : null;
          })}
        </span>
      );
    }
    return String(value);
  };

  return (
    <div className="overflow-x-auto my-3">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border border-line bg-sidebar px-3 py-1.5 text-left font-medium">Name</th>
            {db.properties.map((p) => (
              <th key={p.id} className="border border-line bg-sidebar px-3 py-1.5 text-left font-medium">{p.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {db.rows.map((row) => {
            const map = new Map(row.values.map((v) => [v.propertyId, v.value]));
            return (
              <tr key={row.key}>
                <td className="border border-line px-3 py-1.5">{row.icon} {row.title || "Untitled"}</td>
                {db.properties.map((p) => (
                  <td key={p.id} className="border border-line px-3 py-1.5">{formatValue(map.get(p.id), p)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Pill({ opt }: { opt: SelectOption }) {
  return (
    <span className="inline-block px-2 py-0.5 rounded text-xs" style={{ backgroundColor: opt.color + "33", color: "#333" }}>
      {opt.name}
    </span>
  );
}
