import axios from "axios";
import { supabase } from "./supabase";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: BASE_URL,
});

api.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData) {
    delete config.headers["Content-Type"];
  }
  return config;
});

export function errorText(err, fallback = "Request failed") {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail?.message) return detail.message;
  return fallback;
}

export async function getMe() {
  const response = await api.get("/api/me");
  return response.data.data;
}

export async function uploadInvoice(file, onProgress) {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post("/api/upload", formData, {
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percent);
      }
    },
  });
  return response.data;
}

export async function getDocuments() {
  const response = await api.get("/api/documents");
  return response.data;
}

export async function getDocument(id) {
  const response = await api.get(`/api/documents/${id}`);
  return response.data;
}

export async function pollDocument(id, { interval = 2000, timeout = 180000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const response = await getDocument(id);
    const doc = response.data;
    if (doc?.status && doc.status !== "processing") return doc;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  const response = await getDocument(id);
  return response.data;
}

export async function getAuditStats() {
  const response = await api.get("/api/audit/stats");
  return response.data;
}

export async function decideInvoice(id, action, notes) {
  const response = await api.post(`/api/invoices/${id}/decision`, { action, notes });
  return response.data;
}

export async function getPolicies() {
  const response = await api.get("/api/policies");
  return response.data;
}

export async function updatePolicy(id, changes) {
  const response = await api.put(`/api/policies/${id}`, changes);
  return response.data;
}
