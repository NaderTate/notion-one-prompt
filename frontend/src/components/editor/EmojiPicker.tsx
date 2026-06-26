// Small emoji picker for page icons and callout emojis.
import { useState } from "react";
import { Popover } from "../ui/Popover.tsx";

const EMOJIS = "😀 😄 😍 🤔 😎 🥳 😴 🤯 👍 🙏 👏 💪 🙌 ✍️ 👋 🔥 ✨ 🌟 ⭐ 💡 🎯 🚀 ⚡ 🎉 🏆 ✅ ❌ ⚠️ ❓ ❗ 📌 📍 📝 📄 📑 📚 📖 📒 🗂️ 📁 📂 🗒️ 📅 📆 🗓️ ⏰ ⏳ 🔔 🔒 🔑 🔗 💬 💭 📣 📢 💼 🛠️ ⚙️ 🧩 🧪 🧠 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🌈 ☀️ 🌙 ⛅ 🌊 🌱 🌳 🍀 🌸 🌼 🍎 🍕 ☕ 🍵 🎵 🎨 🎮 📷 🎬 🏠 🏢 🌍 🗺️ 🧭 🚩 🏁 💰 📈 📊 📦 🛒 🐱 🐶 🦊 🐼 🦄"
  .split(" ")
  .filter(Boolean);

export function EmojiPicker({
  x,
  y,
  onPick,
  onRemove,
  onClose,
}: {
  x: number;
  y: number;
  onPick: (emoji: string) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const list = q ? EMOJIS : EMOJIS;

  return (
    <Popover x={x} y={y} onClose={onClose} width={300}>
      <div className="px-2 pt-1.5 pb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-faint uppercase px-1">Emoji</span>
        {onRemove && (
          <button className="text-xs text-subtle hover:text-ink px-2 py-0.5 rounded hover:bg-hover" onClick={() => { onRemove(); onClose(); }}>
            Remove
          </button>
        )}
      </div>
      <div className="grid grid-cols-9 gap-0.5 px-1.5 pb-2 max-h-[220px] overflow-auto">
        {list.map((e, i) => (
          <button key={i} className="w-7 h-7 grid place-items-center text-lg rounded hover:bg-hover" onClick={() => { onPick(e); onClose(); }}>
            {e}
          </button>
        ))}
      </div>
    </Popover>
  );
}
