const fileInput = document.getElementById("fileInput");
const btnSave = document.getElementById("btnSave");
const btnClear = document.getElementById("btnClear");
const btnPrint = document.getElementById("btnPrint");
const btnTextMode = document.getElementById("btnTextMode");
const btnCheckMode = document.getElementById("btnCheckMode");
const btnExportImage = document.getElementById("btnExportImage");
const btnExportPdf = document.getElementById("btnExportPdf");
const btnShare = document.getElementById("btnShare");
const btnExportTemplate = document.getElementById("btnExportTemplate");
const btnImportTemplate = document.getElementById("btnImportTemplate");
const templateFileInput = document.getElementById("templateFileInput");
const btnMenuToggle = document.getElementById("btnMenuToggle");
const actionsContainer = document.querySelector(".actions");
const canvas = document.getElementById("imageCanvas");
const overlay = document.getElementById("overlay");
const templatesContainer = document.getElementById("templates");

const ctx = canvas.getContext("2d");

const TEMPLATE_KEY = "papaPdfTemplates";
const SHARE_API_BASE = window.location.origin;
let storageMode = "local";

const state = {
  image: null,
  imageDataUrl: "",
  imageWidth: 0,
  imageHeight: 0,
  fields: [],
  templateId: null,
  templateName: "",
};

let dragState = null;
let drawState = null;
let drawMode = null;
let deleteMode = false;

// OpenCV eliminado: ya no se usa detección automática.

if (btnMenuToggle && actionsContainer) {
  btnMenuToggle.addEventListener("click", () => {
    const isOpen = actionsContainer.classList.toggle("open");
    btnMenuToggle.setAttribute("aria-expanded", String(isOpen));
  });
}

function setButtonsEnabled(enabled) {
  btnSave.disabled = !enabled;
  btnClear.disabled = !enabled;
  btnPrint.disabled = !enabled;
  btnTextMode.disabled = !enabled;
  btnCheckMode.disabled = !enabled;
  btnExportImage.disabled = !enabled;
  btnExportPdf.disabled = !enabled;
  btnShare.disabled = !enabled;
  btnExportTemplate.disabled = !enabled;
}

function getScale() {
  const scaleX = canvas.clientWidth / canvas.width || 1;
  const scaleY = canvas.clientHeight / canvas.height || 1;
  return { scaleX, scaleY };
}

function drawImage() {
  if (!state.image) return;
  canvas.width = state.imageWidth;
  canvas.height = state.imageHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(state.image, 0, 0);
  overlay.style.width = `${canvas.clientWidth}px`;
  overlay.style.height = `${canvas.clientHeight}px`;
}

function renderOverlay() {
  overlay.innerHTML = "";
  if (!state.fields.length) return;
  const { scaleX, scaleY } = getScale();

  state.fields.forEach((field) => {
    const fieldEl = document.createElement("div");
    fieldEl.className = `field ${field.type}`;
    fieldEl.style.left = `${field.x * scaleX}px`;
    fieldEl.style.top = `${field.y * scaleY}px`;
    fieldEl.style.width = `${field.w * scaleX}px`;
    fieldEl.style.height = `${field.h * scaleY}px`;
    fieldEl.dataset.fieldId = field.id;

    if (field.type === "text") {
      const input = document.createElement("input");
      input.type = "text";
      input.value = field.value || "";
      input.addEventListener("input", (e) => {
        field.value = e.target.value;
      });
      fieldEl.appendChild(input);
    } else if (field.type === "checkbox") {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(field.checked);
      input.addEventListener("change", (e) => {
        field.checked = e.target.checked;
      });
      fieldEl.appendChild(input);
    }

    fieldEl.addEventListener("click", () => {
      if (!deleteMode) return;
      removeField(field.id);
    });

    fieldEl.addEventListener("pointerdown", (e) => {
      if (e.target.tagName === "INPUT") return;
      if (deleteMode) return;
      const { scaleX: sx, scaleY: sy } = getScale();
      dragState = {
        field,
        startX: e.clientX,
        startY: e.clientY,
        originX: field.x,
        originY: field.y,
        scaleX: sx,
        scaleY: sy,
        element: fieldEl,
      };
      fieldEl.setPointerCapture(e.pointerId);
    });

    fieldEl.addEventListener("pointermove", (e) => {
      if (!dragState || dragState.field !== field) return;
      const dx = (e.clientX - dragState.startX) / dragState.scaleX;
      const dy = (e.clientY - dragState.startY) / dragState.scaleY;
      field.x = clamp(dragState.originX + dx, 0, state.imageWidth - field.w);
      field.y = clamp(dragState.originY + dy, 0, state.imageHeight - field.h);
      fieldEl.style.left = `${field.x * dragState.scaleX}px`;
      fieldEl.style.top = `${field.y * dragState.scaleY}px`;
    });

    fieldEl.addEventListener("pointerup", () => {
      dragState = null;
    });

    overlay.appendChild(fieldEl);
  });
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function setDrawMode(mode) {
  drawMode = mode;
  if (mode) {
    deleteMode = false;
  }
  btnTextMode.classList.toggle("mode-active", mode === "text");
  btnCheckMode.classList.toggle("mode-active", mode === "checkbox");
}

function setDeleteMode(enabled) {
  deleteMode = enabled;
  if (enabled) {
    setDrawMode(null);
  }
}

function removeField(fieldId) {
  state.fields = state.fields.filter((field) => field.id !== fieldId);
  renderOverlay();
}

function clearValues() {
  state.fields.forEach((field) => {
    if (field.type === "text") {
      field.value = "";
    }
    if (field.type === "checkbox") {
      field.checked = false;
    }
  });
  renderOverlay();
}

function loadImageFromDataUrl(
  dataUrl,
  fields = [],
  templateId = null,
  templateName = ""
) {
  const img = new Image();
  img.onload = () => {
    state.image = img;
    state.imageWidth = img.naturalWidth;
    state.imageHeight = img.naturalHeight;
    state.imageDataUrl = dataUrl;
    state.fields = Array.isArray(fields) ? fields : [];
    state.templateId = templateId;
    state.templateName = templateName || "";
    drawImage();
    renderOverlay();
    setButtonsEnabled(true);
    setDrawMode(null);
    setDeleteMode(false);
  };
  img.src = dataUrl;
}

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    loadImageFromDataUrl(reader.result, [], null, "");
  };
  reader.readAsDataURL(file);
});


btnClear.addEventListener("click", () => {
  clearValues();
});

btnTextMode.addEventListener("click", () => {
  setDrawMode(drawMode === "text" ? null : "text");
});

btnCheckMode.addEventListener("click", () => {
  setDrawMode(drawMode === "checkbox" ? null : "checkbox");
});

btnPrint.addEventListener("click", () => {
  window.print();
});

btnExportPdf.addEventListener("click", () => {
  window.print();
});

btnExportImage.addEventListener("click", () => {
  if (!state.imageDataUrl || !state.image) return;
  const outCanvas = renderFilledCanvas();
  downloadCanvas(outCanvas, "formulario-relleno.png");
});

btnExportTemplate.addEventListener("click", () => {
  if (!state.imageDataUrl) return;
  const template = buildTemplate();
  downloadJson(template, `${template.name || "plantilla"}.json`);
});

btnImportTemplate.addEventListener("click", () => {
  templateFileInput.click();
});

templateFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const raw = JSON.parse(reader.result);
      const template = normalizeTemplate(raw?.template || raw);
      if (!template?.imageDataUrl) {
        alert("Archivo de plantilla inválido.");
        return;
      }
      importTemplate(template);
    } catch (error) {
      alert("No se pudo leer la plantilla.");
    } finally {
      templateFileInput.value = "";
    }
  };
  reader.readAsText(file);
});

btnShare.addEventListener("click", async () => {
  if (!state.imageDataUrl) return;
  const template = buildTemplate();
  const shareUrl = await shareTemplateViaServer(template);
  if (!shareUrl) {
    alert("Para compartir con enlace corto, inicia el servidor local.");
    return;
  }
  const copied = await copyToClipboard(shareUrl);
  if (navigator.share) {
    try {
      await navigator.share({
        title: "Plantilla PapaPDF",
        text: "Plantilla compartida",
        url: shareUrl,
      });
      return;
    } catch (error) {
      // Continue with clipboard message
    }
  }
  alert(
    copied
      ? "Enlace copiado. Compártelo con quien quieras."
      : "Copia este enlace y compártelo:\n" + shareUrl
  );
});

btnSave.addEventListener("click", async () => {
  if (!state.imageDataUrl) return;
  const name = prompt("Nombre de la plantilla:", "Formulario");
  if (!name) return;
  const template = buildTemplate(name);
  const saved = await saveTemplateToStorage(template);
  if (!saved) return;
  state.templateId = saved.id;
  state.templateName = saved.name;
  renderTemplates();
});

function loadTemplates() {
  try {
    return JSON.parse(localStorage.getItem(TEMPLATE_KEY)) || [];
  } catch (error) {
    return [];
  }
}

function saveTemplates(templates) {
  try {
    localStorage.setItem(TEMPLATE_KEY, JSON.stringify(templates));
    return true;
  } catch (error) {
    alert("No se pudo guardar localmente. La imagen puede ser muy grande.");
    return false;
  }
}

async function checkServerHealth() {
  try {
    const response = await fetch(`${SHARE_API_BASE}/api/health`);
    return response.ok;
  } catch (error) {
    return false;
  }
}

async function ensureStorageMode() {
  const ok = await checkServerHealth();
  storageMode = ok ? "remote" : "local";
  return storageMode;
}

async function getTemplates() {
  if (storageMode === "remote") {
    return await listTemplatesRemote();
  }
  return loadTemplates();
}

async function saveTemplateToStorage(template) {
  const safeTemplate = normalizeTemplate(template);
  if (storageMode === "remote") {
    const result = await saveTemplateRemote(safeTemplate);
    if (!result.id) {
      if (result.error === "No se pudo conectar con el servidor") {
        storageMode = "local";
        const savedLocal = saveTemplateLocal(safeTemplate);
        if (savedLocal) {
          alert(
            "Servidor no disponible. Plantilla guardada localmente en el navegador."
          );
          return safeTemplate;
        }
      }
      alert(result.error || "No se pudo guardar en el servidor.");
      return null;
    }
    return { ...safeTemplate, id: result.id };
  }

  const savedLocal = saveTemplateLocal(safeTemplate);
  return savedLocal ? safeTemplate : null;
}

function saveTemplateLocal(template) {
  const templates = loadTemplates();
  const existingIndex = templates.findIndex((t) => t.id === template.id);
  if (existingIndex >= 0) {
    templates[existingIndex] = template;
  } else {
    templates.push(template);
  }
  return saveTemplates(templates);
}

async function renderTemplates() {
  const templates = (await getTemplates()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  templatesContainer.innerHTML = "";
  if (!templates.length) {
    templatesContainer.innerHTML =
      "<p class='hint'>Aún no hay plantillas guardadas.</p>";
    return;
  }
  templates.forEach((template) => {
    const item = document.createElement("div");
    item.className = "template-item";
    const title = document.createElement("div");
    title.textContent = template.name;

    const actions = document.createElement("div");
    const loadBtn = document.createElement("button");
    loadBtn.textContent = "Cargar";
    loadBtn.addEventListener("click", async () => {
      if (storageMode === "remote" && !template.imageDataUrl) {
        const fullTemplate = await importTemplateFromServer(template.id);
        if (!fullTemplate?.imageDataUrl) {
          alert("No se pudo cargar la plantilla.");
          return;
        }
        applyTemplate(fullTemplate);
        return;
      }
      loadImageFromDataUrl(
        template.imageDataUrl,
        template.fields || [],
        template.id,
        template.name || ""
      );
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = "Eliminar";
    deleteBtn.addEventListener("click", async () => {
      if (storageMode === "remote") {
        const deleted = await deleteTemplateRemote(template.id);
        if (!deleted) {
          alert("No se pudo eliminar la plantilla.");
          return;
        }
        renderTemplates();
        return;
      }
      const updated = loadTemplates().filter((t) => t.id !== template.id);
      saveTemplates(updated);
      renderTemplates();
    });

    actions.appendChild(loadBtn);
    const shareBtn = document.createElement("button");
    shareBtn.textContent = "Compartir";
    shareBtn.addEventListener("click", async () => {
      const shareUrl = await shareTemplateViaServer(template);
      if (!shareUrl) {
        alert("Para compartir con enlace corto, inicia el servidor local.");
        return;
      }
      const copied = await copyToClipboard(shareUrl);
      alert(
        copied
          ? "Enlace copiado. Compártelo con quien quieras."
          : "Copia este enlace y compártelo:\n" + shareUrl
      );
    });
    actions.appendChild(shareBtn);
    actions.appendChild(deleteBtn);
    item.appendChild(title);
    item.appendChild(actions);
    templatesContainer.appendChild(item);
  });
}

function buildTemplate(nameFallback) {
  const name = nameFallback || state.templateName || "Formulario";
  return {
    id: state.templateId || `tpl_${Date.now()}`,
    name,
    imageDataUrl: state.imageDataUrl,
    imageWidth: state.imageWidth,
    imageHeight: state.imageHeight,
    fields: Array.isArray(state.fields) ? state.fields : [],
    updatedAt: Date.now(),
  };
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function importTemplate(template) {
  const safeTemplate = normalizeTemplate(template);
  if (!safeTemplate?.imageDataUrl) {
    alert("Plantilla inválida.");
    return;
  }
  const saved = await saveTemplateToStorage(safeTemplate);
  if (!saved) return;
  renderTemplates();
  applyTemplate(saved);
}

function applyTemplate(template) {
  const safeTemplate = normalizeTemplate(template);
  loadImageFromDataUrl(
    safeTemplate.imageDataUrl,
    safeTemplate.fields || [],
    safeTemplate.id,
    safeTemplate.name || ""
  );
}

function buildShareUrl(template) {
  const payload = {
    version: 1,
    template,
  };
  const encoded = encodePayload(payload);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#share=${encoded}`;
}

function encodePayload(payload) {
  const json = JSON.stringify(payload);
  return btoa(unescape(encodeURIComponent(json)));
}

function decodePayload(encoded) {
  const json = decodeURIComponent(escape(atob(encoded)));
  return JSON.parse(json);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    return false;
  }
}

function normalizeTemplate(template) {
  if (!template) return null;
  return {
    id: template.id || `tpl_${Date.now()}`,
    name: template.name || "Formulario",
    imageDataUrl: template.imageDataUrl || "",
    imageWidth: template.imageWidth || 0,
    imageHeight: template.imageHeight || 0,
    fields: Array.isArray(template.fields) ? template.fields : [],
    updatedAt: template.updatedAt || Date.now(),
  };
}

async function listTemplatesRemote() {
  try {
    const response = await fetch(`${SHARE_API_BASE}/api/templates`);
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

async function saveTemplateRemote(template) {
  try {
    const response = await fetch(`${SHARE_API_BASE}/api/templates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(template),
    });
    if (!response.ok) {
      const message = await readErrorMessage(response);
      return { id: "", error: message || "No se pudo guardar" };
    }
    const data = await response.json();
    return { id: data?.id || "", error: "" };
  } catch (error) {
    return { id: "", error: "No se pudo conectar con el servidor" };
  }
}

async function deleteTemplateRemote(id) {
  try {
    const response = await fetch(`${SHARE_API_BASE}/api/templates/${id}`, {
      method: "DELETE",
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}

async function readErrorMessage(response) {
  try {
    const data = await response.json();
    return data?.error || "";
  } catch (error) {
    return "";
  }
}

async function shareTemplateViaServer(template) {
  const mode = await ensureStorageMode();
  if (mode !== "remote") return "";
  const result = await saveTemplateRemote(template);
  if (!result.id) return "";
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}?tpl=${result.id}`;
}

async function importTemplateFromServer(id) {
  try {
    const response = await fetch(`${SHARE_API_BASE}/api/templates/${id}`);
    if (!response.ok) return null;
    const template = await response.json();
    return normalizeTemplate(template);
  } catch (error) {
    return null;
  }
}

function importSharedTemplate() {
  const params = new URLSearchParams(window.location.search);
  const templateId = params.get("tpl");
  if (templateId) {
    importTemplateFromServer(templateId).then((template) => {
      if (template?.imageDataUrl) {
        importTemplate(template);
      } else {
        alert("No se pudo cargar la plantilla compartida.");
      }
    });
    return;
  }

  if (!window.location.hash.startsWith("#share=")) return;
  const encoded = window.location.hash.replace("#share=", "");
  if (!encoded) return;
  try {
    const payload = decodePayload(encoded);
    if (!payload?.template?.imageDataUrl) return;
    importTemplate(payload.template);
  } catch (error) {
    alert("No se pudo cargar la plantilla compartida.");
  }
}

function renderFilledCanvas() {
  const outCanvas = document.createElement("canvas");
  outCanvas.width = state.imageWidth;
  outCanvas.height = state.imageHeight;
  const outCtx = outCanvas.getContext("2d");
  outCtx.drawImage(state.image, 0, 0);
  outCtx.fillStyle = "#000000";
  outCtx.textBaseline = "middle";

  state.fields.forEach((field) => {
    if (field.type === "text" && field.value) {
      const fontSize = Math.max(10, Math.floor(field.h * 0.7));
      outCtx.font = `${fontSize}px Arial`;
      outCtx.fillText(field.value, field.x + 4, field.y + field.h / 2);
    }
    if (field.type === "checkbox" && field.checked) {
      const padding = Math.max(2, Math.floor(field.w * 0.15));
      outCtx.strokeStyle = "#000000";
      outCtx.lineWidth = Math.max(2, Math.floor(field.w * 0.12));
      outCtx.beginPath();
      outCtx.moveTo(field.x + padding, field.y + field.h * 0.55);
      outCtx.lineTo(field.x + field.w * 0.45, field.y + field.h - padding);
      outCtx.lineTo(field.x + field.w - padding, field.y + padding);
      outCtx.stroke();
    }
  });

  return outCanvas;
}

function downloadCanvas(canvasToSave, filename) {
  const link = document.createElement("a");
  link.href = canvasToSave.toDataURL("image/png");
  link.download = filename;
  link.click();
}

// detectFields eliminado

// dedupeFields e iou eliminados

window.addEventListener("resize", () => {
  drawImage();
  renderOverlay();
});

overlay.addEventListener("pointerdown", (e) => {
  if (!state.imageDataUrl || !drawMode) return;
  if (e.target.closest(".field")) return;
  const rect = overlay.getBoundingClientRect();
  const { scaleX, scaleY } = getScale();
  const startX = clamp((e.clientX - rect.left) / scaleX, 0, state.imageWidth);
  const startY = clamp((e.clientY - rect.top) / scaleY, 0, state.imageHeight);

  const preview = document.createElement("div");
  preview.className = "draw-preview";
  overlay.appendChild(preview);

  drawState = {
    startX,
    startY,
    scaleX,
    scaleY,
    rect,
    preview,
  };
  overlay.setPointerCapture(e.pointerId);
});

overlay.addEventListener("pointermove", (e) => {
  if (!drawState) return;
  const currentX = clamp(
    (e.clientX - drawState.rect.left) / drawState.scaleX,
    0,
    state.imageWidth
  );
  const currentY = clamp(
    (e.clientY - drawState.rect.top) / drawState.scaleY,
    0,
    state.imageHeight
  );
  const left = Math.min(drawState.startX, currentX);
  const top = Math.min(drawState.startY, currentY);
  const width = Math.abs(currentX - drawState.startX);
  const height = Math.abs(currentY - drawState.startY);

  drawState.preview.style.left = `${left * drawState.scaleX}px`;
  drawState.preview.style.top = `${top * drawState.scaleY}px`;
  drawState.preview.style.width = `${width * drawState.scaleX}px`;
  drawState.preview.style.height = `${height * drawState.scaleY}px`;
});

overlay.addEventListener("pointerup", (e) => {
  if (!drawState) return;
  const currentX = clamp(
    (e.clientX - drawState.rect.left) / drawState.scaleX,
    0,
    state.imageWidth
  );
  const currentY = clamp(
    (e.clientY - drawState.rect.top) / drawState.scaleY,
    0,
    state.imageHeight
  );
  const left = Math.min(drawState.startX, currentX);
  const top = Math.min(drawState.startY, currentY);
  const width = Math.abs(currentX - drawState.startX);
  const height = Math.abs(currentY - drawState.startY);

  drawState.preview.remove();
  overlay.releasePointerCapture(e.pointerId);

  if (drawMode === "text") {
    if (width > 40 && height > 16) {
      state.fields.push({
        id: `text_manual_${Date.now()}`,
        type: "text",
        x: left,
        y: top,
        w: width,
        h: height,
        value: "",
      });
    }
  }

  if (drawMode === "checkbox") {
    const size = Math.max(width, height);
    if (size > 12) {
      state.fields.push({
        id: `checkbox_manual_${Date.now()}`,
        type: "checkbox",
        x: left,
        y: top,
        w: size,
        h: size,
        checked: false,
      });
    }
  }

  drawState = null;
  renderOverlay();
});

window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.key.toLowerCase() === "t") {
    setDrawMode("text");
  }
  if (e.key.toLowerCase() === "v") {
    setDrawMode("checkbox");
  }
  if (e.key.toLowerCase() === "d") {
    setDeleteMode(!deleteMode);
  }
  if (e.key === "Escape") {
    setDrawMode(null);
    setDeleteMode(false);
  }
});

async function initStorage() {
  storageMode = (await checkServerHealth()) ? "remote" : "local";
  renderTemplates();
}

initStorage().then(() => {
  importSharedTemplate();
});
