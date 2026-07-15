const MB = 1024 * 1024;

export const APP_CONFIG = Object.freeze({
  MAX_PDF_SIZE_MB: 200,
  MAX_PDF_SIZE: 200 * MB,
  LARGE_PDF_WARNING_SIZE: 40 * MB,
  STORAGE_OVERHEAD_FACTOR: 1.25,
  STORAGE_SAFETY_MARGIN: 32 * MB,
  PWA_INSTALL_STORAGE_KEY: "catalogoProfissionalPwaInstalled",
  PDF_WORKER_URL: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  PDF_VIEWER: Object.freeze({
    MIN_ZOOM: 0.5,
    MAX_ZOOM: 3,
    ZOOM_STEP: 0.25,
    MAX_FIT_SCALE: 3.5,
    MAX_DEVICE_PIXEL_RATIO: 2.5,
    MAX_CANVAS_PIXELS: 18_000_000,
    RESIZE_DEBOUNCE_MS: 180
  })
});
