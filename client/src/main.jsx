import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import "./index.css";
import { ThemeProvider } from "./lib/theme";
import Login       from "./pages/Login";
import Register    from "./pages/Register";
import Dashboard   from "./pages/Dashboard";
import NewCampaign from "./pages/NewCampaign";
import Report      from "./pages/Report";

const Private = ({ children }) =>
  localStorage.getItem("token") ? children : <Navigate to="/login" replace />;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg2)", color: "var(--text)", border: "1px solid var(--border)" } }} />
        <Routes>
        <Route path="/login"      element={<Login />} />
        <Route path="/register"   element={<Register />} />
        <Route path="/"           element={<Private><Dashboard /></Private>} />
        <Route path="/new"        element={<Private><NewCampaign /></Private>} />
        <Route path="/report/:id" element={<Private><Report /></Private>} />
        <Route path="*"           element={<Navigate to="/" />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>
);
