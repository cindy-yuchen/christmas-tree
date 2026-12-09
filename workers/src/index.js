// 璀璨圣诞树 · 扫码上传后端（Cloudflare Worker + KV）
// 照片按「邀请码」隔离存储；用 KV 的 TTL 24 小时自动过期（免费、无需绑卡）。
// 二进制照片以 base64 字符串存储（KV 的 value 本质是字符串）。

const MAX_SIZE = 8 * 1024 * 1024;  // 单张最大 8MB
const TTL_SECONDS = 24 * 60 * 60;  // 24 小时

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function validCode(code) {
  return /^[A-Z2-9]{4,16}$/.test(code);
}

function extFor(type) {
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  if (type === "image/gif") return "gif";
  return "jpg";
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000; // 32768，低于 apply 的参数上限
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const code = (url.searchParams.get("code") || "").toUpperCase();

    // 照片文件代理（<img> 直接加载）
    if (request.method === "GET" && path.startsWith("/photo/")) {
      const key = path.slice("/photo/".length);
      if (!/^photos\/[A-Z2-9]+\/[A-Za-z0-9._-]+$/.test(key)) {
        return json({ error: "bad key" }, 400, CORS);
      }
      const obj = await env.PHOTOS.getWithMetadata(key);
      if (obj === null || obj.value === null) {
        return new Response("Not Found", { status: 404, headers: CORS });
      }
      const headers = { ...CORS, "Cache-Control": "public, max-age=3600" };
      if (obj.metadata && obj.metadata.contentType) {
        headers["Content-Type"] = obj.metadata.contentType;
      }
      return new Response(base64ToBytes(obj.value), { headers });
    }

    if (!validCode(code)) {
      return json({ error: "invalid code" }, 400, CORS);
    }

    // 上传照片
    if (request.method === "POST" && path === "/upload") {
      const form = await request.formData().catch(() => null);
      const file = form && form.get("file");
      if (!file || typeof file === "string") return json({ error: "no file" }, 400, CORS);
      if (!file.type || !file.type.startsWith("image/")) return json({ error: "not an image" }, 400, CORS);
      if (file.size > MAX_SIZE) return json({ error: "file too large" }, 400, CORS);

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const key = `photos/${code}/${id}.${extFor(file.type)}`;
      const buf = await file.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      await env.PHOTOS.put(key, b64, {
        metadata: { code, contentType: file.type, uploadedAt: String(Date.now()) },
        expirationTtl: TTL_SECONDS,
      });
      return json({ ok: true, id: key }, 200, CORS);
    }

    // 查询照片列表
    if (request.method === "GET" && path === "/photos") {
      const prefix = `photos/${code}/`;
      const listed = await env.PHOTOS.list({ prefix, limit: 200 });
      const origin = url.origin;
      const photos = [];
      for (const k of listed.keys) {
        const at = parseInt((k.metadata && k.metadata.uploadedAt) || "0", 10);
        photos.push({ id: k.name, url: `${origin}/photo/${k.name}`, uploadedAt: at });
      }
      photos.sort((a, b) => (a.uploadedAt || 0) - (b.uploadedAt || 0));
      return json(photos, 200, CORS);
    }

    return json({ error: "not found" }, 404, CORS);
  },
};
