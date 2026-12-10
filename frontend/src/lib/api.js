import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const API = `${BASE}/api`;

export const api = axios.create({ baseURL: API });
export const adminApi = axios.create({ baseURL: `${API}/admin` });

// Small in-memory GET cache prevents duplicate category/settings requests across
// homepage widgets and catalog surfaces; admin writes invalidate it immediately.
const getCache = new Map();
const getInflight = new Map();
export function clearGetCache(prefix = "") {
  if (!prefix) { getCache.clear(); return; }
  for (const key of getCache.keys()) if (key.startsWith(prefix)) getCache.delete(key);
}
export function cachedGet(url, config = {}, ttlMs = 0) {
  const key = `${url}?${JSON.stringify(config.params || {})}`;
  const cached = getCache.get(key);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.response);
  if (getInflight.has(key)) return getInflight.get(key);
  const request = api.get(url, config).then(response => {
    if (ttlMs > 0) getCache.set(key, { response, expires: Date.now() + ttlMs });
    return response;
  }).finally(() => getInflight.delete(key));
  getInflight.set(key, request);
  return request;
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("artful_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem("artful_admin_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

adminApi.interceptors.response.use((response) => {
  if (String(response.config?.method || "get").toLowerCase() !== "get") clearGetCache();
  return response;
});

export function apiError(e, fallback = "Something went wrong. Please try again.") {
  const d = e?.response?.data?.detail;
  if (d == null) return e?.message || fallback;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x?.msg ? x.msg : JSON.stringify(x))).join(" ");
  if (typeof d === "object" && d.message) return d.message;
  return fallback;
}
