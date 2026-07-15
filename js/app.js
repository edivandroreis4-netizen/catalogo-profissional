import { APP_CONFIG } from "./config.js";
import { createPdfViewer } from "./pdf-viewer.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const MONEY_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

const state = {
  fornecedores: [],
  catalogos: [],
  clientes: [],
  favoritos: [],
  budgetItems: [],
  selectedPdfFile: null,
  selectedPdfName: "",
  searchTerm: "",
  deferredInstallPrompt: null
};

let db;
let uppyInstance = null;
let pdfViewer = null;

function createDatabase() {
  if (!window.Dexie) {
    throw new Error("Dexie.js não foi carregado. Verifique a conexão com a internet na primeira abertura do app.");
  }

  const database = new Dexie("CatalogoProfissionalDB");

  database.version(1).stores({
    fornecedores: "++id, nome, categoria, criadoEm",
    catalogos: "++id, fornecedorId, titulo, categoria, atualizadoEm",
    clientes: "++id, nome, telefone, criadoEm",
    favoritos: "++id, clienteId, catalogoId, criadoEm",
    orcamentos: "++id, clienteId, criadoEm"
  });

  return database;
}

function nowISO() {
  return new Date().toISOString();
}

function formatDate(dateValue) {
  if (!dateValue) return "Sem data";

  if (window.dayjs) {
    dayjs.locale("pt-br");
    return dayjs(dateValue).format("DD/MM/YYYY");
  }

  return new Date(dateValue).toLocaleDateString("pt-BR");
}

function formatFileSize(bytes = 0) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseTags(value = "") {
  return value
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
}

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function notify(message, type = "success") {
  if (window.Swal) {
    Swal.fire({
      text: message,
      icon: type,
      confirmButtonColor: "#18233f",
      timer: type === "success" ? 1700 : undefined,
      showConfirmButton: type !== "success"
    });
    return;
  }

  const toastRegion = $("#toastRegion");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  toastRegion.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function confirmAction({ title, text, confirmButtonText = "Confirmar" }) {
  if (window.Swal) {
    return Swal.fire({
      title,
      text,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText,
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#bd2c3a",
      cancelButtonColor: "#667085"
    }).then((result) => result.isConfirmed);
  }

  return Promise.resolve(window.confirm(`${title}\n${text}`));
}

function getZod() {
  return window.Zod || window.z;
}

function validateSupplier(data) {
  const z = getZod();

  if (!z) {
    if (!data.nome || data.nome.length < 2) return { success: false, message: "Informe o nome do fornecedor." };
    if (!data.categoria || data.categoria.length < 2) return { success: false, message: "Informe a categoria do fornecedor." };
    return { success: true };
  }

  const schema = z.object({
    nome: z.string().min(2, "Informe o nome do fornecedor."),
    categoria: z.string().min(2, "Informe a categoria do fornecedor."),
    telefone: z.string().optional(),
    observacao: z.string().optional()
  });

  const result = schema.safeParse(data);
  return result.success ? { success: true } : { success: false, message: result.error.issues[0].message };
}

function validateCatalog(data, isEditing) {
  const z = getZod();

  if (!z) {
    if (!data.fornecedorId) return { success: false, message: "Selecione um fornecedor." };
    if (!data.titulo || data.titulo.length < 2) return { success: false, message: "Informe o título do catálogo." };
    if (!data.categoria || data.categoria.length < 2) return { success: false, message: "Informe a categoria." };
    if (!isEditing && !state.selectedPdfFile) return { success: false, message: "Selecione um PDF." };
    return { success: true };
  }

  const schema = z.object({
    fornecedorId: z.number({ required_error: "Selecione um fornecedor." }).positive("Selecione um fornecedor."),
    titulo: z.string().min(2, "Informe o título do catálogo."),
    categoria: z.string().min(2, "Informe a categoria."),
    tags: z.array(z.string()).optional(),
    observacao: z.string().optional()
  });

  const result = schema.safeParse(data);

  if (!result.success) {
    return { success: false, message: result.error.issues[0].message };
  }

  if (!isEditing && !state.selectedPdfFile) {
    return { success: false, message: "Selecione um PDF." };
  }

  return { success: true };
}

function validateClient(data) {
  const z = getZod();

  if (!z) {
    if (!data.nome || data.nome.length < 2) return { success: false, message: "Informe o nome do cliente." };
    return { success: true };
  }

  const schema = z.object({
    nome: z.string().min(2, "Informe o nome do cliente."),
    telefone: z.string().optional(),
    observacao: z.string().optional()
  });

  const result = schema.safeParse(data);
  return result.success ? { success: true } : { success: false, message: result.error.issues[0].message };
}

async function refreshState() {
  state.fornecedores = await db.fornecedores.orderBy("nome").toArray();
  state.catalogos = await db.catalogos.orderBy("atualizadoEm").reverse().toArray();
  state.clientes = await db.clientes.orderBy("nome").toArray();
  state.favoritos = await db.favoritos.orderBy("criadoEm").reverse().toArray();

  renderAll();
}

function supplierById(id) {
  return state.fornecedores.find((supplier) => Number(supplier.id) === Number(id));
}

function catalogById(id) {
  return state.catalogos.find((catalog) => Number(catalog.id) === Number(id));
}

function clientById(id) {
  return state.clientes.find((client) => Number(client.id) === Number(id));
}

function getFilteredCatalogs() {
  if (!state.searchTerm) return state.catalogos;

  const searchableCatalogs = state.catalogos.map((catalog) => ({
    ...catalog,
    fornecedorNome: supplierById(catalog.fornecedorId)?.nome || ""
  }));

  if (window.Fuse) {
    const fuse = new Fuse(searchableCatalogs, {
      keys: ["titulo", "categoria", "tags", "fornecedorNome", "observacao"],
      threshold: 0.34,
      ignoreLocation: true
    });

    return fuse.search(state.searchTerm).map((result) => result.item);
  }

  const term = normalizeText(state.searchTerm);

  return searchableCatalogs.filter((catalog) => {
    const text = normalizeText([
      catalog.titulo,
      catalog.categoria,
      catalog.fornecedorNome,
      catalog.tags?.join(" "),
      catalog.observacao
    ].join(" "));

    return text.includes(term);
  });
}

function getFilteredSuppliers() {
  if (!state.searchTerm) return state.fornecedores;
  const term = normalizeText(state.searchTerm);
  return state.fornecedores.filter((supplier) => normalizeText(`${supplier.nome} ${supplier.categoria} ${supplier.observacao}`).includes(term));
}

function getFilteredClients() {
  if (!state.searchTerm) return state.clientes;
  const term = normalizeText(state.searchTerm);
  return state.clientes.filter((client) => normalizeText(`${client.nome} ${client.telefone} ${client.observacao}`).includes(term));
}

function renderStats() {
  $("#statFornecedores").textContent = state.fornecedores.length;
  $("#statCatalogos").textContent = state.catalogos.length;
  $("#statClientes").textContent = state.clientes.length;
  $("#statFavoritos").textContent = state.favoritos.length;
}

function createElement(tagName, { className = "", text = "" } = {}) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== "") element.textContent = String(text);
  return element;
}

function createTag(text) {
  return createElement("span", { className: "tag", text });
}

function createMeta(text, className = "meta") {
  return createElement("p", { className, text });
}

function createActionButton({ label, icon, variant = "ghost", dataKey, dataValue, privateAction = false }) {
  const button = createElement("button", {
    className: `button button--${variant}${privateAction ? " private-action" : ""}`
  });
  button.type = "button";
  button.dataset[dataKey] = String(dataValue);

  const iconElement = createElement("i", { className: `ph ${icon}` });
  iconElement.setAttribute("aria-hidden", "true");
  button.append(iconElement, document.createTextNode(label));
  return button;
}

function createItemHeader({ title, meta, tag }) {
  const header = createElement("header");
  const textGroup = createElement("div");
  textGroup.append(
    createElement("h3", { text: title }),
    createMeta(meta)
  );
  header.append(textGroup, createTag(tag));
  return header;
}

function renderSelectOptions(select, placeholder, items) {
  const currentValue = select.value;
  const options = [new Option(placeholder, "")]
    .concat(items.map((item) => new Option(item.label, String(item.value))));
  select.replaceChildren(...options);

  if (items.some((item) => String(item.value) === currentValue)) {
    select.value = currentValue;
  }
}

function renderSupplierOptions() {
  renderSelectOptions(
    $("#catalogSupplier"),
    "Selecione um fornecedor",
    state.fornecedores.map((supplier) => ({ value: supplier.id, label: supplier.nome }))
  );
}

function renderClientOptions() {
  renderSelectOptions(
    $("#budgetClient"),
    "Selecione um cliente",
    state.clientes.map((client) => ({ value: client.id, label: client.nome }))
  );
}

function renderSuppliers() {
  const container = $("#supplierList");
  const suppliers = getFilteredSuppliers();

  if (!suppliers.length) {
    container.className = "list empty-state";
    container.textContent = state.searchTerm ? "Nenhum fornecedor encontrado." : "Nenhum fornecedor cadastrado.";
    return;
  }

  container.className = "list";
  const fragment = document.createDocumentFragment();

  suppliers.forEach((supplier) => {
    const catalogCount = state.catalogos.filter((catalog) => Number(catalog.fornecedorId) === Number(supplier.id)).length;
    const article = createElement("article", { className: "list-item" });
    article.append(createItemHeader({
      title: supplier.nome,
      meta: `${supplier.categoria} • ${catalogCount} catálogo(s)`,
      tag: "Fornecedor"
    }));

    if (supplier.telefone) article.append(createMeta(`WhatsApp: ${supplier.telefone}`));
    if (supplier.observacao) article.append(createMeta(supplier.observacao, "private-note"));

    const actions = createElement("div", { className: "card-actions private-action" });
    actions.append(
      createActionButton({ label: "Editar", icon: "ph-pencil-simple", dataKey: "editSupplier", dataValue: supplier.id }),
      createActionButton({ label: "Excluir", icon: "ph-trash", variant: "danger", dataKey: "deleteSupplier", dataValue: supplier.id })
    );
    article.append(actions);
    fragment.append(article);
  });

  container.replaceChildren(fragment);
}

function renderCatalogs() {
  const container = $("#catalogList");
  const recent = $("#recentCatalogs");
  const catalogs = getFilteredCatalogs();

  renderCatalogGrid(container, catalogs, state.searchTerm ? "Nenhum catálogo encontrado." : "Nenhum catálogo adicionado.");
  renderCatalogGrid(recent, state.catalogos.slice(0, 4), "Nenhum catálogo adicionado ainda.");
}

function renderCatalogGrid(container, catalogs, emptyMessage) {
  if (!catalogs.length) {
    container.className = "catalog-grid empty-state";
    container.textContent = emptyMessage;
    return;
  }

  container.className = "catalog-grid";
  const fragment = document.createDocumentFragment();

  catalogs.forEach((catalog) => {
    const supplier = supplierById(catalog.fornecedorId);
    const article = createElement("article", { className: "catalog-card" });
    article.append(createItemHeader({
      title: catalog.titulo,
      meta: supplier?.nome || "Fornecedor removido",
      tag: "PDF"
    }));
    article.append(
      createMeta(`Categoria: ${catalog.categoria}`),
      createMeta(`Atualizado em ${formatDate(catalog.atualizadoEm)} • ${formatFileSize(catalog.fileSize)}`)
    );

    if (catalog.tags?.length) {
      const tags = createElement("div", { className: "tag-row" });
      catalog.tags.slice(0, 4).forEach((tag) => tags.append(createTag(tag)));
      article.append(tags);
    }

    if (catalog.observacao) article.append(createMeta(catalog.observacao, "private-note"));

    const actions = createElement("div", { className: "card-actions" });
    actions.append(
      createActionButton({ label: "Ver catálogo", icon: "ph-eye", variant: "primary", dataKey: "openPdf", dataValue: catalog.id }),
      createActionButton({ label: "Favoritar", icon: "ph-star", dataKey: "favoriteCatalog", dataValue: catalog.id }),
      createActionButton({ label: "Editar", icon: "ph-pencil-simple", dataKey: "editCatalog", dataValue: catalog.id, privateAction: true }),
      createActionButton({ label: "Excluir", icon: "ph-trash", variant: "danger", dataKey: "deleteCatalog", dataValue: catalog.id, privateAction: true })
    );
    article.append(actions);
    fragment.append(article);
  });

  container.replaceChildren(fragment);
}

function renderClients() {
  const container = $("#clientList");
  const clients = getFilteredClients();

  if (!clients.length) {
    container.className = "list empty-state";
    container.textContent = state.searchTerm ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado.";
    return;
  }

  container.className = "list";
  const fragment = document.createDocumentFragment();

  clients.forEach((client) => {
    const favCount = state.favoritos.filter((favorite) => Number(favorite.clienteId) === Number(client.id)).length;
    const article = createElement("article", { className: "list-item" });
    article.append(createItemHeader({
      title: client.nome,
      meta: client.telefone ? `WhatsApp: ${client.telefone}` : "Telefone não informado",
      tag: `${favCount} favorito(s)`
    }));

    if (client.observacao) article.append(createMeta(client.observacao));

    const actions = createElement("div", { className: "card-actions private-action" });
    actions.append(
      createActionButton({ label: "Editar", icon: "ph-pencil-simple", dataKey: "editClient", dataValue: client.id }),
      createActionButton({ label: "Excluir", icon: "ph-trash", variant: "danger", dataKey: "deleteClient", dataValue: client.id })
    );
    article.append(actions);
    fragment.append(article);
  });

  container.replaceChildren(fragment);
}

function renderFavorites() {
  const container = $("#favoritesList");

  if (!state.favoritos.length) {
    container.className = "list empty-state";
    container.textContent = "Nenhum favorito marcado.";
    return;
  }

  container.className = "list";
  const fragment = document.createDocumentFragment();

  state.favoritos.forEach((favorite) => {
    const catalog = catalogById(favorite.catalogoId);
    const client = clientById(favorite.clienteId);
    const supplier = catalog ? supplierById(catalog.fornecedorId) : null;
    const article = createElement("article", { className: "list-item" });

    article.append(
      createItemHeader({
        title: catalog?.titulo || "Catálogo removido",
        meta: `Cliente: ${client?.nome || "Cliente removido"}`,
        tag: "Favorito"
      }),
      createMeta(`Fornecedor: ${supplier?.nome || "-"} • Marcado em ${formatDate(favorite.criadoEm)}`)
    );

    if (favorite.observacao) article.append(createMeta(favorite.observacao));

    const actions = createElement("div", { className: "card-actions" });
    if (catalog) {
      actions.append(createActionButton({ label: "Ver catálogo", icon: "ph-eye", variant: "primary", dataKey: "openPdf", dataValue: catalog.id }));
    }
    actions.append(createActionButton({
      label: "Remover",
      icon: "ph-trash",
      variant: "danger",
      dataKey: "deleteFavorite",
      dataValue: favorite.id,
      privateAction: true
    }));
    article.append(actions);
    fragment.append(article);
  });

  container.replaceChildren(fragment);
}

function renderBudgetItems() {
  const container = $("#budgetItems");
  const total = state.budgetItems.reduce((sum, item) => sum + Number(item.valor), 0);
  $("#budgetTotal").textContent = MONEY_FORMATTER.format(total);

  if (!state.budgetItems.length) {
    container.className = "list empty-state";
    container.textContent = "Nenhum item adicionado.";
    return;
  }

  container.className = "list";
  const fragment = document.createDocumentFragment();

  state.budgetItems.forEach((item, index) => {
    const article = createElement("article", { className: "list-item" });
    const header = createElement("header");
    const textGroup = createElement("div");
    textGroup.append(
      createElement("h3", { text: item.produto }),
      createMeta(item.origem || "Sem origem informada")
    );
    header.append(textGroup, createElement("strong", { text: MONEY_FORMATTER.format(Number(item.valor)) }));

    const actions = createElement("div", { className: "card-actions" });
    actions.append(createActionButton({
      label: "Remover",
      icon: "ph-trash",
      variant: "danger",
      dataKey: "removeBudgetItem",
      dataValue: index
    }));

    article.append(header, actions);
    fragment.append(article);
  });

  container.replaceChildren(fragment);
}

function renderAll() {
  renderStats();
  renderSupplierOptions();
  renderClientOptions();
  renderSuppliers();
  renderCatalogs();
  renderClients();
  renderFavorites();
  renderBudgetItems();
}


function setRoute(route) {
  $$(".page").forEach((page) => page.classList.toggle("active", page.id === route));
  $$(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.route === route));

  const activeButton = $(`.nav-item[data-route="${route}"] span`);
  $("#pageTitle").textContent = activeButton?.textContent || "Painel";
  $("#conteudo").focus({ preventScroll: true });
}

function setupNavigation() {
  $$(".nav-item").forEach((button) => {
    button.addEventListener("click", () => setRoute(button.dataset.route));
  });
}

function setupSearch() {
  $("#globalSearch").addEventListener("input", (event) => {
    state.searchTerm = event.target.value.trim();
    renderSuppliers();
    renderCatalogs();
    renderClients();
  });
}

function setupClientMode() {
  const toggle = $("#clientModeToggle");
  const compactButton = $("#clientModeCompactButton");
  const compactLabel = compactButton?.querySelector("span");
  const compactIcon = compactButton?.querySelector("i");
  const sidebarCard = $("#clientModeSidebarCard");
  const sidebarLabel = $("#clientModeSidebarLabel");
  const storageKey = "catalogoProfissionalClientMode";

  function applyClientMode(enabled, { announce = false } = {}) {
    document.body.classList.toggle("client-mode", enabled);
    toggle.checked = enabled;
    sidebarCard?.classList.toggle("is-active", enabled);

    if (sidebarLabel) {
      sidebarLabel.textContent = enabled ? "Modo cliente ativo" : "Modo cliente";
    }

    if (compactButton) {
      compactButton.classList.toggle("is-active", enabled);
      compactButton.setAttribute("aria-pressed", String(enabled));
      compactButton.setAttribute(
        "aria-label",
        enabled ? "Desativar modo cliente" : "Ativar modo cliente"
      );
    }

    if (compactLabel) {
      compactLabel.textContent = enabled ? "Cliente ativo" : "Modo cliente";
    }

    if (compactIcon) {
      compactIcon.className = enabled ? "ph ph-eye" : "ph ph-eye-slash";
    }

    localStorage.setItem(storageKey, String(enabled));

    if (announce) {
      notify(enabled ? "Modo cliente ativado." : "Modo vendedor ativado.");
    }
  }

  const saved = localStorage.getItem(storageKey) === "true";
  applyClientMode(saved);

  toggle.addEventListener("change", () => {
    applyClientMode(toggle.checked, { announce: true });
  });

  compactButton?.addEventListener("click", () => {
    applyClientMode(!document.body.classList.contains("client-mode"), { announce: true });
  });
}

function setupUppy() {
  const fallbackInput = $("#catalogFileFallback");
  const selectedPdfName = $("#selectedPdfName");

  fallbackInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    const accepted = await setSelectedPdf(file);

    if (!accepted) {
      fallbackInput.value = "";
    }
  });

  if (!window.Uppy) {
    const fallbackMessage = createMeta("Uppy não carregou. Use o seletor de arquivo abaixo.");
    $("#uppyDashboard").replaceChildren(fallbackMessage);
    return;
  }

  uppyInstance = new Uppy.Uppy({
    autoProceed: false,
    restrictions: {
      maxNumberOfFiles: 1,
      maxFileSize: APP_CONFIG.MAX_PDF_SIZE,
      allowedFileTypes: [".pdf", "application/pdf"]
    },
    locale: {
      strings: {
        dropPasteFiles: "Arraste o PDF ou %{browseFiles}",
        browseFiles: "toque para selecionar",
        exceedsSize: "%{file} excede o limite permitido de %{size}",
        youCanOnlyUploadFileTypes: "Selecione apenas arquivos PDF.",
        youCanOnlyUploadX: "Selecione apenas %{smart_count} arquivo.",
        failedToUpload: "Falha ao adicionar %{file}."
      }
    }
  });

  uppyInstance.use(Uppy.Dashboard, {
    inline: true,
    target: "#uppyDashboard",
    height: 250,
    proudlyDisplayPoweredByUppy: false,
    note: `PDF de até ${APP_CONFIG.MAX_PDF_SIZE_MB} MB, conforme o espaço disponível no dispositivo.`
  });

  $("#uppyDashboard").closest(".upload-box")?.classList.add("uppy-ready");

  uppyInstance.on("file-added", async (file) => {
    const accepted = await setSelectedPdf(file.data);

    if (!accepted && uppyInstance.getFile(file.id)) {
      uppyInstance.removeFile(file.id);
    }
  });

  uppyInstance.on("restriction-failed", (_file, error) => {
    notify(error?.message || "O arquivo não atende aos requisitos de upload.", "error");
  });

  uppyInstance.on("file-removed", () => {
    state.selectedPdfFile = null;
    state.selectedPdfName = "";
    selectedPdfName.textContent = "Nenhum PDF selecionado.";
  });
}

async function hasStorageForPdf(file) {
  if (!navigator.storage?.estimate) return true;

  try {
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    if (!quota) return true;

    const available = Math.max(0, quota - usage);
    const required = Math.ceil(
      file.size * APP_CONFIG.STORAGE_OVERHEAD_FACTOR + APP_CONFIG.STORAGE_SAFETY_MARGIN
    );

    if (available < required) {
      notify(
        `Espaço insuficiente para salvar este PDF. Disponível: ${formatFileSize(available)}. Necessário aproximadamente: ${formatFileSize(required)}.`,
        "error"
      );
      return false;
    }
  } catch (error) {
    console.warn("Não foi possível estimar o armazenamento disponível.", error);
  }

  return true;
}

async function requestPersistentStorageForLargePdf(file) {
  if (file.size < APP_CONFIG.LARGE_PDF_WARNING_SIZE || !navigator.storage?.persist) return;

  try {
    const alreadyPersistent = await navigator.storage.persisted?.();
    if (!alreadyPersistent) await navigator.storage.persist();
  } catch (error) {
    console.warn("Não foi possível solicitar armazenamento persistente.", error);
  }
}

async function setSelectedPdf(file) {
  if (!file) return false;

  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");

  if (!isPdf) {
    notify("Selecione apenas arquivos PDF.", "error");
    return false;
  }

  if (file.size > APP_CONFIG.MAX_PDF_SIZE) {
    notify(`O PDF precisa ter no máximo ${APP_CONFIG.MAX_PDF_SIZE_MB} MB.`, "error");
    return false;
  }

  if (!(await hasStorageForPdf(file))) return false;

  await requestPersistentStorageForLargePdf(file);

  state.selectedPdfFile = file;
  state.selectedPdfName = file.name;
  $("#selectedPdfName").textContent = `${file.name} • ${formatFileSize(file.size)}`;

  if (file.size >= APP_CONFIG.LARGE_PDF_WARNING_SIZE) {
    notify("PDF grande selecionado. O salvamento e a primeira abertura podem levar alguns segundos.", "info");
  }

  return true;
}

function clearSelectedPdf() {
  state.selectedPdfFile = null;
  state.selectedPdfName = "";
  $("#selectedPdfName").textContent = "Nenhum PDF selecionado.";
  $("#catalogFileFallback").value = "";

  if (uppyInstance) {
    uppyInstance.cancelAll();
  }
}

function setupForms() {
  $("#supplierForm").addEventListener("submit", handleSupplierSubmit);
  $("#clientForm").addEventListener("submit", handleClientSubmit);
  $("#catalogForm").addEventListener("submit", handleCatalogSubmit);
  $("#clearSupplierForm").addEventListener("click", clearSupplierForm);
  $("#clearClientForm").addEventListener("click", clearClientForm);
  $("#clearCatalogForm").addEventListener("click", clearCatalogForm);
}

async function handleSupplierSubmit(event) {
  event.preventDefault();

  const id = $("#supplierId").value;
  const data = {
    nome: $("#supplierName").value.trim(),
    categoria: $("#supplierCategory").value.trim(),
    telefone: $("#supplierPhone").value.trim(),
    observacao: $("#supplierNotes").value.trim()
  };

  const validation = validateSupplier(data);

  if (!validation.success) {
    notify(validation.message, "error");
    return;
  }

  if (id) {
    await db.fornecedores.update(Number(id), data);
    notify("Fornecedor atualizado com sucesso.");
  } else {
    await db.fornecedores.add({ ...data, criadoEm: nowISO() });
    notify("Fornecedor cadastrado com sucesso.");
  }

  clearSupplierForm();
  await refreshState();
}

async function handleClientSubmit(event) {
  event.preventDefault();

  const id = $("#clientId").value;
  const data = {
    nome: $("#clientName").value.trim(),
    telefone: $("#clientPhone").value.trim(),
    observacao: $("#clientNotes").value.trim()
  };

  const validation = validateClient(data);

  if (!validation.success) {
    notify(validation.message, "error");
    return;
  }

  if (id) {
    await db.clientes.update(Number(id), data);
    notify("Cliente atualizado com sucesso.");
  } else {
    await db.clientes.add({ ...data, criadoEm: nowISO() });
    notify("Cliente cadastrado com sucesso.");
  }

  clearClientForm();
  await refreshState();
}

async function handleCatalogSubmit(event) {
  event.preventDefault();

  const id = $("#catalogId").value;
  const fornecedorId = Number($("#catalogSupplier").value);
  const data = {
    fornecedorId,
    titulo: $("#catalogTitle").value.trim(),
    categoria: $("#catalogCategory").value.trim(),
    tags: parseTags($("#catalogTags").value),
    observacao: $("#catalogNotes").value.trim(),
    atualizadoEm: nowISO()
  };

  const validation = validateCatalog(data, Boolean(id));

  if (!validation.success) {
    notify(validation.message, "error");
    return;
  }

  if (state.selectedPdfFile) {
    data.pdfBlob = state.selectedPdfFile;
    data.fileName = state.selectedPdfFile.name;
    data.fileType = state.selectedPdfFile.type;
    data.fileSize = state.selectedPdfFile.size;
  }

  try {
    if (id) {
      await db.catalogos.update(Number(id), data);
      notify("Catálogo atualizado com sucesso.");
    } else {
      await db.catalogos.add({ ...data, criadoEm: nowISO() });
      notify("Catálogo salvo com sucesso.");
    }

    clearCatalogForm();
    await refreshState();
  } catch (error) {
    console.error("Erro ao salvar catálogo:", error);

    if (error?.name === "QuotaExceededError" || /quota|storage/i.test(error?.message || "")) {
      notify("Não há espaço suficiente no dispositivo para salvar este PDF. Remova catálogos antigos ou libere armazenamento e tente novamente.", "error");
      return;
    }

    notify("Não foi possível salvar o catálogo. Verifique o arquivo e tente novamente.", "error");
  }
}

function clearSupplierForm() {
  $("#supplierId").value = "";
  $("#supplierForm").reset();
}

function clearClientForm() {
  $("#clientId").value = "";
  $("#clientForm").reset();
}

function clearCatalogForm() {
  $("#catalogId").value = "";
  $("#catalogForm").reset();
  clearSelectedPdf();
}

function setupDelegatedActions() {
  document.body.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.editSupplier) await editSupplier(Number(button.dataset.editSupplier));
    if (button.dataset.deleteSupplier) await deleteSupplier(Number(button.dataset.deleteSupplier));
    if (button.dataset.editClient) await editClient(Number(button.dataset.editClient));
    if (button.dataset.deleteClient) await deleteClient(Number(button.dataset.deleteClient));
    if (button.dataset.editCatalog) await editCatalog(Number(button.dataset.editCatalog));
    if (button.dataset.deleteCatalog) await deleteCatalog(Number(button.dataset.deleteCatalog));
    if (button.dataset.openPdf) await openPdf(Number(button.dataset.openPdf), button);
    if (button.dataset.favoriteCatalog) await favoriteCatalog(Number(button.dataset.favoriteCatalog));
    if (button.dataset.deleteFavorite) await deleteFavorite(Number(button.dataset.deleteFavorite));
    if (button.dataset.removeBudgetItem) removeBudgetItem(Number(button.dataset.removeBudgetItem));
  });
}

async function editSupplier(id) {
  const supplier = await db.fornecedores.get(id);
  if (!supplier) return;

  setRoute("fornecedores");
  $("#supplierId").value = supplier.id;
  $("#supplierName").value = supplier.nome;
  $("#supplierCategory").value = supplier.categoria;
  $("#supplierPhone").value = supplier.telefone || "";
  $("#supplierNotes").value = supplier.observacao || "";
  $("#supplierName").focus();
}

async function deleteSupplier(id) {
  const confirmed = await confirmAction({
    title: "Excluir fornecedor?",
    text: "Os catálogos deste fornecedor também serão removidos.",
    confirmButtonText: "Excluir"
  });

  if (!confirmed) return;

  const catalogs = await db.catalogos.where("fornecedorId").equals(id).toArray();
  const catalogIds = catalogs.map((catalog) => catalog.id);

  await db.transaction("rw", db.fornecedores, db.catalogos, db.favoritos, async () => {
    await db.fornecedores.delete(id);
    await db.catalogos.where("fornecedorId").equals(id).delete();

    for (const catalogId of catalogIds) {
      await db.favoritos.where("catalogoId").equals(catalogId).delete();
    }
  });

  notify("Fornecedor removido.");
  await refreshState();
}

async function editClient(id) {
  const client = await db.clientes.get(id);
  if (!client) return;

  setRoute("clientes");
  $("#clientId").value = client.id;
  $("#clientName").value = client.nome;
  $("#clientPhone").value = client.telefone || "";
  $("#clientNotes").value = client.observacao || "";
  $("#clientName").focus();
}

async function deleteClient(id) {
  const confirmed = await confirmAction({
    title: "Excluir cliente?",
    text: "Os favoritos desse cliente também serão removidos.",
    confirmButtonText: "Excluir"
  });

  if (!confirmed) return;

  await db.transaction("rw", db.clientes, db.favoritos, async () => {
    await db.clientes.delete(id);
    await db.favoritos.where("clienteId").equals(id).delete();
  });

  notify("Cliente removido.");
  await refreshState();
}

async function editCatalog(id) {
  const catalog = await db.catalogos.get(id);
  if (!catalog) return;

  setRoute("catalogos");
  $("#catalogId").value = catalog.id;
  $("#catalogSupplier").value = catalog.fornecedorId;
  $("#catalogTitle").value = catalog.titulo;
  $("#catalogCategory").value = catalog.categoria;
  $("#catalogTags").value = catalog.tags?.join(", ") || "";
  $("#catalogNotes").value = catalog.observacao || "";
  $("#selectedPdfName").textContent = catalog.fileName ? `PDF atual: ${catalog.fileName}` : "Nenhum PDF selecionado.";
  $("#catalogTitle").focus();
}

async function deleteCatalog(id) {
  const confirmed = await confirmAction({
    title: "Excluir catálogo?",
    text: "O PDF e os favoritos associados serão removidos deste navegador.",
    confirmButtonText: "Excluir"
  });

  if (!confirmed) return;

  await db.transaction("rw", db.catalogos, db.favoritos, async () => {
    await db.catalogos.delete(id);
    await db.favoritos.where("catalogoId").equals(id).delete();
  });

  notify("Catálogo removido.");
  await refreshState();
}

async function favoriteCatalog(catalogId) {
  if (!state.clientes.length) {
    notify("Cadastre um cliente antes de marcar favoritos.", "error");
    setRoute("clientes");
    return;
  }

  const catalog = catalogById(catalogId);
  if (!catalog) return;

  let clientId = state.clientes[0].id;
  let observacao = "";

  if (window.Swal) {
    const options = state.clientes.reduce((acc, client) => {
      acc[client.id] = client.nome;
      return acc;
    }, {});

    const result = await Swal.fire({
      title: "Favoritar catálogo",
      html: `<p style="margin-top:0">Escolha o cliente para vincular este catálogo.</p>`,
      input: "select",
      inputOptions: options,
      inputValue: String(clientId),
      showCancelButton: true,
      confirmButtonText: "Marcar favorito",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#18233f"
    });

    if (!result.isConfirmed) return;
    clientId = Number(result.value);
  }

  const alreadyExists = await db.favoritos
    .where("clienteId")
    .equals(Number(clientId))
    .filter((favorite) => Number(favorite.catalogoId) === Number(catalogId))
    .first()
    .catch(() => null);

  if (alreadyExists) {
    notify("Este catálogo já está nos favoritos desse cliente.", "info");
    return;
  }

  await db.favoritos.add({
    clienteId: Number(clientId),
    catalogoId: Number(catalogId),
    observacao,
    criadoEm: nowISO()
  });

  notify("Catálogo adicionado aos favoritos.");
  await refreshState();
}

async function deleteFavorite(id) {
  await db.favoritos.delete(id);
  notify("Favorito removido.");
  await refreshState();
}

async function openPdf(catalogId, triggerElement = document.activeElement) {
  const catalog = await db.catalogos.get(catalogId);

  if (!catalog?.pdfBlob) {
    notify("PDF não encontrado neste navegador.", "error");
    return;
  }

  await pdfViewer.open({
    blob: catalog.pdfBlob,
    title: catalog.titulo,
    triggerElement
  });
}

function setupPdfModal() {
  pdfViewer = createPdfViewer({ notify });
}

function setupBudget() {
  $("#addBudgetItem").addEventListener("click", addBudgetItem);
  $("#generateBudget").addEventListener("click", generateBudgetPdf);
  $("#sendWhatsapp").addEventListener("click", sendBudgetWhatsapp);
}

function addBudgetItem() {
  const produto = $("#budgetProduct").value.trim();
  const origem = $("#budgetSource").value.trim();
  const valor = Number($("#budgetValue").value);

  if (!produto) {
    notify("Informe a descrição do produto.", "error");
    return;
  }

  if (!Number.isFinite(valor) || valor <= 0) {
    notify("Informe um valor válido.", "error");
    return;
  }

  state.budgetItems.push({ produto, origem, valor });
  $("#budgetProduct").value = "";
  $("#budgetSource").value = "";
  $("#budgetValue").value = "";
  renderBudgetItems();
}

function removeBudgetItem(index) {
  state.budgetItems.splice(index, 1);
  renderBudgetItems();
}

function getSelectedBudgetClient() {
  const clientId = Number($("#budgetClient").value);
  return clientById(clientId);
}

async function generateBudgetPdf() {
  const client = getSelectedBudgetClient();

  if (!client) {
    notify("Selecione um cliente para gerar o orçamento.", "error");
    return;
  }

  if (!state.budgetItems.length) {
    notify("Adicione pelo menos um item ao orçamento.", "error");
    return;
  }

  if (!window.jspdf?.jsPDF) {
    notify("jsPDF não carregou. Verifique a conexão e tente novamente.", "error");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const total = state.budgetItems.reduce((sum, item) => sum + Number(item.valor), 0);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Catálogo Profissional", 20, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Orçamento gerado em ${formatDate(nowISO())}`, 20, 30);
  doc.text(`Cliente: ${client.nome}`, 20, 42);
  if (client.telefone) doc.text(`WhatsApp: ${client.telefone}`, 20, 50);

  let y = 68;
  doc.setFont("helvetica", "bold");
  doc.text("Itens", 20, y);
  y += 10;

  doc.setFont("helvetica", "normal");
  state.budgetItems.forEach((item, index) => {
    const line = `${index + 1}. ${item.produto}`;
    const source = item.origem ? `Origem: ${item.origem}` : "Origem: não informada";
    const value = MONEY_FORMATTER.format(Number(item.valor));

    if (y > 260) {
      doc.addPage();
      y = 20;
    }

    doc.text(line, 20, y);
    y += 7;
    doc.text(source, 20, y);
    doc.text(value, 150, y);
    y += 10;
  });

  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(`Total: ${MONEY_FORMATTER.format(total)}`, 20, y);

  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Observação: valores sujeitos à confirmação de disponibilidade, prazo e condições comerciais.", 20, y, { maxWidth: 170 });

  const fileName = `orcamento-${client.nome.toLowerCase().replace(/\s+/g, "-")}.pdf`;
  doc.save(fileName);

  await db.orcamentos.add({
    clienteId: client.id,
    itens: state.budgetItems,
    total,
    criadoEm: nowISO()
  });

  notify("Orçamento em PDF gerado com sucesso.");
}

function sendBudgetWhatsapp() {
  const client = getSelectedBudgetClient();

  if (!client) {
    notify("Selecione um cliente para enviar o resumo.", "error");
    return;
  }

  if (!state.budgetItems.length) {
    notify("Adicione itens ao orçamento antes de enviar.", "error");
    return;
  }

  const total = state.budgetItems.reduce((sum, item) => sum + Number(item.valor), 0);
  const itemsText = state.budgetItems
    .map((item, index) => `${index + 1}. ${item.produto} - ${MONEY_FORMATTER.format(Number(item.valor))}`)
    .join("\n");

  const message = `Olá, ${client.nome}. Segue o resumo do orçamento:\n\n${itemsText}\n\nTotal: ${MONEY_FORMATTER.format(total)}\n\nValores sujeitos à confirmação de disponibilidade, prazo e condições comerciais.`;
  const url = `https://wa.me/${client.telefone ? `55${client.telefone.replace(/\D/g, "")}` : ""}?text=${encodeURIComponent(message)}`;

  window.open(url, "_blank", "noopener,noreferrer");
}

function isStandalonePwa() {
  return window.matchMedia?.("(display-mode: standalone)").matches
    || window.matchMedia?.("(display-mode: fullscreen)").matches
    || window.navigator.standalone === true
    || document.referrer.startsWith("android-app://");
}

function setupPwaInstall() {
  const installButton = $("#installButton");
  const storageKey = APP_CONFIG.PWA_INSTALL_STORAGE_KEY;

  const hideInstallButton = () => {
    installButton.hidden = true;
    installButton.setAttribute("aria-hidden", "true");
  };

  const showInstallButton = () => {
    installButton.hidden = false;
    installButton.removeAttribute("aria-hidden");
  };

  const markAsInstalled = () => {
    localStorage.setItem(storageKey, "true");
    state.deferredInstallPrompt = null;
    hideInstallButton();
  };

  const hasInstalledFlag = localStorage.getItem(storageKey) === "true";

  if (isStandalonePwa()) {
    markAsInstalled();
  } else if (hasInstalledFlag) {
    hideInstallButton();
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();

    if (isStandalonePwa() || localStorage.getItem(storageKey) === "true") {
      hideInstallButton();
      return;
    }

    state.deferredInstallPrompt = event;
    showInstallButton();
  });

  window.addEventListener("appinstalled", () => {
    markAsInstalled();
    notify("Aplicativo instalado com sucesso.");
  });

  installButton.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) {
      hideInstallButton();
      return;
    }

    state.deferredInstallPrompt.prompt();
    const choice = await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    hideInstallButton();

    if (choice.outcome === "accepted") {
      markAsInstalled();
    }
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {
      notify("Não foi possível registrar o service worker.", "error");
    });
  }
}

async function seedInitialData() {
  const supplierCount = await db.fornecedores.count();
  if (supplierCount > 0) return;

  await db.fornecedores.bulkAdd([
    {
      nome: "Fornecedor Demonstração",
      categoria: "Móveis planejados",
      telefone: "71999999999",
      observacao: "Exemplo para testar o fluxo. Substitua pelos fornecedores reais.",
      criadoEm: nowISO()
    }
  ]);
}

async function init() {
  try {
    db = createDatabase();
    setupNavigation();
    setupSearch();
    setupClientMode();
    setupUppy();
    setupForms();
    setupDelegatedActions();
    setupPdfModal();
    setupBudget();
    setupPwaInstall();

    await seedInitialData();
    await refreshState();
  } catch (error) {
    console.error(error);
    notify(error.message || "Erro ao iniciar o aplicativo.", "error");
  }
}

document.addEventListener("DOMContentLoaded", init);
