// 璀璨圣诞树 · 扫码上传后端（Cloudflare Worker + R2）
// 照片按「邀请码」隔离存储；24 小时后逻辑过期，并每日物理清理。

const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 小时
const MAX_SIZE = 8 * 1024 * 1024;       // 单张最大 8MB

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
      if (!/^photos\/[A-Z2-9-]+\/[A-Za-z0-9._-]+$/.test(key)) {
        return json({ error: "bad key" }, 400, CORS);
      }
      const obj = await env.PHOTOS.get(key);
      if (!obj) return new Response("Not Found", { status: 404, headers: CORS });
      const headers = { ...CORS, "Cache-Control": "public, max-age=3600" };
      if (obj.httpMetadata && obj.httpMetadata.contentType) {
        headers["Content-Type"] = obj.httpMetadata.contentType;
      }
      return new Response(obj.body, { headers });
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
      await env.PHOTOS.put(key, file.stream(), {
        httpMetadata: { contentType: file.type },
        customMetadata: { code, uploadedAt: String(Date.now()) },
      });
      return json({ ok: true, id: key }, 200, CORS);
    }

    // 查询照片列表
    if (request.method === "GET" && path === "/photos") {
      const prefix = `photos/${code}/`;
      const listed = await env.PHOTOS.list({ prefix, limit: 200 });
      const now = Date.now();
      const origin = url.origin;
      const photos = [];
      for (const obj of listed.objects) {
        const at = parseInt((obj.customMetadata && obj.customMetadata.uploadedAt) || "0", 10);
        if (at && now - at > MAX_AGE_MS) continue; // 逻辑过期
        photos.push({ id: obj.key, url: `${origin}/photo/${obj.key}`, uploadedAt: at });
      }
      photos.sort((a, b) => (a.uploadedAt || 0) - (b.uploadedAt || 0));
      return json(photos, 200, CORS);
    }

    return json({ error: "not found" }, 404, CORS);
  },

  // 每天物理清理 24 小时前的照片
  async scheduled(event, env) {
    const now = Date.now();
    let cursor;
    let deleted = 0;
    do {
      const listed = await env.PHOTOS.list({ cursor, limit: 1000 });
      for (const obj of listed.objects) {
        const at = parseInt((obj.customMetadata && obj.customMetadata.uploadedAt) || "0", 10);
        if (at && now - at > MAX_AGE_MS) {
          await env.PHOTOS.delete(obj.key);
          deleted++;
        }
      }
      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);
    console.log(`清理完成，删除 ${deleted} 个过期对象`);
  },
};
