import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const API = `${BASE}/api`;

export const api = axios.create({ baseURL: API });

// Short-lived cache + in-flight request deduplication for public GET endpoints.
// Authenticated requests are deliberately never cached.
const publicGetCache = new Map();
const publicGetPending = new Map();
const PUBLIC_CACHE_TTL = 20_000;
const originalGet = api.get.bind(api);
api.get = (url, config = {}) => {
  const token = localStorage.getItem("artful_token");
  if (token || config.cache === false) return originalGet(url, config);
  const params = config.params ? JSON.stringify(config.params) : "";
  const key = `${url}|${params}`;
  const now = Date.now();
  const cached = publicGetCache.get(key);
  if (cached && cached.expires > now) return Promise.resolve(cached.response);
  if (publicGetPending.has(key)) return publicGetPending.get(key);
  const requestConfig = { ...config };
  delete requestConfig.cache;
  const pending = originalGet(url, requestConfig).then((response) => {
    publicGetCache.set(key, { response, expires: Date.now() + PUBLIC_CACHE_TTL });
    return response;
  }).finally(() => publicGetPending.delete(key));
  publicGetPending.set(key, pending);
  return pending;
};
export const adminApi = axios.create({ baseURL: `${API}/admin` });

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

export function apiError(e, fallback = "Something went wrong. Please try again.") {
  const d = e?.response?.data?.detail;
  if (d == null) return e?.message || fallback;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x?.msg ? x.msg : JSON.stringify(x))).join(" ");
  if (typeof d === "object" && d.message) return d.message;
  return fallback;
}
