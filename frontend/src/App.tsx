import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { AuthPage } from "./pages/AuthPage";
import { LandingPage } from "./pages/LandingPage";
import { WorkspacePlaceholderPage } from "./pages/WorkspacePlaceholderPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />

      <Route
        path="/studio"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <WorkspacePlaceholderPage
              title="Protection Studio"
              description="Ruang kerja untuk inspeksi EXIF, sensor piksel permanen, ekspor Zero-Retention, dan pembuatan Controlled Link akan aktif setelah kontrak API Media Engine selesai."
              nextPhase="BE-3 & FE-2"
            />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <WorkspacePlaceholderPage
              title="Dashboard Owner"
              description="Riwayat distribusi dokumen, tombol Kill Switch (Cabut Akses), kode QR, dan Live Activity Feed (SSE) akan tersedia pada tahap integrasi distribusi."
              nextPhase="BE-4 & FE-3"
            />
          </ProtectedRoute>
        }
      />

      <Route
        path="/tracer"
        element={
          <ProtectedRoute allowedRoles={["owner"]}>
            <WorkspacePlaceholderPage
              title="Leak Tracer"
              description="Pelacakan kebocoran dokumen melalui kode Tracking ID maupun pencocokan hash SHA-256 akan aktif setelah modul Guest Viewer dan Leak Tracer selesai."
              nextPhase="BE-5 & FE-4"
            />
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={["security_admin"]}>
            <WorkspacePlaceholderPage
              title="Konsol Blind Security Admin"
              description="Mode Blind Admin aktif. Konsol ini hanya mengakses statistik agregat sistem, manajemen status akun, dan log keamanan tanpa akses ke berkas maupun kunci dekripsi pengguna."
              nextPhase="BE-6 & FE-5"
            />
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

