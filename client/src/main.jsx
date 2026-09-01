import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Login       from "./pages/Login";
import Register    from "./pages/Register";
import Dashboard   from "./pages/Dashboard";
import NewCampaign from "./pages/NewCampaign";
import Report      from "./pages/Report";

const Private = ({ children }) =>
  localStorage.getItem("token") ? children : <Navigate to="/login" replace />;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <Toaster position="top-right" toastOptions={{ style: { background: "#1e293b", color: "#e2e8f0", border: "1px solid #2d3748" } }} />
      <Routes>
        <Route path="/login"      element={<Login />} />
        <Route path="/register"   element={<Register />} />
        <Route path="/"           element={<Private><Dashboard /></Private>} />
        <Route path="/new"        element={<Private><NewCampaign /></Private>} />
        <Route path="/report/:id" element={<Private><Report /></Private>} />
        <Route path="*"           element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
