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

export async function registerAccount(payload) {
  const response = await api.post("/api/register", payload);
  return response.data;
}

export async function updateName(full_name) {
  const response = await api.patch("/api/me", { full_name });
  return response.data.data;
}

export async function changePassword(current_password, new_password) {
  const response = await api.post("/api/me/password", { current_password, new_password });
  return response.data;
}

export async function getJoinStatus() {
  const response = await api.get("/api/join/status");
  return response.data.data;
}

export async function requestJoin(join_code) {
  const response = await api.post("/api/join/request", { join_code });
  return response.data;
}

export async function getOrganization() {
  const response = await api.get("/api/organization");
  return response.data.data;
}

export async function getJoinRequests() {
  const response = await api.get("/api/join-requests");
  return response.data.data;
}

export async function decideJoinRequest(id, action) {
  const response = await api.post(`/api/join-requests/${id}/${action}`);
  return response.data;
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

async function blobError(err, fallback) {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      const detail = parsed?.detail;
      if (typeof detail === "string") return detail;
      if (detail?.message) return detail.message;
    } catch {
      return fallback;
    }
  }
  return errorText(err, fallback);
}

export async function openInvoiceFile(id) {
  try {
    const response = await api.get(`/api/documents/${id}/file`, { responseType: "blob" });
    const type = (response.headers["content-type"] || response.data.type || "application/octet-stream").split(";")[0];
    if (type.includes("application/json")) {
      const parsed = JSON.parse(await response.data.text());
      throw new Error(parsed?.detail || "Could not open the invoice");
    }
    const blob = new Blob([response.data], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 300000);
  } catch (err) {
    if (err instanceof Error && !err.response) throw err;
    const message = await blobError(err, "Could not open the invoice");
    throw new Error(message);
  }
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
