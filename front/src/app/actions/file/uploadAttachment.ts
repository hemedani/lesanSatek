"use server";

import { getActiveRoleId, getToken } from "@/lib/auth";

const MAX_FILE_SIZE = 15 * 1024 * 1024;

function inferType(mimeType: string): "image" | "video" | "docs" | "other" {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (
    mimeType.startsWith("text/") ||
    mimeType.includes("pdf") ||
    mimeType.includes("word") ||
    mimeType.includes("excel") ||
    mimeType.includes("spreadsheet") ||
    mimeType.includes("presentation")
  ) {
    return "docs";
  }
  return "other";
}

function buildBody(activeRoleId: string | null, type: string) {
  return JSON.stringify({
    details: {
      set: {
        type,
        ...(activeRoleId ? { activeRoleId } : {}),
      },
      get: {
        _id: 1,
        name: 1,
        mimeType: 1,
        size: 1,
        type: 1,
        alt_text: 1,
        createdAt: 1,
      },
    },
  });
}

async function forward(url: string, token: string, body: string, file: File) {
  const formData = new FormData();
  formData.append("lesan-body", body);
  formData.append("file", file, file.name);
  return fetch(url, {
    method: "POST",
    headers: { token },
    body: formData,
    cache: "no-store",
  });
}

export async function uploadAttachment(formData: FormData) {
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { success: false, body: { message: "فایلی انتخاب نشده است" } };
    }
    if (file.size <= 0) {
      return { success: false, body: { message: "فایل انتخاب‌شده خالی است" } };
    }
    if (file.size > MAX_FILE_SIZE) {
      return { success: false, body: { message: "حجم فایل باید کمتر از ۱۵ مگابایت باشد" } };
    }

    const token = await getToken();
    if (!token) {
      return { success: false, body: { message: "نشست شما منقضی شده است" } };
    }

    const activeRoleId = await getActiveRoleId();
    const body = buildBody(activeRoleId, inferType(file.type || ""));
    const base = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:1370").replace(/\/$/, "");
    const endpoints = [`${base}/lesan/file/uploadFile`, `${base}/file/uploadFile`];

    let lastStatus = 0;
    for (const endpoint of endpoints) {
      const response = await forward(endpoint, token, body, file);
      lastStatus = response.status;
      if (response.status === 404) continue;

      const payload = await response.json().catch(() => null);
      if (!payload || typeof payload.success !== "boolean") {
        lastStatus = response.status;
        continue;
      }
      if (!response.ok || payload.success === false) {
        return {
          success: false,
          body: { message: payload.body?.message || "خطا در آپلود فایل" },
        };
      }
      return payload;
    }

    return {
      success: false,
      body: { message: `مسیر آپلود فایل یافت نشد (${lastStatus})` },
    };
  } catch (error: unknown) {
    return {
      success: false,
      body: { message: error instanceof Error ? error.message : "خطا در آپلود فایل" },
    };
  }
}
