// Pocket-sized tool art, drawn on a transparent 48-unit canvas. Keep the
// silhouettes readable in the tiny toolbar, not just in the item inspection.
const HOE = `<g stroke="#594a38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path fill="#aa794d" d="M8.2 39.5c-.9.9-2.7.9-3.6-.1-.9-.9-.8-2.4.1-3.3L30 10.6l3.8 3.4z"/>
  <path fill="none" stroke="#dfae72" stroke-width="1.25" d="m8.9 35.7 22.4-23"/>
  <path fill="#82918c" d="m27.7 11.1 4-4c.8-.8 2-.8 2.8-.1l8.2 7.4c.8.7.8 1.9 0 2.7l-5 5.1-7.2-6.8z"/>
  <path fill="#abbab0" stroke="none" d="m32.7 7.9 8.8 7.9-2 2.2-8.8-7.9z"/>
  <path fill="#666f65" d="m28.2 12.2 4.2 3.8-2.1 2.1-4.2-3.9z"/>
  <path fill="none" stroke="#6f5338" stroke-width="1" d="m7.5 33.4 4.7 4"/>
</g>`;

const ROD = `<g stroke-linecap="round" stroke-linejoin="round">
  <path fill="none" stroke="#536860" stroke-width="1.5" d="M37.5 6.5c1.9 2.6 2.2 5.6 1.8 8.7l-1 11.6"/>
  <path fill="none" stroke="#594a38" stroke-width="4.9" d="M7.4 41.7 27 20.8"/>
  <path fill="none" stroke="#594a38" stroke-width="3.9" d="M26.7 21.2c4.7-4.5 7.7-9.9 10.8-14.7"/>
  <path fill="none" stroke="#cea46a" stroke-width="2.8" d="M8.1 40.8 27 20.8c4.5-4.4 7.5-9.7 10.6-14.1"/>
  <path fill="none" stroke="#e5c58b" stroke-width="1.15" d="M16 31.9 29.3 17.8m1.8-3.1L36 7.5"/>
  <path fill="none" stroke="#806040" stroke-width="1.3" d="m16.5 29.7 2.1 2m7-10.6 2 1.6m3.8-10.3 1.8 1.2"/>
  <path fill="none" stroke="#647b71" stroke-width="2.7" d="m7.9 40.6 5.4-5.8"/>
  <path fill="#82928b" stroke="#594a38" stroke-width="1.7" d="M16.1 32.2a3.9 3.9 0 1 1-2.4 4.8 3.8 3.8 0 0 1 2.4-4.8z"/>
  <path fill="none" stroke="#e4dbc0" stroke-width="1.2" d="M17 34.4c1.8-.6 2.6 1.9.9 2.4-.6.2-1.1-.1-1.1-.6"/>
  <path fill="#e1b480" stroke="#594a38" stroke-width="1.3" d="m37.9 25.2.3-2.7m.2 10.4-.4 3"/>
  <path fill="#d57458" stroke="#594a38" stroke-width="1.7" d="M34.7 27c.3-1.5 1.8-2.5 3.5-2.3 1.9.2 2.9 1.4 2.7 3l-.3 2.1a3.2 3.2 0 0 1-6.3-.6z"/>
  <path fill="#f1dfb9" d="M35.2 28.6c1.5.9 3.1 1.1 4.9.6l-.1.6a2.6 2.6 0 0 1-5.1-.5z"/>
</g>`;

const PATH = `<g stroke="#6b513b" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
  <path fill="#ceaa76" d="M14.5 8.1c2.8-.7 5.1 1 8 .7 3.3-.2 6.7-2.1 10.1-.2l-3.2 9.3c6.1 4.8 9.1 11.4 9.2 16.4 0 6-5 8.1-14.5 8.1-9.6 0-15.2-2.5-15.2-8.4-.1-5.1 3.2-11.1 8.5-16.1z"/>
  <path fill="#e2c18a" stroke="none" d="M18.6 20.5c-3.5 3-7.3 8.8-7.3 13.5 0 2.5.9 4.2 3.3 5.1 1.1-4.1.8-10.7 6-17.6z"/>
  <path fill="none" stroke="#936645" stroke-width="2.3" d="M16.6 17.7c4.6 1.2 8.8 1 13.8-.2m-4.3 1.4 2.4 4.2"/>
  <path fill="#f2d29c" stroke="#a77b52" stroke-width="1.25" d="M19.2 25.8c3.3-.9 7.5-.8 10.1.3 2 1.1 2.7 5 1.8 7.4-1.2 2.4-8.8 3.3-12.3 1.6-2.3-1.3-2.2-8.1.4-9.3z"/>
  <path fill="#b48754" stroke="none" d="M18.9 32.8c.2-1.4 2.1-2.4 4-2.9.7-1.7 2.2-2.3 3.7-.4 1.9.4 3.4 1.6 3.1 2.6-.5 1.9-9.4 2.8-10.8.7z"/>
  <path fill="none" stroke="#755438" stroke-width="1" d="m22.1 32.5 1.3-.3m2.8-1.1.9.2"/>
</g>`;

/** Art for the toolbar and store. Name the parent button, not the decoration. */
export function toolArt(kind: 'hoe' | 'rod' | 'path'): string {
  const drawing = kind === 'hoe' ? HOE : kind === 'rod' ? ROD : PATH;
  return `<svg viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${drawing}</svg>`;
}
