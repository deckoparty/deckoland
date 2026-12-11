// Keep the downloadable A preview saves separate from the web and regular offline game.
export const gridPreview = typeof __GRID_PREVIEW__ !== 'undefined' && __GRID_PREVIEW__;
export const previewPrefix = gridPreview ? 'agrid-preview:' : '';
