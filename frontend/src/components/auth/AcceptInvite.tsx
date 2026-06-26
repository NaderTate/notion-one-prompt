// Invitation accept page (R10). A used / expired / invalid token shows a clear
// error, never a crash. New recipients create an account; logged-in recipients
// join directly.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, setToken } from "../../lib/api.ts";
import { useStore } from "../../store/store.ts";
import { useDocumentTitle } from "../../lib/useTitle.ts";
import { Spinner } from "../ui/Spinner.tsx";

export function AcceptInvite() {
  useDocumentTitle("Accept invitation");
  const { token } = useParams();
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const init = useStore((s) => s.init);

  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [info, setInfo] = useState<{ email: string; workspaceName: string; hasAccount: boolean } | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getInvite(token!)
      .then((res) => {
        setInfo(res);
        setState("ok");
      })
      .catch((e) => {
        setError(e.message || "This invitation is not valid.");
        setState("error");
      });
  }, [token]);

  async function accept(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = user ? {} : { name, password };
      const res = await api.acceptInvite(token!, body);
      if (res.token) setToken(res.token);
      await init();
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invitation.");
      setBusy(false);
    }
  }

  if (state === "loading") {
    return <div className="h-full grid place-items-center"><Spinner /></div>;
  }

  if (state === "error") {
    return (
      <div className="h-full grid place-items-center bg-sidebar px-4">
        <div className="text-center max-w-sm">
          <div className="text-5xl mb-4">⚠️</div>
          <h1 className="text-xl font-semibold">Invitation problem</h1>
          <p className="text-subtle mt-1.5">{error}</p>
          <button className="btn-primary mt-6" onClick={() => navigate("/login")}>Go to login</button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full grid place-items-center bg-sidebar px-4">
      <div className="w-full max-w-[380px]">
        <div className="text-center mb-7">
          <div className="text-4xl mb-3">📨</div>
          <h1 className="text-2xl font-semibold">Join {info?.workspaceName}</h1>
          <p className="text-subtle text-sm mt-1.5">Invitation for {info?.email}</p>
        </div>

        {user ? (
          <button className="btn-primary w-full flex items-center justify-center gap-2" disabled={busy} onClick={() => accept()}>
            {busy && <Spinner size={16} />} Join workspace
          </button>
        ) : info?.hasAccount ? (
          <div className="text-center text-sm text-subtle">
            An account already exists for this email.
            <button className="btn-primary w-full mt-4" onClick={() => navigate("/login")}>Log in to accept</button>
          </div>
        ) : (
          <form onSubmit={accept} className="space-y-3">
            <input className="auth-input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            <input className="auth-input" type="password" placeholder="Choose a password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            {error && <div className="text-sm text-[#e03e3e]">{error}</div>}
            <button type="submit" className="btn-primary w-full flex items-center justify-center gap-2" disabled={busy}>
              {busy && <Spinner size={16} />} Create account & join
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
