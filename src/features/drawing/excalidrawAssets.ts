// Safety net for contexts that load DrawingScreen without index.html (tests,
// embedded previews). The real setup happens in index.html before any module
// runs, which is what guarantees Excalidraw never reaches for its CDN.
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
export {};
