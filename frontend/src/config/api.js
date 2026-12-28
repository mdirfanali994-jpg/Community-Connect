const getEnv = (key) => {
  const v = import.meta?.env?.[key];
  return v === undefined ? undefined : v;
};

export const API_BASE_URL =
  getEnv("VITE_API_BASE_URL") ||
  "https://community-connect-backend-wqwc.onrender.com/api";

export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");

export const SOCKET_URL =
  getEnv("VITE_SOCKET_URL") ||
  BACKEND_ORIGIN ||
  "https://community-connect-backend-wqwc.onrender.com";

export const apiUrl = (path = "") => {
  if (!path) return API_BASE_URL;

  const p = String(path).startsWith("/")
    ? String(path).slice(1)
    : String(path);

  return `${API_BASE_URL}/${p}`;
};

export const getUploadUrl = (fileOrPath) => {
  if (!fileOrPath) return null;
  const raw = String(fileOrPath).trim();
  if (!raw) return null;
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;

  const cleaned = raw.replace(/^\/+/, "").replace(/^uploads\/+/i, "");
  if (!cleaned) return null;

  const encoded = cleaned
    .split("/")
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment));
      } catch {
        return encodeURIComponent(segment);
      }
    })
    .join("/");

  return `${BACKEND_ORIGIN}/uploads/${encoded}`;
};