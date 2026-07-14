import { APP_CONFIG } from "./config.js";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "a[href]",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function friendlyPdfError(error) {
  const name = error?.name || "";

  if (name === "InvalidPDFException") {
    return "Este arquivo não é um PDF válido ou está corrompido.";
  }

  if (name === "PasswordException") {
    return "Não foi possível abrir o PDF protegido com a senha informada.";
  }

  if (name === "MissingPDFException") {
    return "O arquivo PDF não foi encontrado neste dispositivo.";
  }

  if (name === "UnexpectedResponseException") {
    return "O PDF não pôde ser carregado. Verifique o arquivo e tente novamente.";
  }

  return "Não foi possível abrir este PDF. O arquivo pode estar inválido, corrompido ou protegido.";
}

export function createPdfViewer({ notify }) {
  const elements = {
    modal: document.querySelector("#pdfModal"),
    content: document.querySelector("#pdfModalContent"),
    title: document.querySelector("#pdfTitle"),
    close: document.querySelector("#closePdfModal"),
    previous: document.querySelector("#prevPage"),
    next: document.querySelector("#nextPage"),
    pageInput: document.querySelector("#pdfPageInput"),
    pageGo: document.querySelector("#pdfPageGo"),
    pageTotal: document.querySelector("#pdfPageTotal"),
    pageInfo: document.querySelector("#pdfPageInfo"),
    zoomOut: document.querySelector("#pdfZoomOut"),
    zoomIn: document.querySelector("#pdfZoomIn"),
    zoomReset: document.querySelector("#pdfZoomReset"),
    zoomValue: document.querySelector("#pdfZoomValue"),
    viewer: document.querySelector("#pdfViewer"),
    canvas: document.querySelector("#pdfCanvas"),
    status: document.querySelector("#pdfStatus"),
    statusText: document.querySelector("#pdfStatusText"),
    statusSpinner: document.querySelector("#pdfStatusSpinner")
  };

  const missingElement = Object.entries(elements).find(([, element]) => !element);
  if (missingElement) {
    throw new Error(`Elemento obrigatório do visualizador não encontrado: ${missingElement[0]}`);
  }

  const viewerState = {
    pdfDoc: null,
    loadingTask: null,
    renderTask: null,
    renderRequestId: 0,
    currentPage: 1,
    zoomFactor: 1,
    fitScale: 1,
    lastContainerWidth: 0,
    triggerElement: null,
    resizeTimer: null,
    passwordCancelled: false,
    isOpen: false
  };

  function isPdfJsAvailable() {
    return Boolean(window.pdfjsLib?.getDocument);
  }

  function setControlsEnabled(enabled) {
    elements.pageInput.disabled = !enabled;
    elements.pageGo.disabled = !enabled;
    elements.zoomOut.disabled = !enabled;
    elements.zoomIn.disabled = !enabled;
    elements.zoomReset.disabled = !enabled;
    elements.previous.disabled = !enabled || viewerState.currentPage <= 1;
    elements.next.disabled = !enabled || !viewerState.pdfDoc || viewerState.currentPage >= viewerState.pdfDoc.numPages;
  }

  function setStatus(message, { visible = true, loading = false, error = false } = {}) {
    elements.status.hidden = !visible;
    elements.status.dataset.state = error ? "error" : loading ? "loading" : "info";
    elements.statusText.textContent = message;
    elements.statusSpinner.hidden = !loading;
  }

  function hideStatus() {
    elements.status.hidden = true;
    elements.statusSpinner.hidden = true;
  }

  function updateToolbar() {
    const hasDocument = Boolean(viewerState.pdfDoc);
    const totalPages = viewerState.pdfDoc?.numPages || 1;
    const percentage = Math.round(viewerState.zoomFactor * 100);

    elements.pageInput.disabled = !hasDocument;
    elements.pageGo.disabled = !hasDocument;
    elements.pageInput.value = String(viewerState.currentPage);
    elements.pageInput.max = String(totalPages);
    elements.pageInput.setAttribute("aria-valuemax", String(totalPages));
    elements.pageInput.setAttribute("aria-valuenow", String(viewerState.currentPage));
    elements.pageInput.removeAttribute("aria-invalid");
    elements.pageTotal.textContent = String(totalPages);
    elements.pageInfo.textContent = `Página ${viewerState.currentPage} de ${totalPages}`;
    elements.zoomValue.textContent = `${percentage}%`;
    elements.zoomOut.disabled = !viewerState.pdfDoc || viewerState.zoomFactor <= APP_CONFIG.PDF_VIEWER.MIN_ZOOM;
    elements.zoomIn.disabled = !viewerState.pdfDoc || viewerState.zoomFactor >= APP_CONFIG.PDF_VIEWER.MAX_ZOOM;
    elements.zoomReset.disabled = !viewerState.pdfDoc || viewerState.zoomFactor === 1;
    elements.previous.disabled = !viewerState.pdfDoc || viewerState.currentPage <= 1;
    elements.next.disabled = !viewerState.pdfDoc || viewerState.currentPage >= totalPages;
  }

  function cancelRender() {
    if (!viewerState.renderTask) return;

    try {
      viewerState.renderTask.cancel();
    } catch {
      // A tarefa já pode ter sido finalizada pelo PDF.js.
    }

    viewerState.renderTask = null;
  }

  function getAvailableViewerWidth() {
    const styles = window.getComputedStyle(elements.viewer);
    const horizontalPadding = Number.parseFloat(styles.paddingLeft || "0") + Number.parseFloat(styles.paddingRight || "0");
    return Math.max(240, elements.viewer.clientWidth - horizontalPadding - 4);
  }

  function getOutputScale(viewport) {
    const preferredScale = clamp(
      window.devicePixelRatio || 1,
      1,
      APP_CONFIG.PDF_VIEWER.MAX_DEVICE_PIXEL_RATIO
    );
    const preferredPixels = viewport.width * viewport.height * preferredScale * preferredScale;

    if (preferredPixels <= APP_CONFIG.PDF_VIEWER.MAX_CANVAS_PIXELS) {
      return preferredScale;
    }

    const safeScale = Math.sqrt(APP_CONFIG.PDF_VIEWER.MAX_CANVAS_PIXELS / (viewport.width * viewport.height));
    return Math.max(0.25, Math.min(preferredScale, safeScale));
  }

  async function requestPassword(updatePassword, reason) {
    const incorrectPassword = reason === window.pdfjsLib?.PasswordResponses?.INCORRECT_PASSWORD;
    const title = incorrectPassword ? "Senha incorreta" : "PDF protegido";
    const text = incorrectPassword
      ? "A senha informada não abriu o arquivo. Tente novamente."
      : "Digite a senha para abrir este catálogo.";

    let password = "";

    if (window.Swal) {
      const result = await window.Swal.fire({
        title,
        text,
        input: "password",
        inputLabel: "Senha do PDF",
        inputPlaceholder: "Digite a senha",
        inputAttributes: {
          autocomplete: "current-password",
          autocapitalize: "off"
        },
        showCancelButton: true,
        confirmButtonText: "Abrir PDF",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#18233f",
        inputValidator: (value) => value ? undefined : "Informe a senha do PDF."
      });

      if (result.isConfirmed) password = result.value;
    } else {
      password = window.prompt(`${title}\n${text}`) || "";
    }

    if (password) {
      updatePassword(password);
      return;
    }

    viewerState.passwordCancelled = true;
    setStatus("A abertura do PDF protegido foi cancelada.", { error: true });

    try {
      await viewerState.loadingTask?.destroy();
    } catch {
      // Nada adicional é necessário ao cancelar.
    }
  }

  async function renderCurrentPage({ announce = false } = {}) {
    if (!viewerState.pdfDoc || !viewerState.isOpen) return;

    const requestId = ++viewerState.renderRequestId;
    cancelRender();
    setStatus(`Carregando página ${viewerState.currentPage}…`, { loading: true });
    setControlsEnabled(false);

    try {
      const page = await viewerState.pdfDoc.getPage(viewerState.currentPage);
      if (requestId !== viewerState.renderRequestId || !viewerState.isOpen) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const availableWidth = getAvailableViewerWidth();
      viewerState.lastContainerWidth = availableWidth;
      viewerState.fitScale = clamp(
        availableWidth / baseViewport.width,
        0.25,
        APP_CONFIG.PDF_VIEWER.MAX_FIT_SCALE
      );

      const cssScale = viewerState.fitScale * viewerState.zoomFactor;
      const viewport = page.getViewport({ scale: cssScale });
      const outputScale = getOutputScale(viewport);
      const context = elements.canvas.getContext("2d", { alpha: false });

      elements.canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
      elements.canvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
      elements.canvas.style.width = `${Math.floor(viewport.width)}px`;
      elements.canvas.style.height = `${Math.floor(viewport.height)}px`;

      const renderContext = {
        canvasContext: context,
        viewport,
        transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0],
        background: "rgb(255, 255, 255)"
      };

      viewerState.renderTask = page.render(renderContext);
      await viewerState.renderTask.promise;

      if (requestId !== viewerState.renderRequestId || !viewerState.isOpen) return;

      viewerState.renderTask = null;
      hideStatus();
      updateToolbar();

      if (announce) {
        elements.pageInfo.textContent = `Página ${viewerState.currentPage} de ${viewerState.pdfDoc.numPages} aberta`;
      }
    } catch (error) {
      if (error?.name === "RenderingCancelledException") return;
      console.error("Erro ao renderizar página do PDF:", error);
      setStatus("Não foi possível renderizar esta página do catálogo.", { error: true });
      notify("Não foi possível renderizar esta página do PDF.", "error");
      updateToolbar();
    }
  }

  async function goToPage(value, { focusCanvas = false } = {}) {
    if (!viewerState.pdfDoc) return;

    const requestedPage = Number(value);
    const totalPages = viewerState.pdfDoc.numPages;

    if (!Number.isInteger(requestedPage) || requestedPage < 1 || requestedPage > totalPages) {
      elements.pageInput.setAttribute("aria-invalid", "true");
      elements.pageInput.value = String(viewerState.currentPage);
      const message = `Informe uma página entre 1 e ${totalPages}.`;
      setStatus(message, { error: true });
      notify(message, "error");
      elements.pageInput.focus();
      elements.pageInput.select();
      return;
    }

    if (requestedPage === viewerState.currentPage) {
      elements.pageInput.removeAttribute("aria-invalid");
      hideStatus();
      return;
    }

    viewerState.currentPage = requestedPage;
    elements.viewer.scrollTo({ top: 0, left: 0, behavior: "auto" });
    await renderCurrentPage({ announce: true });

    if (focusCanvas) elements.canvas.focus({ preventScroll: true });
  }

  async function changeZoom(delta) {
    if (!viewerState.pdfDoc) return;

    const nextZoom = clamp(
      Number((viewerState.zoomFactor + delta).toFixed(2)),
      APP_CONFIG.PDF_VIEWER.MIN_ZOOM,
      APP_CONFIG.PDF_VIEWER.MAX_ZOOM
    );

    if (nextZoom === viewerState.zoomFactor) return;
    viewerState.zoomFactor = nextZoom;
    elements.viewer.scrollTo({ top: 0, left: 0, behavior: "auto" });
    updateToolbar();
    await renderCurrentPage();
  }

  async function resetZoom() {
    if (!viewerState.pdfDoc || viewerState.zoomFactor === 1) return;
    viewerState.zoomFactor = 1;
    elements.viewer.scrollTo({ top: 0, left: 0, behavior: "auto" });
    updateToolbar();
    await renderCurrentPage();
  }

  function handlePageInputKeydown(event) {
    const blockedKeys = ["e", "E", "+", "-", ".", ","];
    if (blockedKeys.includes(event.key)) event.preventDefault();

    if (event.key === "Enter") {
      event.preventDefault();
      goToPage(elements.pageInput.value);
    }
  }

  function handleModalKeydown(event) {
    if (!viewerState.isOpen) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }

    if (event.key === "Tab") {
      const focusable = Array.from(elements.content.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter((element) => !element.hidden && element.offsetParent !== null);
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    const targetIsInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (targetIsInput) return;

    if (event.key === "ArrowLeft" && viewerState.currentPage > 1) {
      event.preventDefault();
      goToPage(viewerState.currentPage - 1);
    }

    if (event.key === "ArrowRight" && viewerState.pdfDoc && viewerState.currentPage < viewerState.pdfDoc.numPages) {
      event.preventDefault();
      goToPage(viewerState.currentPage + 1);
    }

    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      changeZoom(APP_CONFIG.PDF_VIEWER.ZOOM_STEP);
    }

    if (event.key === "-") {
      event.preventDefault();
      changeZoom(-APP_CONFIG.PDF_VIEWER.ZOOM_STEP);
    }

    if (event.key === "0") {
      event.preventDefault();
      resetZoom();
    }
  }

  function scheduleResponsiveRender() {
    if (!viewerState.pdfDoc || !viewerState.isOpen) return;
    window.clearTimeout(viewerState.resizeTimer);
    viewerState.resizeTimer = window.setTimeout(() => {
      const currentWidth = getAvailableViewerWidth();
      if (Math.abs(currentWidth - viewerState.lastContainerWidth) < 2) return;
      renderCurrentPage();
    }, APP_CONFIG.PDF_VIEWER.RESIZE_DEBOUNCE_MS);
  }

  async function open({ blob, title, triggerElement = document.activeElement }) {
    if (!(blob instanceof Blob)) {
      notify("PDF não encontrado neste navegador.", "error");
      return;
    }

    if (!isPdfJsAvailable()) {
      notify("PDF.js não carregou. Conecte-se à internet na primeira abertura e tente novamente.", "error");
      return;
    }

    await close({ restoreFocus: false });

    viewerState.isOpen = true;
    viewerState.triggerElement = triggerElement instanceof HTMLElement ? triggerElement : null;
    viewerState.currentPage = 1;
    viewerState.zoomFactor = 1;
    viewerState.passwordCancelled = false;
    elements.title.textContent = title || "Catálogo";
    elements.modal.classList.add("show");
    elements.modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    elements.canvas.hidden = false;
    elements.canvas.width = 1;
    elements.canvas.height = 1;
    elements.canvas.style.width = "1px";
    elements.canvas.style.height = "1px";
    elements.pageInput.value = "1";
    elements.pageTotal.textContent = "–";
    elements.pageInfo.textContent = "Preparando catálogo";
    elements.zoomValue.textContent = "100%";
    setControlsEnabled(false);
    setStatus("Preparando o catálogo…", { loading: true });

    requestAnimationFrame(() => elements.close.focus());

    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = APP_CONFIG.PDF_WORKER_URL;
      const arrayBuffer = await blob.arrayBuffer();
      if (!viewerState.isOpen) return;

      viewerState.loadingTask = window.pdfjsLib.getDocument({ data: arrayBuffer });
      viewerState.loadingTask.onProgress = ({ loaded = 0, total = 0 }) => {
        if (!viewerState.isOpen) return;
        const percentage = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
        setStatus(
          percentage === null ? "Carregando PDF…" : `Carregando PDF… ${percentage}%`,
          { loading: true }
        );
      };
      viewerState.loadingTask.onPassword = (updatePassword, reason) => {
        requestPassword(updatePassword, reason);
      };

      viewerState.pdfDoc = await viewerState.loadingTask.promise;
      if (!viewerState.isOpen) return;

      viewerState.loadingTask = null;
      updateToolbar();
      await renderCurrentPage();
    } catch (error) {
      if (!viewerState.isOpen || viewerState.passwordCancelled) return;
      console.error("Erro ao abrir PDF:", error);
      const message = friendlyPdfError(error);
      setStatus(message, { error: true });
      notify(message, "error");
      setControlsEnabled(false);
    }
  }

  async function close({ restoreFocus = true } = {}) {
    if (!viewerState.isOpen && !viewerState.pdfDoc && !viewerState.loadingTask) return;

    viewerState.isOpen = false;
    viewerState.renderRequestId += 1;
    window.clearTimeout(viewerState.resizeTimer);
    cancelRender();

    try {
      await viewerState.loadingTask?.destroy();
    } catch {
      // A tarefa pode já ter terminado.
    }

    try {
      await viewerState.pdfDoc?.destroy();
    } catch {
      // O documento pode já ter sido destruído.
    }

    viewerState.pdfDoc = null;
    viewerState.loadingTask = null;
    viewerState.currentPage = 1;
    viewerState.zoomFactor = 1;
    elements.modal.classList.remove("show");
    elements.modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    setControlsEnabled(false);
    hideStatus();

    const context = elements.canvas.getContext("2d");
    context?.clearRect(0, 0, elements.canvas.width, elements.canvas.height);
    elements.canvas.width = 1;
    elements.canvas.height = 1;

    if (restoreFocus && viewerState.triggerElement?.isConnected) {
      viewerState.triggerElement.focus({ preventScroll: true });
    }
    viewerState.triggerElement = null;
  }

  elements.close.addEventListener("click", () => close());
  elements.previous.addEventListener("click", () => goToPage(viewerState.currentPage - 1));
  elements.next.addEventListener("click", () => goToPage(viewerState.currentPage + 1));
  elements.zoomOut.addEventListener("click", () => changeZoom(-APP_CONFIG.PDF_VIEWER.ZOOM_STEP));
  elements.zoomIn.addEventListener("click", () => changeZoom(APP_CONFIG.PDF_VIEWER.ZOOM_STEP));
  elements.zoomReset.addEventListener("click", resetZoom);
  elements.pageInput.addEventListener("keydown", handlePageInputKeydown);
  elements.pageInput.addEventListener("input", () => {
    const sanitizedValue = elements.pageInput.value.replace(/\D/g, "");
    if (sanitizedValue !== elements.pageInput.value) {
      elements.pageInput.value = sanitizedValue;
    }
  });
  elements.pageInput.addEventListener("change", () => goToPage(elements.pageInput.value));
  elements.pageGo.addEventListener("click", () => goToPage(elements.pageInput.value, { focusCanvas: true }));
  elements.modal.addEventListener("click", (event) => {
    if (event.target === elements.modal) close();
  });
  document.addEventListener("keydown", handleModalKeydown);

  if ("ResizeObserver" in window) {
    const resizeObserver = new ResizeObserver(scheduleResponsiveRender);
    resizeObserver.observe(elements.viewer);
  } else {
    window.addEventListener("resize", scheduleResponsiveRender);
  }
  window.addEventListener("orientationchange", scheduleResponsiveRender);

  setControlsEnabled(false);

  return Object.freeze({ open, close, goToPage, renderCurrentPage });
}
