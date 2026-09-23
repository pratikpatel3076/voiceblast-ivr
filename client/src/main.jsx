import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Dashboard   from "./pages/Dashboard";
import NewCampaign from "./pages/NewCampaign";
import Report      from "./pages/Report";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e293b", color: "#e2e8f0", border: "1px solid #2d3748" } }} />
      <Routes>
        <Route path="/"           element={<Dashboard />} />
        <Route path="/new"        element={<NewCampaign />} />
        <Route path="/report/:id" element={<Report />} />
        <Route path="*"           element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
