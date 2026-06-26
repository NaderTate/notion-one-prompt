// Minimal inline SVG icon set (no icon dependency). 1.6px strokes, calm look.
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base(size: number, props: SVGProps<SVGSVGElement>) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export const ChevronRight = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="m9 6 6 6-6 6" /></svg>
);
export const Plus = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M12 5v14M5 12h14" /></svg>
);
export const Dots = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)} strokeWidth={2}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
);
export const Search = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
);
export const Star = ({ size = 16, filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <svg {...base(size, p)} fill={filled ? "currentColor" : "none"}>
    <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.2l1-5.8L3.5 9.2l5.9-.9z" />
  </svg>
);
export const Trash = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" /></svg>
);
export const Share = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.7 7.6-4.4M8.2 13.3l7.6 4.4" /></svg>
);
export const FileIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
);
export const DatabaseIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h16M4 14h16M10 4v16" /></svg>
);
export const ImageIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5-9 9" /></svg>
);
export const Bold = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)} strokeWidth={2}><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" /></svg>
);
export const Italic = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M10 4h8M6 20h8M14 4l-4 16" /></svg>
);
export const Underline = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M6 4v6a6 6 0 0 0 12 0V4M5 21h14" /></svg>
);
export const Strike = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M5 12h14M16 7a4 3 0 0 0-4-2.5C9 4.5 8 6 8 7.5M8.5 16A4 3 0 0 0 12 18.5c2.5 0 4-1.2 4-3" /></svg>
);
export const CodeIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="m9 8-4 4 4 4M15 8l4 4-4 4" /></svg>
);
export const LinkIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" /></svg>
);
export const Check = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="m5 12 5 5 9-11" /></svg>
);
export const X = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const Clock = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const Copy = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></svg>
);
export const Download = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" /></svg>
);
export const GripVertical = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)} strokeWidth={2}><circle cx="9" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="18" r="1" /></svg>
);
export const PlusSquare = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size, p)}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8v8M8 12h8" /></svg>
);
