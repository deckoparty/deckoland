// Production and the normal solo artifact remain on recipe v1.
export const gridPreview = typeof __GRID_PREVIEW__ !== 'undefined' && __GRID_PREVIEW__;
export const previewPrefix = gridPreview ? 'agrid-preview:' : '';
