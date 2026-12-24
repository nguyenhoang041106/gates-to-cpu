// Small helpers shared by the views.
const SVG = 'http://www.w3.org/2000/svg';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  set(el, attrs);
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  set(el, attrs);
  el.append(...children.flat(Infinity).filter(Boolean));
  return el;
}

function set(el, attrs) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'text') el.textContent = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
}

// Progress and drafts are kept in the browser. Storage can be refused (private
// windows), in which case they simply last until the page is closed.
const memory = new Map();
export const store = {
  get(key, fallback) {
    try {
      const raw = window.localStorage.getItem(`g2c:${key}`);
      if (raw !== null) return JSON.parse(raw);
    } catch { /* fall through */ }
    return memory.has(key) ? memory.get(key) : fallback;
  },
  set(key, value) {
    memory.set(key, value);
    try {
      window.localStorage.setItem(`g2c:${key}`, JSON.stringify(value));
    } catch { /* kept in memory only */ }
  },
};

export const hex = (value, bits) => `0x${value.toString(16).toUpperCase().padStart(Math.ceil(bits / 4), '0')}`;
