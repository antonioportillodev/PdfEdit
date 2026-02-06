const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 5175;
const STORAGE_DIR = path.join(__dirname, "PLANTILLA");
const PUBLIC_DIR = __dirname;
const ENV_PATH = path.join(__dirname, ".env");

const MIME_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

function loadEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return;
  const content = fs.readFileSync(ENV_PATH, "utf8");
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const index = trimmed.indexOf("=");
    if (index === -1) return;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}

loadEnvFile();

function ensureStorage() {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    const maxSize = 50 * 1024 * 1024;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      data += chunk;
      if (data.length > maxSize) {
        tooLarge = true;
        const error = new Error("Payload demasiado grande");
        error.code = "PAYLOAD_TOO_LARGE";
        reject(error);
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(data || "{}"));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function saveTemplate(template) {
  const id = template.id || crypto.randomUUID();
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(STORAGE_DIR, `${safeId}.json`);
  fs.writeFileSync(filePath, JSON.stringify({ ...template, id: safeId }, null, 2));
  return safeId;
}

function loadTemplate(id) {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(STORAGE_DIR, `${safeId}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function listTemplates() {
  ensureStorage();
  const files = fs.readdirSync(STORAGE_DIR).filter((file) => file.endsWith(".json"));
  return files
    .map((file) => {
      const content = fs.readFileSync(path.join(STORAGE_DIR, file), "utf8");
      try {
        const template = JSON.parse(content);
        return {
          id: template.id || file.replace(".json", ""),
          name: template.name || "Formulario",
          updatedAt: template.updatedAt || 0,
        };
      } catch (error) {
        return null;
      }
    })
    .filter(Boolean);
}

function serveStatic(req, res) {
  const rawPath = req.url.split("?")[0].split("#")[0];
  const urlPath = rawPath === "/" ? "/index.html" : rawPath;
  const safePath = path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Acceso denegado" });
    return true;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function getAiProvider() {
  const useGemini = String(process.env.USE_GEMINI || "").toLowerCase() === "true";
  if (useGemini && process.env.GEMINI_API_KEY) {
    return "gemini";
  }
  if (process.env.OPENAI_API_KEY) {
    return "openai";
  }
  return "";
}

function extractImageData(imageDataUrl) {
  const match = imageDataUrl.match(/^data:(.*?);base64,(.*)$/);
  if (!match) return null;
  return { mime: match[1], data: match[2] };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeFields(fields, width, height) {
  if (!Array.isArray(fields)) return [];
  return fields
    .map((field) => ({
      id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type: field.type === "checkbox" ? "checkbox" : "text",
      x: clamp(Number(field.x) || 0, 0, width),
      y: clamp(Number(field.y) || 0, 0, height),
      w: clamp(Number(field.w) || 0, 0, width),
      h: clamp(Number(field.h) || 0, 0, height),
      value: "",
      checked: false,
    }))
    .filter((field) => field.w > 4 && field.h > 4);
}

function extractTextFromOpenAI(response) {
  if (response.output_text) return response.output_text;
  const output = response.output || [];
  for (const item of output) {
    const content = item.content || [];
    for (const part of content) {
      if (part.type === "output_text" && part.text) {
        return part.text;
      }
    }
  }
  return "";
}

function parseJsonFromText(text) {
  if (!text) throw new Error("Respuesta vacía");
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }
  const match = trimmed.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No se encontró JSON en la respuesta");
  return JSON.parse(match[0]);
}

async function detectWithOpenAI(imageDataUrl, width, height) {
  const prompt =
    "Analiza la imagen y devuelve JSON con formato " +
    '{"fields":[{"type":"text","x":0,"y":0,"w":0,"h":0},{"type":"checkbox","x":0,"y":0,"w":0,"h":0}]}' +
    `. Usa coordenadas en pixeles con ancho=${width} y alto=${height}. ` +
    "Devuelve solo JSON.";
  const payload = {
    model: "gpt-4.1-mini",
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          { type: "input_image", image_url: imageDataUrl },
        ],
      },
    ],
    text: { format: { type: "json_object" } },
  };

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Error OpenAI");
  }
  const data = await response.json();
  const text = extractTextFromOpenAI(data);
  return parseJsonFromText(text || "");
}

async function detectWithGemini(imageDataUrl, width, height) {
  const img = extractImageData(imageDataUrl);
  if (!img) throw new Error("Imagen inválida");
  const prompt =
    "Analiza la imagen y devuelve JSON con formato " +
    '{"fields":[{"type":"text","x":0,"y":0,"w":0,"h":0},{"type":"checkbox","x":0,"y":0,"w":0,"h":0}]}' +
    `. Usa coordenadas en pixeles con ancho=${width} y alto=${height}. ` +
    "Devuelve solo JSON.";
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          { inline_data: { mime_type: img.mime, data: img.data } },
        ],
      },
    ],
    generationConfig: { response_mime_type: "application/json" },
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Error Gemini");
  }
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  return parseJsonFromText(text);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  if (req.url === "/api/templates" && req.method === "POST") {
    try {
      ensureStorage();
      const body = await parseBody(req);
      if (!body?.imageDataUrl || !Array.isArray(body.fields)) {
        sendJson(res, 400, { error: "Plantilla inválida" });
        return;
      }
      const id = saveTemplate(body);
      sendJson(res, 200, { id });
      return;
    } catch (error) {
      if (error.code === "PAYLOAD_TOO_LARGE") {
        sendJson(res, 413, { error: "Archivo demasiado grande" });
        return;
      }
      sendJson(res, 500, { error: "No se pudo guardar" });
      return;
    }
  }

  if (req.url === "/api/templates" && req.method === "GET") {
    try {
      const list = listTemplates();
      sendJson(res, 200, list);
      return;
    } catch (error) {
      sendJson(res, 500, { error: "No se pudo listar" });
      return;
    }
  }

  if (req.url?.startsWith("/api/templates/") && req.method === "GET") {
    const id = req.url.split("/").pop();
    const template = loadTemplate(id || "");
    if (!template) {
      sendJson(res, 404, { error: "No existe" });
      return;
    }
    sendJson(res, 200, template);
    return;
  }

  if (req.url?.startsWith("/api/templates/") && req.method === "DELETE") {
    const id = req.url.split("/").pop();
    const safeId = (id || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const filePath = path.join(STORAGE_DIR, `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      sendJson(res, 200, { ok: true });
      return;
    }
    sendJson(res, 404, { error: "No existe" });
    return;
  }

  if (req.url === "/api/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.url === "/api/ai-detect" && req.method === "POST") {
    try {
      const provider = getAiProvider();
      if (!provider) {
        sendJson(res, 400, { error: "No hay API Key configurada" });
        return;
      }
      const body = await parseBody(req);
      if (!body?.imageDataUrl || !body?.width || !body?.height) {
        sendJson(res, 400, { error: "Datos incompletos" });
        return;
      }
      const width = Number(body.width);
      const height = Number(body.height);
      let result;
      if (provider === "gemini") {
        result = await detectWithGemini(body.imageDataUrl, width, height);
      } else {
        result = await detectWithOpenAI(body.imageDataUrl, width, height);
      }
      const fields = normalizeFields(result.fields, width, height);
      sendJson(res, 200, { fields });
      return;
    } catch (error) {
      sendJson(res, 500, {
        error: "No se pudo detectar con IA",
        detail: error.message,
        provider: getAiProvider(),
      });
      return;
    }
  }

  if (req.method === "GET") {
    const served = serveStatic(req, res);
    if (served) return;
  }

  sendJson(res, 404, { error: "Ruta no encontrada" });
});

server.listen(PORT, () => {
  console.log(`Servidor listo en http://localhost:${PORT}`);
});
