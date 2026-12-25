import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { useSmoothScroll } from "./hooks/useSmoothScroll";
import { AdminConsolePage } from "./pages/AdminConsolePage";
import { AuthPage } from "./pages/AuthPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GuestViewerPage } from "./pages/GuestViewerPage";
import { LandingPage } from "./pages/LandingPage";
import { LeakTracerPage } from "./pages/LeakTracerPage";
import { StudioPage } from "./pages/StudioPage";

export function AppRoutes() {
  const { pathname } = useLocation();
  useSmoothScroll(false, pathname);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/s/:token" element={<GuestViewerPage />} />

      <Route
        path="/studio"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <StudioPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <DashboardPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/tracer"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <LeakTracerPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={["security_admin"]}>
            <AdminConsolePage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

