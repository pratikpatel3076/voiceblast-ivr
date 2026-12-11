import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import api from "./lib/api";
import Dashboard   from "./pages/Dashboard";
import NewCampaign from "./pages/NewCampaign";
import Report      from "./pages/Report";
import Login       from "./pages/Login";

// Asks the server whether a password is needed and whether we're logged in.
function RequireAuth({ children }) {
  const [state, setState] = useState("checking");
  useEffect(() => {
    api.get("/auth/status")
      .then(({ data }) => setState(data.loggedIn ? "ok" : "login"))
      .catch(() => setState("ok"));   // server unreachable: let the page show its own error
  }, []);
  if (state === "checking") return null;
  if (state === "login") return <Navigate to="/login" replace />;
  return children;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e293b", color: "#e2e8f0", border: "1px solid #2d3748" } }} />
      <Routes>
        <Route path="/login"      element={<Login />} />
        <Route path="/"           element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/new"        element={<RequireAuth><NewCampaign /></RequireAuth>} />
        <Route path="/report/:id" element={<RequireAuth><Report /></RequireAuth>} />
        <Route path="*"           element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
