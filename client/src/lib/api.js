import axios from "axios";

const TOKEN_KEY = "vb_token";

// Same-origin by default (Vite proxy in dev, Express serves the app in
// production). Set VITE_API_URL only if the API lives on another domain.
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });

export const getToken   = () => localStorage.getItem(TOKEN_KEY);
export const setToken   = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

api.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || "";
    if (err.response?.status === 401 && !url.startsWith("/auth/")) {
      clearToken();
      if (window.location.pathname !== "/login") window.location.assign("/login");
    }
    return Promise.reject(err);
  }
);

// Audio paths from the server are relative (/uploads/…, /voices/…)
export const assetUrl = (p) => {
  if (!p || /^https?:\/\//.test(p)) return p;
  const base = import.meta.env.VITE_API_URL ? new URL(import.meta.env.VITE_API_URL).origin : "";
  return `${base}${p}`;
};

export default api;
