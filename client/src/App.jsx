import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./layout/AppLayout.jsx";
import { NAV_GROUPS } from "./navigation.js";
import DashboardPage from "./pages/DashboardPage.jsx";
import ForbiddenPage from "./pages/ForbiddenPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import PlaceholderPage from "./pages/PlaceholderPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import { PermissionRoute, ProtectedRoute } from "./routes/ProtectedRoute.jsx";

const routeItems = NAV_GROUPS.flatMap((group) => group.items).filter((item) => item.path !== "/");

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          {routeItems.map((item) => (
            <Route
              key={item.path}
              path={item.path.slice(1)}
              element={
                <PermissionRoute permission={item.permission}>
                  {item.path === "/profile" ? (
                    <ProfilePage />
                  ) : (
                    <PlaceholderPage title={item.label} description={item.description} />
                  )}
                </PermissionRoute>
              }
            />
          ))}
          <Route path="forbidden" element={<ForbiddenPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
