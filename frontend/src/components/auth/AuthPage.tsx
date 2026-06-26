import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../../store/store.ts";
import { useDocumentTitle } from "../../lib/useTitle.ts";
import { Spinner } from "../ui/Spinner.tsx";

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  useDocumentTitle(mode === "login" ? "Log in" : "Sign up");
  const navigate = useNavigate();
  const login = useStore((s) => s.login);
  const signup = useStore((s) => s.signup);
  const authError = useStore((s) => s.authError);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const isSignup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = isSignup ? await signup(email, name, password) : await login(email, password);
    setBusy(false);
    if (ok) navigate("/", { replace: true });
  }

  return (
    <div className="h-full grid place-items-center bg-sidebar px-4">
      <div className="w-full max-w-[380px]">
        <div className="text-center mb-8">
          <div className="text-4xl mb-3">📝</div>
          <h1 className="text-2xl font-semibold text-ink">
            {isSignup ? "Create your workspace" : "Welcome back"}
          </h1>
          <p className="text-subtle text-sm mt-1.5">
            {isSignup ? "Sign up to start writing." : "Log in to your workspace."}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {isSignup && (
            <Field label="Name">
              <input
                className="auth-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                required
                autoFocus
              />
            </Field>
          )}
          <Field label="Email">
            <input
              type="email"
              className="auth-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoFocus={!isSignup}
            />
          </Field>
          <Field label="Password">
            <input
              type="password"
              className="auth-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
            />
          </Field>

          {authError && (
            <div className="text-sm text-[#e03e3e] bg-[#fdebec] rounded-md px-3 py-2">{authError}</div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-md bg-accent text-white font-medium text-sm flex items-center justify-center gap-2 hover:bg-[#1a73d1] transition disabled:opacity-60"
          >
            {busy && <Spinner size={16} />}
            {isSignup ? "Create account" : "Log in"}
          </button>
        </form>

        <p className="text-center text-sm text-subtle mt-6">
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link to="/login" className="text-accent hover:underline">Log in</Link>
            </>
          ) : (
            <>
              New here?{" "}
              <Link to="/signup" className="text-accent hover:underline">Create an account</Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-subtle mb-1">{label}</span>
      {children}
    </label>
  );
}
