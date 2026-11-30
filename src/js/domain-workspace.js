const ALLOWED_TAGS = new Set([
  'h1', 'h2', 'h3', 'p', 'div', 'span', 'button',
  'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li',
  'blockquote', 'hr', 'br', 'svg', 'polyline'
]);

const VOID_TAGS = new Set(['hr', 'br']);
const STRIP_CONTENT_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template']);

const ALLOWED_CLASS_TOKENS = new Set([
  'checklist-row', 'flex', 'items-center', 'gap-3', 'my-2', 'my-5',
  'w-4', 'h-4', 'w-2.5', 'h-2.5', 'rounded-full', 'border',
  'border-neutral-200', 'border-neutral-400', 'border-neutral-950', 'bg-neutral-950',
  'justify-center', 'transition-all', 'select-none', 'flex-shrink-0',
  'text-white', 'flex-1', 'text-[15px]', 'text-neutral-800', 'text-neutral-400',
  'line-through', 'outline-none', 'comment-highlight', 'active-pulse'
]);

const SVG_ATTR_MAP = new Map([
  ['viewbox', 'viewBox'],
  ['fill', 'fill'],
  ['stroke', 'stroke'],
  ['stroke-width', 'stroke-width'],
  ['stroke-linecap', 'stroke-linecap'],
  ['stroke-linejoin', 'stroke-linejoin'],
  ['points', 'points']
]);

function encodeAttrValue(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeHtmlEntities(val) {
  return String(val)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttributes(rawAttrs) {
  const attrs = [];
  const attrRegex = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=>/]+)))?/g;
  let match;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const name = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    attrs.push([name, decodeHtmlEntities(rawVal)]);
  }
  return attrs;
}

function isSafeSvgAttrValue(name, value) {
  if (/url\s*\(|expression\s*\(|javascript:/i.test(value)) return false;
  if (name === 'viewbox' || name === 'points') {
    return /^[\d\s.,-]+$/.test(value.trim());
  }
  return /^[#a-zA-Z0-9\s.,_-]+$/.test(value.trim());
}

function filterAttributes(tag, rawAttrs) {
  const kept = [];
  for (const [name, value] of parseAttributes(rawAttrs)) {
    if (name.startsWith('on')) continue;

    if (name === 'class') {
      const tokens = value.split(/\s+/).filter((token) => ALLOWED_CLASS_TOKENS.has(token));
      if (tokens.length > 0) {
        kept.push(`class="${encodeAttrValue(tokens.join(' '))}"`);
      }
      continue;
    }

    if (tag === 'span' && name === 'data-comment-id' && /^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
      kept.push(`data-comment-id="${encodeAttrValue(value)}"`);
      continue;
    }

    if (tag === 'button' && name === 'contenteditable' && value.toLowerCase() === 'false') {
      kept.push('contenteditable="false"');
      continue;
    }

    if (tag === 'svg' || tag === 'polyline') {
      const canonical = SVG_ATTR_MAP.get(name);
      if (canonical && isSafeSvgAttrValue(name, value)) {
        kept.push(`${canonical}="${encodeAttrValue(value.trim())}"`);
      }
    }
  }
  return kept.length > 0 ? ' ' + kept.join(' ') : '';
}

/**
 * Pure-JS HTML tokenizer and allowlist sanitizer (works in Node.js without DOMParser).
 * Strips dangerous tags, all on* handlers, and non-allowlisted CSS classes.
 * @param {string} html
 * @returns {string}
 */
export function sanitizeDocumentHtml(html) {
  if (typeof html !== 'string' || html.length === 0) return '';

  const output = [];
  const stack = [];
  let skipTag = null;
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      if (!skipTag) output.push(html.slice(i));
      break;
    }

    if (lt > i && !skipTag) {
      output.push(html.slice(i, lt));
    }

    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      i = endComment === -1 ? html.length : endComment + 3;
      continue;
    }

    const gt = html.indexOf('>', lt + 1);
    if (gt === -1) break;

    const rawTagBody = html.slice(lt + 1, gt).trim();
    i = gt + 1;

    if (!rawTagBody || rawTagBody.startsWith('!')) continue;

    const isClosing = rawTagBody.startsWith('/');
    const cleanBody = isClosing ? rawTagBody.slice(1).trim() : rawTagBody;
    const isSelfClosing = !isClosing && cleanBody.endsWith('/');
    const bodyNoSlash = isSelfClosing ? cleanBody.slice(0, -1).trim() : cleanBody;
    const spaceIdx = bodyNoSlash.search(/\s/);
    const tag = (spaceIdx === -1 ? bodyNoSlash : bodyNoSlash.slice(0, spaceIdx)).toLowerCase();
    const rawAttrs = spaceIdx === -1 ? '' : bodyNoSlash.slice(spaceIdx + 1);

    if (skipTag) {
      if (isClosing && tag === skipTag) skipTag = null;
      continue;
    }

    if (!isClosing && STRIP_CONTENT_TAGS.has(tag)) {
      if (!isSelfClosing) skipTag = tag;
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) continue;

    if (isClosing) {
      const idx = stack.lastIndexOf(tag);
      if (idx !== -1) {
        while (stack.length > idx) {
          const popped = stack.pop();
          output.push(`</${popped}>`);
        }
      }
      continue;
    }

    const attrs = filterAttributes(tag, rawAttrs);
    if (VOID_TAGS.has(tag)) {
      output.push(`<${tag}${attrs}>`);
    } else if (isSelfClosing) {
      output.push(`<${tag}${attrs}></${tag}>`);
    } else {
      output.push(`<${tag}${attrs}>`);
      stack.push(tag);
    }
  }

  while (stack.length > 0) {
    output.push(`</${stack.pop()}>`);
  }

  return output.join('');
}

/**
 * Formats a document creation date in es-AR display format.
 * @param {Date} dateObj
 * @returns {string}
 */
export function formatCreationDate(dateObj = new Date()) {
  const opts = { day: 'numeric', month: 'long', year: 'numeric' };
  return 'Creado el ' + dateObj.toLocaleDateString('es-AR', opts);
}

/**
 * Generates a unique document title (case-insensitive) appending `(N)` if needed.
 * @param {Array<{ id: string, title?: string }>} documents
 * @param {string} baseTitle
 * @param {string | null} excludeDocId
 * @returns {string}
 */
export function getUniqueDocumentTitle(documents, baseTitle, excludeDocId = null) {
  const clean = (baseTitle || 'Sin título').trim() || 'Sin título';
  const existing = (documents || [])
    .filter((d) => d.id !== excludeDocId)
    .map((d) => (d.title || '').trim().toLowerCase());

  if (!existing.includes(clean.toLowerCase())) {
    return clean;
  }

  const match = clean.match(/^(.*?)(?: \((\d+)\))?$/);
  const root = (match ? match[1].trim() : clean) || 'Sin título';
  let counter = 2;
  while (existing.includes(`${root} (${counter})`.toLowerCase())) {
    counter += 1;
  }
  return `${root} (${counter})`;
}

/**
 * Creates a new project if the trimmed name is non-empty.
 * @param {object} state
 * @param {string} name
 * @param {string} id
 */
export function createProject(state, name, id = 'proj-' + Date.now()) {
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    return { state, project: null, error: 'El nombre del proyecto no puede estar vacío.' };
  }
  const project = { id, name: trimmed, open: true };
  return {
    state: {
      ...state,
      projects: [...(state.projects || []), project],
      activeProjectId: project.id
    },
    project,
    error: null
  };
}

/**
 * Renames an existing project.
 * @param {object} state
 * @param {string} projectId
 * @param {string} newName
 */
export function renameProject(state, projectId, newName) {
  const trimmed = String(newName || '').trim();
  if (!trimmed) {
    return { state, error: 'El nombre del proyecto no puede estar vacío.' };
  }
  return {
    state: {
      ...state,
      projects: (state.projects || []).map((p) => (p.id === projectId ? { ...p, name: trimmed } : p))
    },
    error: null
  };
}

/**
 * Deletes a project and moves its documents to `projectId: null` (Sin proyecto).
 * Resets `activeProjectId` if it matched the deleted project.
 * @param {object} state
 * @param {string} projectId
 */
export function deleteProject(state, projectId) {
  const projects = (state.projects || []).filter((p) => p.id !== projectId);
  const documents = (state.documents || []).map((doc) =>
    doc.projectId === projectId ? { ...doc, projectId: null } : doc
  );
  const activeProjectId = state.activeProjectId === projectId ? null : state.activeProjectId ?? null;
  return {
    ...state,
    projects,
    documents,
    activeProjectId
  };
}

/**
 * Reassigns a document to a target project ID (or `null` for Sin proyecto).
 * @param {object} state
 * @param {string} docId
 * @param {string | null} projectId
 */
export function moveDocumentToProject(state, docId, projectId) {
  const validProject = projectId === null
    ? null
    : ((state.projects || []).some((p) => p.id === projectId) ? projectId : null);

  return {
    ...state,
    documents: (state.documents || []).map((doc) =>
      doc.id === docId ? { ...doc, projectId: validProject } : doc
    )
  };
}

/**
 * Toggles collapsed/expanded state of a project folder in the sidebar.
 * @param {object} state
 * @param {string} projectId
 */
export function toggleProjectOpen(state, projectId) {
  return {
    ...state,
    projects: (state.projects || []).map((p) => (p.id === projectId ? { ...p, open: !p.open } : p))
  };
}
