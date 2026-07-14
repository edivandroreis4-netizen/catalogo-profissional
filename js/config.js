export const APP_CONFIG = Object.freeze({
  MAX_PDF_SIZE: 40 * 1024 * 1024,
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
