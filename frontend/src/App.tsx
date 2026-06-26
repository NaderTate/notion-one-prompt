import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useStore } from "./store/store.ts";
import { AuthPage } from "./components/auth/AuthPage.tsx";
import { AcceptInvite } from "./components/auth/AcceptInvite.tsx";
import { PublicPage } from "./components/public/PublicPage.tsx";
import { AppShell } from "./components/AppShell.tsx";
import { Toasts } from "./components/overlays/Toasts.tsx";
import { Spinner } from "./components/ui/Spinner.tsx";

export default function App() {
  const init = useStore((s) => s.init);
  const ready = useStore((s) => s.ready);
  const user = useStore((s) => s.user);

  useEffect(() => {
    init();
  }, [init]);

  return (
    <>
      <Toasts />
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <AuthPage mode="login" />} />
        <Route path="/signup" element={user ? <Navigate to="/" replace /> : <AuthPage mode="signup" />} />
        <Route path="/accept/:token" element={<AcceptInvite />} />
        <Route path="/p/:publicId" element={<PublicPage />} />
        <Route
          path="/*"
          element={
            !ready ? (
              <div className="h-full grid place-items-center">
                <Spinner />
              </div>
            ) : user ? (
              <AppShell />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
      </Routes>
    </>
  );
}
