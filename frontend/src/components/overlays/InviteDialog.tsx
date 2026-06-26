// Invite dialog (R10): invite a person by email via real SMTP.
import { useState } from "react";
import { useUI } from "../../store/ui.ts";
import { useStore } from "../../store/store.ts";
import { api } from "../../lib/api.ts";
import { Modal } from "../ui/Modal.tsx";
import { Spinner } from "../ui/Spinner.tsx";

export function InviteDialog() {
  const open = useUI((s) => s.inviteOpen);
  const close = useUI((s) => s.closeInvite);
  const members = useStore((s) => s.members);
  const toast = useStore((s) => s.toast);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) return null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.invite(email.trim());
      if (res.alreadyMember) setMsg(res.message || "That person is already a member.");
      else {
        toast(`Invitation sent to ${email.trim()}`, "success");
        setEmail("");
        setMsg("Invitation email sent.");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not send invitation.");
    }
    setBusy(false);
  }

  return (
    <Modal onClose={close} width={440}>
      <div className="p-5">
        <h2 className="text-base font-semibold mb-1">Invite members</h2>
        <p className="text-sm text-subtle mb-4">Send an email invitation to collaborate.</p>
        <form onSubmit={send} className="flex gap-2">
          <input
            type="email"
            className="auth-input flex-1"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
          <button type="submit" className="btn-primary flex items-center gap-2" disabled={busy}>
            {busy && <Spinner size={15} />} Invite
          </button>
        </form>
        {msg && <div className="text-sm text-subtle mt-3">{msg}</div>}

        <div className="mt-5">
          <div className="text-xs font-medium text-faint uppercase mb-2">Members ({members.length})</div>
          <div className="space-y-1.5">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-2.5">
                <span
                  className="w-7 h-7 rounded-full grid place-items-center text-xs text-white font-medium"
                  style={{ backgroundColor: m.color }}
                >
                  {m.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-sm truncate">{m.name}</div>
                  <div className="text-xs text-faint truncate">{m.email}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
