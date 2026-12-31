const STORAGE_PREFIX = 'snu_pdf_annotations_v1::';
const REF_PAGE_WIDTH = 800; // Reference width so font sizes & strokes scale proportionally with zoom

export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Vàng', hex: '#facc15' },
  { id: 'green', label: 'Xanh lá', hex: '#4ade80' },
  { id: 'pink', label: 'Hồng', hex: '#f472b6' },
  { id: 'blue', label: 'Xanh dương', hex: '#38bdf8' },
  { id: 'orange', label: 'Cam', hex: '#fb923c' },
];

export const TEXT_COLORS = [
  { id: 'red', label: 'Đỏ bút bi', hex: '#dc2626' },
  { id: 'blue', label: 'Xanh mực', hex: '#1d4ed8' },
  { id: 'black', label: 'Đen', hex: '#0f172a' },
  { id: 'green', label: 'Xanh lá đậm', hex: '#15803d' },
  { id: 'purple', label: 'Tím', hex: '#7e22ce' },
];

export const NOTE_BG_STYLES = [
  { id: 'sticky', label: 'Giấy vàng' },
  { id: 'transparent', label: 'Trong suốt' },
  { id: 'white', label: 'Nền trắng' },
];

const SVG_NS = 'http://www.w3.org/2000/svg';

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function createAnnotationController({
  pdfScroller,
  getPageStates,
  getTotalPages,
  getCurrentPage,
  getPdfDoc,
  getBookKey,
  getBookTitle,
  renderPdfPage,
  onToolModeChange,
  announce,
  setHelperStatus,
}) {
  // Active tool state: 'lookup' | 'highlight' | 'text'
  let toolMode = 'lookup';
  let highlightKind = 'rect'; // 'rect' | 'freehand' | 'eraser'
  let highlightColor = HIGHLIGHT_COLORS[0].hex;
  let freehandThickness = 18; // in REF_PAGE_WIDTH units

  let defaultFontSize = 16; // in REF_PAGE_WIDTH units (8..64)
  let defaultTextColor = TEXT_COLORS[0].hex;
  let defaultNoteBg = 'sticky';

  let selectedNoteId = null;
  let selectedNotePage = null;

  // Store: { pages: { [pageNum]: { highlights: [...], notes: [...] } } }
  let store = { pages: {} };
  // Undo history stack: [{ pageNum, type: 'highlight'|'note', id }]
  const undoStack = [];

  // DOM Elements
  const btnModeLookup = document.getElementById('btn-mode-lookup');
  const btnModeHighlight = document.getElementById('btn-mode-highlight');
  const btnModeText = document.getElementById('btn-mode-text');
  const btnOpenExport = document.getElementById('btn-open-export');
  const annotCountBadge = document.getElementById('annot-count-badge');

  const annotBar = document.getElementById('annot-subbar');
  const hlControls = document.getElementById('annot-hl-controls');
  const textControls = document.getElementById('annot-text-controls');
  const hlColorGroup = document.getElementById('hl-color-swatches');
  const textColorGroup = document.getElementById('text-color-swatches');

  const btnHlRect = document.getElementById('btn-hl-rect');
  const btnHlFree = document.getElementById('btn-hl-free');
  const btnHlEraser = document.getElementById('btn-hl-eraser');
  const hlSizeSelect = document.getElementById('hl-thickness-select');

  const btnFontDec = document.getElementById('btn-font-dec');
  const btnFontInc = document.getElementById('btn-font-inc');
  const fontSizeInput = document.getElementById('annot-font-size');
  const noteBgSelect = document.getElementById('annot-note-bg');

  const btnUndo = document.getElementById('btn-annot-undo');
  const btnClearPage = document.getElementById('btn-annot-clear-page');

  // Export & Print Dialog
  const exportDialog = document.getElementById('export-dialog');
  const exportSummaryEl = document.getElementById('export-annot-summary');
  const exportRangeInput = document.getElementById('export-range-input');
  const exportProgressEl = document.getElementById('export-progress-msg');
  const btnDownloadPdf = document.getElementById('btn-download-annotated-pdf');
  const btnPrintPdf = document.getElementById('btn-print-annotated-pdf');
  const printStage = document.getElementById('print-stage');

  /* ------------------------------------------------------------------------
     Storage & Book Lifecycle
     ------------------------------------------------------------------------ */
  function storageKey() {
    return STORAGE_PREFIX + getBookKey();
  }

  function ensurePageRecord(pageNum) {
    if (!store.pages[pageNum]) {
      store.pages[pageNum] = { highlights: [], notes: [] };
    }
    return store.pages[pageNum];
  }

  function cleanEmptyPages() {
    for (const [p, rec] of Object.entries(store.pages)) {
      const validNotes = (rec.notes || []).filter((n) => (n.text || '').trim().length > 0 || n.id === selectedNoteId);
      rec.notes = validNotes;
      if ((!rec.highlights || rec.highlights.length === 0) && validNotes.length === 0) {
        delete store.pages[p];
      }
    }
  }

  function saveStore() {
    cleanEmptyPages();
    try {
      localStorage.setItem(storageKey(), JSON.stringify(store));
    } catch (err) {
      console.warn('Could not persist annotations:', err);
    }
    updateBadgeCount();
  }

  function loadForCurrentBook() {
    undoStack.length = 0;
    selectedNoteId = null;
    selectedNotePage = null;
    try {
      const raw = localStorage.getItem(storageKey());
      const parsed = raw ? JSON.parse(raw) : null;
      store = parsed && typeof parsed === 'object' && parsed.pages ? parsed : { pages: {} };
    } catch {
      store = { pages: {} };
    }
    updateBadgeCount();
    refreshAllPageLayers();
  }

  function getAnnotatedPageNumbers() {
    const nums = [];
    for (const [pStr, rec] of Object.entries(store.pages)) {
      const hasHl = rec.highlights && rec.highlights.length > 0;
      const hasNotes = rec.notes && rec.notes.some((n) => (n.text || '').trim().length > 0);
      if (hasHl || hasNotes) nums.push(Number(pStr));
    }
    return nums.sort((a, b) => a - b);
  }

  function updateBadgeCount() {
    const pages = getAnnotatedPageNumbers();
    if (annotCountBadge) {
      annotCountBadge.textContent = pages.length > 0 ? String(pages.length) : '';
      annotCountBadge.hidden = pages.length === 0;
    }
  }

  /* ------------------------------------------------------------------------
     Tool Mode Switching
     ------------------------------------------------------------------------ */
  function setToolMode(nextMode) {
    toolMode = nextMode;
    pdfScroller.dataset.annotTool = nextMode;

    btnModeLookup?.setAttribute('aria-pressed', nextMode === 'lookup' ? 'true' : 'false');
    btnModeHighlight?.setAttribute('aria-pressed', nextMode === 'highlight' ? 'true' : 'false');
    btnModeText?.setAttribute('aria-pressed', nextMode === 'text' ? 'true' : 'false');

    updateSubbarVisibility();
    onToolModeChange?.(nextMode);

    if (nextMode === 'highlight') {
      setHelperStatus(
        highlightKind === 'eraser'
          ? '🧹 Chế độ Tẩy highlight: Nhấn vào vết tô màu bất kỳ để xóa'
          : '🖍️ Bút Highlight đang bật: Kéo chuột trên trang sách để tô màu đánh dấu'
      );
    } else if (nextMode === 'text') {
      setHelperStatus('🔤 Chế độ Viết ghi chú: Nhấn vào vị trí bất kỳ trên trang PDF để nhập văn bản');
    }
  }

  function updateSubbarVisibility() {
    const hasSelectedNote = Boolean(selectedNoteId);
    const showBar = toolMode === 'highlight' || toolMode === 'text' || hasSelectedNote;
    if (annotBar) annotBar.hidden = !showBar;
    if (hlControls) hlControls.hidden = toolMode !== 'highlight';
    if (textControls) textControls.hidden = !(toolMode === 'text' || hasSelectedNote);
  }

  /* ------------------------------------------------------------------------
     Per-Page DOM Layers (SVG Highlights + Editable Text Notes + Draw Surface)
     ------------------------------------------------------------------------ */
  function attachLayersToPageCard(state) {
    const { pageNum, card } = state;

    const svgLayer = document.createElementNS(SVG_NS, 'svg');
    svgLayer.setAttribute('class', 'annot-highlight-layer');
    svgLayer.setAttribute('viewBox', '0 0 1000 1000');
    svgLayer.setAttribute('preserveAspectRatio', 'none');

    const drawSurface = document.createElement('div');
    drawSurface.className = 'annot-draw-surface';

    const notesLayer = document.createElement('div');
    notesLayer.className = 'annot-notes-layer';

    // Insert svgLayer before korean-word-layer so word clicks work right over highlights in lookup mode
    card.insertBefore(svgLayer, state.wordLayer);
    card.append(notesLayer, drawSurface);

    state.annotSvg = svgLayer;
    state.annotNotesLayer = notesLayer;
    state.annotDrawSurface = drawSurface;

    wireHighlightDrawHandlers(state);
    wireTextPlacementHandler(state);
    renderPageAnnotations(state);
  }

  function refreshAllPageLayers() {
    for (const st of getPageStates().values()) {
      if (st.annotSvg) renderPageAnnotations(st);
    }
  }

  function rescaleAllNoteFonts() {
    for (const st of getPageStates().values()) {
      if (!st.annotNotesLayer) continue;
      const cardWidth = st.card.clientWidth || REF_PAGE_WIDTH;
      const ratio = cardWidth / REF_PAGE_WIDTH;
      for (const noteEl of st.annotNotesLayer.querySelectorAll('.pdf-text-note')) {
        const refSize = Number(noteEl.dataset.fontSize) || 16;
        const ta = noteEl.querySelector('.note-textarea');
        if (ta) {
          ta.style.fontSize = `${(refSize * ratio).toFixed(1)}px`;
          autoGrowTextarea(ta);
        }
      }
    }
  }

  function renderPageAnnotations(state) {
    renderPageHighlights(state);
    renderPageNotes(state);
  }

  /* ------------------------------------------------------------------------
     Highlights Rendering & Pointer Drawing
     ------------------------------------------------------------------------ */
  function renderPageHighlights(state) {
    const svg = state.annotSvg;
    if (!svg) return;
    svg.replaceChildren();

    const rec = store.pages[state.pageNum];
    if (!rec?.highlights?.length) return;

    for (const hl of rec.highlights) {
      let el;
      if (hl.kind === 'rect') {
        el = document.createElementNS(SVG_NS, 'rect');
        el.setAttribute('x', (hl.x * 1000).toFixed(2));
        el.setAttribute('y', (hl.y * 1000).toFixed(2));
        el.setAttribute('width', Math.max(2, hl.w * 1000).toFixed(2));
        el.setAttribute('height', Math.max(2, hl.h * 1000).toFixed(2));
        el.setAttribute('rx', '3');
        el.setAttribute('fill', hl.color);
      } else if (hl.kind === 'path' && hl.points?.length > 0) {
        el = document.createElementNS(SVG_NS, 'path');
        const d = hl.points
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${(pt[0] * 1000).toFixed(1)} ${(pt[1] * 1000).toFixed(1)}`)
          .join(' ');
        el.setAttribute('d', d);
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', hl.color);
        const sw = ((hl.strokeWidth || 18) / REF_PAGE_WIDTH) * 1000;
        el.setAttribute('stroke-width', sw.toFixed(1));
        el.setAttribute('stroke-linecap', 'round');
        el.setAttribute('stroke-linejoin', 'round');
      }

      if (el) {
        el.classList.add('hl-shape');
        el.dataset.hlId = hl.id;
        el.addEventListener('click', (e) => {
          if (toolMode === 'highlight' && highlightKind === 'eraser') {
            e.stopPropagation();
            deleteHighlight(state.pageNum, hl.id);
          }
        });
        svg.append(el);
      }
    }
  }

  function deleteHighlight(pageNum, hlId) {
    const rec = store.pages[pageNum];
    if (!rec?.highlights) return;
    rec.highlights = rec.highlights.filter((h) => h.id !== hlId);
    saveStore();
    const st = getPageStates().get(pageNum);
    if (st) renderPageHighlights(st);
    announce('Đã xóa vết highlight');
  }

  function wireHighlightDrawHandlers(state) {
    const surface = state.annotDrawSurface;
    let drawing = false;
    let startX = 0;
    let startY = 0;
    let points = [];
    let previewEl = null;

    surface.addEventListener('pointerdown', (e) => {
      if (toolMode !== 'highlight' || highlightKind === 'eraser') return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      surface.setPointerCapture(e.pointerId);

      const bounds = surface.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));

      drawing = true;
      startX = nx;
      startY = ny;

      if (highlightKind === 'rect') {
        previewEl = document.createElementNS(SVG_NS, 'rect');
        previewEl.setAttribute('fill', highlightColor);
        previewEl.setAttribute('rx', '3');
        previewEl.setAttribute('x', (nx * 1000).toFixed(1));
        previewEl.setAttribute('y', (ny * 1000).toFixed(1));
        previewEl.setAttribute('width', '0');
        previewEl.setAttribute('height', '0');
        state.annotSvg.append(previewEl);
      } else {
        points = [[nx, ny]];
        previewEl = document.createElementNS(SVG_NS, 'path');
        previewEl.setAttribute('fill', 'none');
        previewEl.setAttribute('stroke', highlightColor);
        previewEl.setAttribute('stroke-width', (((freehandThickness || 18) / REF_PAGE_WIDTH) * 1000).toFixed(1));
        previewEl.setAttribute('stroke-linecap', 'round');
        previewEl.setAttribute('stroke-linejoin', 'round');
        previewEl.setAttribute('d', `M${(nx * 1000).toFixed(1)} ${(ny * 1000).toFixed(1)}`);
        state.annotSvg.append(previewEl);
      }
    });

    surface.addEventListener('pointermove', (e) => {
      if (!drawing || !previewEl) return;
      const bounds = surface.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));

      if (highlightKind === 'rect') {
        const x = Math.min(startX, nx);
        const y = Math.min(startY, ny);
        const w = Math.abs(nx - startX);
        const h = Math.abs(ny - startY);
        previewEl.setAttribute('x', (x * 1000).toFixed(1));
        previewEl.setAttribute('y', (y * 1000).toFixed(1));
        previewEl.setAttribute('width', (w * 1000).toFixed(1));
        previewEl.setAttribute('height', (h * 1000).toFixed(1));
      } else {
        const last = points[points.length - 1];
        const dist = Math.hypot(nx - last[0], ny - last[1]);
        if (dist >= 0.003) {
          points.push([nx, ny]);
          const d = points
            .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${(pt[0] * 1000).toFixed(1)} ${(pt[1] * 1000).toFixed(1)}`)
            .join(' ');
          previewEl.setAttribute('d', d);
        }
      }
    });

    const finishStroke = (e) => {
      if (!drawing) return;
      drawing = false;
      if (previewEl) {
        previewEl.remove();
        previewEl = null;
      }

      const bounds = surface.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));

      const rec = ensurePageRecord(state.pageNum);
      const id = uid();

      if (highlightKind === 'rect') {
        const x = Math.min(startX, nx);
        const y = Math.min(startY, ny);
        const w = Math.abs(nx - startX);
        const h = Math.abs(ny - startY);
        if (w < 0.008 && h < 0.006) return;
        rec.highlights.push({
          id,
          kind: 'rect',
          x,
          y,
          w: Math.max(w, 0.012),
          h: Math.max(h, 0.012),
          color: highlightColor,
        });
      } else {
        if (points.length === 1) {
          points.push([Math.min(1, points[0][0] + 0.015), points[0][1]]);
        }
        rec.highlights.push({
          id,
          kind: 'path',
          points,
          strokeWidth: freehandThickness,
          color: highlightColor,
        });
      }

      undoStack.push({ pageNum: state.pageNum, type: 'highlight', id });
      saveStore();
      renderPageHighlights(state);
    };

    surface.addEventListener('pointerup', finishStroke);
    surface.addEventListener('pointercancel', () => {
      drawing = false;
      if (previewEl) {
        previewEl.remove();
        previewEl = null;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Text Notes Placement, Editing, Resizing Font Size & Dragging
     ------------------------------------------------------------------------ */
  function autoGrowTextarea(ta) {
    ta.style.blockSize = 'auto';
    ta.style.blockSize = `${Math.max(26, ta.scrollHeight)}px`;
  }

  function selectNote(pageNum, noteId) {
    selectedNoteId = noteId;
    selectedNotePage = pageNum;

    for (const st of getPageStates().values()) {
      if (!st.annotNotesLayer) continue;
      for (const el of st.annotNotesLayer.querySelectorAll('.pdf-text-note')) {
        el.classList.toggle('is-selected', el.dataset.noteId === noteId);
      }
    }

    if (noteId && pageNum) {
      const rec = store.pages[pageNum];
      const note = rec?.notes?.find((n) => n.id === noteId);
      if (note) {
        if (fontSizeInput) fontSizeInput.value = String(note.fontSize || 16);
        if (noteBgSelect) noteBgSelect.value = note.bg || 'sticky';
        syncTextColorSwatches(note.color || defaultTextColor);
      }
    }
    updateSubbarVisibility();
  }

  function wireTextPlacementHandler(state) {
    const surface = state.annotDrawSurface;
    surface.addEventListener('click', (e) => {
      if (toolMode !== 'text') return;
      e.stopPropagation();

      const bounds = surface.getBoundingClientRect();
      const nx = Math.max(0.01, Math.min(0.86, (e.clientX - bounds.left) / bounds.width));
      const ny = Math.max(0.01, Math.min(0.94, (e.clientY - bounds.top) / bounds.height));

      const rec = ensurePageRecord(state.pageNum);
      const newNote = {
        id: uid(),
        x: nx,
        y: ny,
        maxW: 0.34,
        text: '',
        fontSize: defaultFontSize,
        color: defaultTextColor,
        bg: defaultNoteBg,
      };
      rec.notes.push(newNote);
      undoStack.push({ pageNum: state.pageNum, type: 'note', id: newNote.id });

      renderPageNotes(state);
      selectNote(state.pageNum, newNote.id);

      const noteEl = state.annotNotesLayer.querySelector(`[data-note-id="${newNote.id}"] .note-textarea`);
      noteEl?.focus();
    });
  }

  function updateNoteFontSize(pageNum, noteId, nextSize) {
    const clamped = Math.max(8, Math.min(64, Math.round(nextSize)));
    defaultFontSize = clamped;
    if (fontSizeInput) fontSizeInput.value = String(clamped);

    const rec = store.pages[pageNum];
    const note = rec?.notes?.find((n) => n.id === noteId);
    if (!note) return;
    note.fontSize = clamped;
    saveStore();

    const st = getPageStates().get(pageNum);
    const noteEl = st?.annotNotesLayer?.querySelector(`[data-note-id="${noteId}"]`);
    if (noteEl) {
      noteEl.dataset.fontSize = String(clamped);
      const sizeBadge = noteEl.querySelector('.note-mini-size');
      if (sizeBadge) sizeBadge.textContent = `${clamped}`;
      const ta = noteEl.querySelector('.note-textarea');
      if (ta) {
        const cardWidth = st.card.clientWidth || REF_PAGE_WIDTH;
        ta.style.fontSize = `${(clamped * (cardWidth / REF_PAGE_WIDTH)).toFixed(1)}px`;
        autoGrowTextarea(ta);
      }
    }
  }

  function renderPageNotes(state) {
    const layer = state.annotNotesLayer;
    if (!layer) return;
    layer.replaceChildren();

    const rec = store.pages[state.pageNum];
    if (!rec?.notes?.length) return;

    const cardWidth = state.card.clientWidth || REF_PAGE_WIDTH;
    const scaleRatio = cardWidth / REF_PAGE_WIDTH;

    for (const note of rec.notes) {
      const wrap = document.createElement('div');
      wrap.className = `pdf-text-note bg-${note.bg || 'sticky'}${note.id === selectedNoteId ? ' is-selected' : ''}`;
      wrap.dataset.noteId = note.id;
      wrap.dataset.fontSize = String(note.fontSize || 16);
      wrap.style.insetInlineStart = `${(note.x * 100).toFixed(2)}%`;
      wrap.style.insetBlockStart = `${(note.y * 100).toFixed(2)}%`;
      wrap.style.inlineSize = `${((note.maxW || 0.34) * 100).toFixed(2)}%`;

      // Floating mini toolbar on the note itself (drag + A- / size / A+ + bg + delete)
      const miniBar = document.createElement('div');
      miniBar.className = 'note-minibar';

      const dragGrip = document.createElement('button');
      dragGrip.type = 'button';
      dragGrip.className = 'note-grip';
      dragGrip.title = 'Kéo để di chuyển ghi chú';
      dragGrip.textContent = '⠿ Kéo';

      const btnDec = document.createElement('button');
      btnDec.type = 'button';
      btnDec.className = 'note-mini-btn';
      btnDec.title = 'Giảm cỡ chữ';
      btnDec.textContent = 'A−';
      btnDec.addEventListener('pointerdown', (e) => e.preventDefault());
      btnDec.addEventListener('click', (e) => {
        e.stopPropagation();
        updateNoteFontSize(state.pageNum, note.id, (note.fontSize || 16) - 2);
      });

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'note-mini-size';
      sizeSpan.textContent = String(note.fontSize || 16);

      const btnInc = document.createElement('button');
      btnInc.type = 'button';
      btnInc.className = 'note-mini-btn';
      btnInc.title = 'Tăng cỡ chữ';
      btnInc.textContent = 'A+';
      btnInc.addEventListener('pointerdown', (e) => e.preventDefault());
      btnInc.addEventListener('click', (e) => {
        e.stopPropagation();
        updateNoteFontSize(state.pageNum, note.id, (note.fontSize || 16) + 2);
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'note-mini-btn note-del-btn';
      btnDel.title = 'Xóa ghi chú này';
      btnDel.textContent = '✕';
      btnDel.addEventListener('pointerdown', (e) => e.preventDefault());
      btnDel.addEventListener('click', (e) => {
        e.stopPropagation();
        rec.notes = rec.notes.filter((n) => n.id !== note.id);
        if (selectedNoteId === note.id) selectNote(null, null);
        saveStore();
        renderPageNotes(state);
        announce('Đã xóa ghi chú văn bản');
      });

      miniBar.append(dragGrip, btnDec, sizeSpan, btnInc, btnDel);

      const ta = document.createElement('textarea');
      ta.className = 'note-textarea';
      ta.rows = 1;
      ta.placeholder = 'Nhập ghi chú…';
      ta.value = note.text || '';
      ta.style.color = note.color || '#dc2626';
      ta.style.fontSize = `${((note.fontSize || 16) * scaleRatio).toFixed(1)}px`;

      ta.addEventListener('focus', () => {
        selectNote(state.pageNum, note.id);
      });

      ta.addEventListener('input', () => {
        note.text = ta.value;
        autoGrowTextarea(ta);
        saveStore();
      });

      // Width resize handle on right corner
      const resizeHandle = document.createElement('div');
      resizeHandle.className = 'note-resize-handle';
      resizeHandle.title = 'Kéo ngang để chỉnh độ rộng khung chữ';

      // Stop clicks on note from triggering Korean dictionary lookup underneath
      wrap.addEventListener('click', (e) => {
        e.stopPropagation();
        selectNote(state.pageNum, note.id);
      });

      // Dragging logic on grip
      let dragging = false;
      let grabOffsetX = 0;
      let grabOffsetY = 0;
      dragGrip.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectNote(state.pageNum, note.id);
        dragging = true;
        dragGrip.setPointerCapture(e.pointerId);
        const noteRect = wrap.getBoundingClientRect();
        grabOffsetX = e.clientX - noteRect.left;
        grabOffsetY = e.clientY - noteRect.top;
      });

      dragGrip.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const cardBounds = state.card.getBoundingClientRect();
        const nx = Math.max(0, Math.min(0.92, (e.clientX - cardBounds.left - grabOffsetX) / cardBounds.width));
        const ny = Math.max(0, Math.min(0.95, (e.clientY - cardBounds.top - grabOffsetY) / cardBounds.height));
        note.x = nx;
        note.y = ny;
        wrap.style.insetInlineStart = `${(nx * 100).toFixed(2)}%`;
        wrap.style.insetBlockStart = `${(ny * 100).toFixed(2)}%`;
      });

      dragGrip.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        saveStore();
      });

      // Width resizing logic
      let resizingW = false;
      resizeHandle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        resizingW = true;
        resizeHandle.setPointerCapture(e.pointerId);
      });

      resizeHandle.addEventListener('pointermove', (e) => {
        if (!resizingW) return;
        const cardBounds = state.card.getBoundingClientRect();
        const rightNorm = Math.max(note.x + 0.1, Math.min(0.99, (e.clientX - cardBounds.left) / cardBounds.width));
        note.maxW = rightNorm - note.x;
        wrap.style.inlineSize = `${(note.maxW * 100).toFixed(2)}%`;
        autoGrowTextarea(ta);
      });

      resizeHandle.addEventListener('pointerup', () => {
        if (!resizingW) return;
        resizingW = false;
        saveStore();
      });

      wrap.append(miniBar, ta, resizeHandle);
      layer.append(wrap);
      requestAnimationFrame(() => autoGrowTextarea(ta));
    }
  }

  /* ------------------------------------------------------------------------
     High-DPI Canvas Rasterizers for PDF Export & Crisp A4 Printing
     ------------------------------------------------------------------------ */
  function drawHighlightsToCanvas(pageNum, width, height) {
    const rec = store.pages[pageNum];
    if (!rec?.highlights?.length) return null;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Group or draw each highlight cleanly on an offscreen buffer so overlapping strokes don't double-darken
    for (const hl of rec.highlights) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      if (hl.kind === 'rect') {
        ctx.fillStyle = hl.color;
        ctx.fillRect(hl.x * width, hl.y * height, hl.w * width, hl.h * height);
      } else if (hl.kind === 'path' && hl.points?.length > 0) {
        ctx.strokeStyle = hl.color;
        ctx.lineWidth = ((hl.strokeWidth || 18) / REF_PAGE_WIDTH) * width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        hl.points.forEach((pt, idx) => {
          const px = pt[0] * width;
          const py = pt[1] * height;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      ctx.restore();
    }
    return canvas;
  }

  function wrapParagraphLines(ctx, paragraph, maxTextWidth) {
    if (!paragraph) return [''];
    const lines = [];
    let current = '';

    // Tokenize by spaces while allowing character-level wrap for long CJK/Korean tokens
    const words = paragraph.split(/(\s+)/);
    for (const token of words) {
      if (!token) continue;
      const test = current + token;
      if (ctx.measureText(test).width <= maxTextWidth) {
        current = test;
      } else if (ctx.measureText(token).width > maxTextWidth) {
        // Break long unspaced token character by character
        for (const ch of token) {
          if (ctx.measureText(current + ch).width > maxTextWidth && current.trim().length > 0) {
            lines.push(current);
            current = ch;
          } else {
            current += ch;
          }
        }
      } else {
        if (current.trim().length > 0) lines.push(current);
        current = token.trimStart();
      }
    }
    if (current.length > 0 || lines.length === 0) lines.push(current);
    return lines;
  }

  function drawNotesToCanvas(pageNum, width, height) {
    const rec = store.pages[pageNum];
    const validNotes = (rec?.notes || []).filter((n) => (n.text || '').trim().length > 0);
    if (!validNotes.length) return null;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const scale = width / REF_PAGE_WIDTH;

    for (const note of validNotes) {
      const fontPx = Math.round((note.fontSize || 16) * scale);
      const lineHeight = fontPx * 1.36;
      const padX = Math.round(7 * scale);
      const padY = Math.round(5 * scale);
      const x = Math.round(note.x * width);
      const y = Math.round(note.y * height);
      const boxMaxW = Math.round((note.maxW || 0.34) * width);
      const maxTextW = Math.max(40, boxMaxW - padX * 2);

      ctx.font = `600 ${fontPx}px "Be Vietnam Pro", "Noto Sans KR", system-ui, sans-serif`;
      ctx.textBaseline = 'top';

      const allLines = [];
      for (const rawPara of note.text.split(/\r?\n/)) {
        const wrapped = wrapParagraphLines(ctx, rawPara, maxTextW);
        allLines.push(...wrapped);
      }

      let measuredMaxLine = 0;
      for (const ln of allLines) {
        measuredMaxLine = Math.max(measuredMaxLine, ctx.measureText(ln).width);
      }

      const actualBoxW = Math.min(boxMaxW, Math.max(fontPx * 2, Math.ceil(measuredMaxLine + padX * 2)));
      const actualBoxH = Math.ceil(allLines.length * lineHeight + padY * 2);

      if (note.bg !== 'transparent') {
        ctx.save();
        ctx.fillStyle = note.bg === 'white' ? 'rgba(255, 255, 255, 0.94)' : 'rgba(254, 249, 195, 0.94)';
        ctx.strokeStyle = note.bg === 'white' ? '#94a3b8' : '#eab308';
        ctx.lineWidth = Math.max(1, 1.3 * scale);
        const r = Math.round(5 * scale);
        ctx.beginPath();
        ctx.roundRect(x, y, actualBoxW, actualBoxH, r);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = note.color || '#dc2626';
      allLines.forEach((ln, idx) => {
        ctx.fillText(ln, x + padX, y + padY + idx * lineHeight);
      });
    }

    return canvas;
  }

  function canvasToUint8Png(canvas) {
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  /* ------------------------------------------------------------------------
     Export Page Range Resolution + Download PDF (pdf-lib) + Print A4
     ------------------------------------------------------------------------ */
  function parsePageRangeString(str, maxPage) {
    const set = new Set();
    for (const part of (str || '').split(/[,;]+/)) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const m = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        const a = Math.max(1, Math.min(maxPage, Number(m[1])));
        const b = Math.max(1, Math.min(maxPage, Number(m[2])));
        for (let p = Math.min(a, b); p <= Math.max(a, b); p++) set.add(p);
      } else if (/^\d+$/.test(trimmed)) {
        const p = Number(trimmed);
        if (p >= 1 && p <= maxPage) set.add(p);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }

  function resolveSelectedExportPages() {
    const maxPage = getTotalPages();
    const checked = document.querySelector('input[name="export-scope"]:checked')?.value || 'all';
    if (checked === 'annotated') {
      const pages = getAnnotatedPageNumbers();
      return { scope: 'annotated', pages: pages.length > 0 ? pages : [getCurrentPage()] };
    }
    if (checked === 'range') {
      const pages = parsePageRangeString(exportRangeInput?.value || '', maxPage);
      return { scope: 'range', pages: pages.length > 0 ? pages : [getCurrentPage()] };
    }
    const all = Array.from({ length: maxPage }, (_, i) => i + 1);
    return { scope: 'all', pages: all };
  }

  async function downloadAnnotatedPdf() {
    const pdfDocProxy = getPdfDoc();
    if (!pdfDocProxy) return;

    const { scope, pages } = resolveSelectedExportPages();
    btnDownloadPdf.disabled = true;
    btnPrintPdf.disabled = true;

    try {
      exportProgressEl.hidden = false;
      exportProgressEl.textContent = 'Đang nạp thư viện xuất PDF (pdf-lib)…';

      const pdfLib = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
      const PDFDocument = pdfLib.PDFDocument || pdfLib.default?.PDFDocument;
      const BlendMode = pdfLib.BlendMode || pdfLib.default?.BlendMode;

      exportProgressEl.textContent = 'Đang đọc dữ liệu sách PDF gốc…';
      const rawBytes = await pdfDocProxy.getData();

      let targetPdf;
      let pageMap = []; // [{ srcPageNum, pdfPage }]

      if (scope === 'all') {
        targetPdf = await PDFDocument.load(rawBytes);
        const allPages = targetPdf.getPages();
        pageMap = allPages.map((pg, idx) => ({ srcPageNum: idx + 1, pdfPage: pg }));
      } else {
        const srcPdf = await PDFDocument.load(rawBytes);
        targetPdf = await PDFDocument.create();
        const copied = await targetPdf.copyPages(
          srcPdf,
          pages.map((p) => p - 1)
        );
        copied.forEach((pg, idx) => {
          targetPdf.addPage(pg);
          pageMap.push({ srcPageNum: pages[idx], pdfPage: pg });
        });
      }

      // Composite highlights + text notes ONLY on pages that actually have annotations
      let processedAnnotCount = 0;
      for (const { srcPageNum, pdfPage } of pageMap) {
        const rec = store.pages[srcPageNum];
        const hasHl = rec?.highlights?.length > 0;
        const hasNotes = rec?.notes?.some((n) => (n.text || '').trim().length > 0);
        if (!hasHl && !hasNotes) continue;

        processedAnnotCount++;
        exportProgressEl.textContent = `Đang ghép highlight & ghi chú vào trang ${srcPageNum}…`;

        const box = pdfPage.getCropBox?.() || pdfPage.getMediaBox();
        const pgX = box.x || 0;
        const pgY = box.y || 0;
        const pgW = box.width;
        const pgH = box.height;

        // Render overlays at crisp ~2.5x print DPI (~1650px wide)
        const rasterW = 1650;
        const rasterH = Math.round(rasterW * (pgH / pgW));

        if (hasHl) {
          const hlCanvas = drawHighlightsToCanvas(srcPageNum, rasterW, rasterH);
          if (hlCanvas) {
            const hlPng = await targetPdf.embedPng(canvasToUint8Png(hlCanvas));
            pdfPage.drawImage(hlPng, {
              x: pgX,
              y: pgY,
              width: pgW,
              height: pgH,
              ...(BlendMode?.Multiply ? { blendMode: BlendMode.Multiply } : {}),
            });
          }
        }

        if (hasNotes) {
          const notesCanvas = drawNotesToCanvas(srcPageNum, rasterW, rasterH);
          if (notesCanvas) {
            const notesPng = await targetPdf.embedPng(canvasToUint8Png(notesCanvas));
            pdfPage.drawImage(notesPng, {
              x: pgX,
              y: pgY,
              width: pgW,
              height: pgH,
            });
          }
        }
      }

      exportProgressEl.textContent = 'Đang đóng gói file PDF để tải về…';
      const outBytes = await targetPdf.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      const safeTitle = (getBookTitle() || 'SNU-Korean-1A').replace(/[^\p{L}\p{N}_-]+/gu, '-');
      const suffix =
        scope === 'all'
          ? 'ghi-chu-day-du'
          : `on-tap-${pages.length}-trang`;

      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle}-${suffix}.pdf`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      exportProgressEl.textContent = `✓ Đã tải xong file PDF (${pageMap.length} trang, ${processedAnnotCount} trang có ghi chú)!`;
      announce('Đã tải về file PDF có ghi chú thành công');
    } catch (err) {
      console.error('Export PDF failed:', err);
      exportProgressEl.textContent = `Lỗi khi tạo PDF: ${err.message}`;
    } finally {
      btnDownloadPdf.disabled = false;
      btnPrintPdf.disabled = false;
    }
  }

  async function printSelectedPages() {
    const pdfDocProxy = getPdfDoc();
    if (!pdfDocProxy) return;

    let { scope, pages } = resolveSelectedExportPages();
    if (pages.length > 35) {
      exportProgressEl.hidden = false;
      exportProgressEl.textContent =
        '💡 Để in trực tiếp sắc nét không tràn bộ nhớ trình duyệt, hãy chọn "Chỉ các trang có ghi chú" hoặc khoảng trang <= 35 trang (hoặc bấm "Tải PDF đã ghi chú" để in toàn bộ 263 trang).';
      return;
    }

    btnDownloadPdf.disabled = true;
    btnPrintPdf.disabled = true;
    exportProgressEl.hidden = false;

    try {
      printStage.replaceChildren();

      for (let i = 0; i < pages.length; i++) {
        const pageNum = pages[i];
        exportProgressEl.textContent = `Đang chuẩn bị bản in sắc nét trang ${pageNum} (${i + 1}/${pages.length})…`;

        const page = await pdfDocProxy.getPage(pageNum);
        const vp1 = page.getViewport({ scale: 1 });
        const printWidth = 1650;
        const scale = printWidth / vp1.width;
        const vp = page.getViewport({ scale });

        const composite = document.createElement('canvas');
        composite.width = Math.floor(vp.width);
        composite.height = Math.floor(vp.height);
        const ctx = composite.getContext('2d', { alpha: false });

        // 1. Base PDF page
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        page.cleanup();

        // 2. Multiply highlights right onto composite canvas so browser prints colors even without "Background graphics"
        const hlCanvas = drawHighlightsToCanvas(pageNum, composite.width, composite.height);
        if (hlCanvas) {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          ctx.drawImage(hlCanvas, 0, 0);
          ctx.restore();
        }

        // 3. Crisp Unicode text notes on top
        const notesCanvas = drawNotesToCanvas(pageNum, composite.width, composite.height);
        if (notesCanvas) {
          ctx.drawImage(notesCanvas, 0, 0);
        }

        const img = document.createElement('img');
        img.className = 'print-page-img';
        img.alt = `Trang in ${pageNum}`;
        img.src = composite.toDataURL('image/jpeg', 0.94);

        const sheet = document.createElement('div');
        sheet.className = 'print-page-sheet';
        sheet.append(img);
        printStage.append(sheet);
      }

      // Wait for all print images to decode before triggering window.print()
      await Promise.all(
        Array.from(printStage.querySelectorAll('img')).map((im) =>
          im.decode ? im.decode().catch(() => {}) : Promise.resolve()
        )
      );

      exportProgressEl.textContent = 'Đang mở hộp thoại máy in…';
      exportDialog.close();
      setTimeout(() => {
        window.print();
      }, 120);
    } catch (err) {
      console.error('Print preparation failed:', err);
      exportProgressEl.textContent = `Lỗi chuẩn bị bản in: ${err.message}`;
    } finally {
      btnDownloadPdf.disabled = false;
      btnPrintPdf.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     UI Controls & Swatches Initialization
     ------------------------------------------------------------------------ */
  function syncHighlightSwatches() {
    if (!hlColorGroup) return;
    for (const btn of hlColorGroup.querySelectorAll('.color-swatch')) {
      btn.setAttribute('aria-pressed', btn.dataset.color === highlightColor ? 'true' : 'false');
    }
  }

  function syncTextColorSwatches(activeHex) {
    if (!textColorGroup) return;
    for (const btn of textColorGroup.querySelectorAll('.color-swatch')) {
      btn.setAttribute('aria-pressed', btn.dataset.color === activeHex ? 'true' : 'false');
    }
  }

  function openExportModal() {
    cleanEmptyPages();
    const annotPages = getAnnotatedPageNumbers();
    if (exportSummaryEl) {
      if (annotPages.length > 0) {
        exportSummaryEl.textContent = `Bạn đã highlight / ghi chú trên ${annotPages.length} trang: PDF ${annotPages.join(', ')}.`;
        // Pre-select 'annotated' radio if user has notes so printing/reviewing is 1 click, while keeping 'all' easy to pick
      } else {
        exportSummaryEl.textContent = `Chưa có trang nào được ghi chú (trang đang xem hiện tại: PDF ${getCurrentPage()}).`;
      }
    }
    if (exportRangeInput && !exportRangeInput.value) {
      exportRangeInput.value = annotPages.length > 0 ? annotPages.join(', ') : String(getCurrentPage());
    }
    if (exportProgressEl) {
      exportProgressEl.hidden = true;
      exportProgressEl.textContent = '';
    }
    if (exportDialog && !exportDialog.open) {
      exportDialog.showModal();
    }
  }

  function initUI() {
    // Build highlight color swatches
    if (hlColorGroup) {
      for (const c of HIGHLIGHT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-swatch';
        btn.dataset.color = c.hex;
        btn.style.setProperty('--swatch-color', c.hex);
        btn.title = `Màu highlight: ${c.label}`;
        btn.setAttribute('aria-label', `Màu highlight ${c.label}`);
        btn.setAttribute('aria-pressed', c.hex === highlightColor ? 'true' : 'false');
        btn.addEventListener('click', () => {
          highlightColor = c.hex;
          if (highlightKind === 'eraser') setHighlightSubKind('rect');
          syncHighlightSwatches();
        });
        hlColorGroup.append(btn);
      }
    }

    // Build text ink color swatches
    if (textColorGroup) {
      for (const c of TEXT_COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-swatch';
        btn.dataset.color = c.hex;
        btn.style.setProperty('--swatch-color', c.hex);
        btn.title = `Màu chữ: ${c.label}`;
        btn.setAttribute('aria-label', `Màu chữ ${c.label}`);
        btn.setAttribute('aria-pressed', c.hex === defaultTextColor ? 'true' : 'false');
        btn.addEventListener('pointerdown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
          defaultTextColor = c.hex;
          syncTextColorSwatches(c.hex);
          if (selectedNoteId && selectedNotePage) {
            const rec = store.pages[selectedNotePage];
            const note = rec?.notes?.find((n) => n.id === selectedNoteId);
            if (note) {
              note.color = c.hex;
              saveStore();
              const st = getPageStates().get(selectedNotePage);
              const ta = st?.annotNotesLayer?.querySelector(`[data-note-id="${selectedNoteId}"] .note-textarea`);
              if (ta) ta.style.color = c.hex;
            }
          }
        });
        textColorGroup.append(btn);
      }
    }

    // Mode buttons
    btnModeLookup?.addEventListener('click', () => {
      selectNote(null, null);
      setToolMode('lookup');
    });
    btnModeHighlight?.addEventListener('click', () => {
      selectNote(null, null);
      setToolMode(toolMode === 'highlight' ? 'lookup' : 'highlight');
    });
    btnModeText?.addEventListener('click', () => {
      setToolMode(toolMode === 'text' ? 'lookup' : 'text');
    });

    function setHighlightSubKind(kind) {
      highlightKind = kind;
      pdfScroller.dataset.hlKind = kind;
      btnHlRect?.setAttribute('aria-pressed', kind === 'rect' ? 'true' : 'false');
      btnHlFree?.setAttribute('aria-pressed', kind === 'freehand' ? 'true' : 'false');
      btnHlEraser?.setAttribute('aria-pressed', kind === 'eraser' ? 'true' : 'false');
      if (toolMode === 'highlight') {
        setHelperStatus(
          kind === 'eraser'
            ? '🧹 Chế độ Tẩy highlight: Nhấn vào vết tô màu bất kỳ để xóa'
            : kind === 'freehand'
            ? '🖍️ Bút dạ quang vẽ tự do: Kéo chuột để tô hoặc khoanh vùng ngữ pháp'
            : '🖍️ Bút Highlight kéo dòng: Kéo chuột ngang qua từ / câu để tô màu ngay ngắn'
        );
      }
    }

    btnHlRect?.addEventListener('click', () => setHighlightSubKind('rect'));
    btnHlFree?.addEventListener('click', () => setHighlightSubKind('freehand'));
    btnHlEraser?.addEventListener('click', () => setHighlightSubKind('eraser'));
    hlSizeSelect?.addEventListener('change', () => {
      freehandThickness = Number(hlSizeSelect.value) || 18;
    });

    // Font size controls
    const applyToolbarFontSize = (val) => {
      const clamped = Math.max(8, Math.min(64, Math.round(val)));
      defaultFontSize = clamped;
      if (fontSizeInput) fontSizeInput.value = String(clamped);
      if (selectedNoteId && selectedNotePage) {
        updateNoteFontSize(selectedNotePage, selectedNoteId, clamped);
      }
    };

    btnFontDec?.addEventListener('pointerdown', (e) => e.preventDefault());
    btnFontDec?.addEventListener('click', () => applyToolbarFontSize(defaultFontSize - 2));

    btnFontInc?.addEventListener('pointerdown', (e) => e.preventDefault());
    btnFontInc?.addEventListener('click', () => applyToolbarFontSize(defaultFontSize + 2));

    fontSizeInput?.addEventListener('change', () => {
      const val = Number(fontSizeInput.value);
      if (Number.isFinite(val)) applyToolbarFontSize(val);
    });
    fontSizeInput?.addEventListener('input', () => {
      const val = Number(fontSizeInput.value);
      if (Number.isFinite(val) && val >= 8 && val <= 64) {
        defaultFontSize = Math.round(val);
        if (selectedNoteId && selectedNotePage) {
          updateNoteFontSize(selectedNotePage, selectedNoteId, defaultFontSize);
        }
      }
    });

    noteBgSelect?.addEventListener('change', () => {
      defaultNoteBg = noteBgSelect.value;
      if (selectedNoteId && selectedNotePage) {
        const rec = store.pages[selectedNotePage];
        const note = rec?.notes?.find((n) => n.id === selectedNoteId);
        if (note) {
          note.bg = defaultNoteBg;
          saveStore();
          const st = getPageStates().get(selectedNotePage);
          const wrap = st?.annotNotesLayer?.querySelector(`[data-note-id="${selectedNoteId}"]`);
          if (wrap) {
            wrap.classList.remove('bg-sticky', 'bg-transparent', 'bg-white');
            wrap.classList.add(`bg-${defaultNoteBg}`);
          }
        }
      }
    });

    // Undo last annotation
    btnUndo?.addEventListener('click', () => {
      while (undoStack.length > 0) {
        const last = undoStack.pop();
        const rec = store.pages[last.pageNum];
        if (!rec) continue;
        if (last.type === 'highlight') {
          const before = rec.highlights.length;
          rec.highlights = rec.highlights.filter((h) => h.id !== last.id);
          if (rec.highlights.length < before) {
            saveStore();
            const st = getPageStates().get(last.pageNum);
            if (st) renderPageHighlights(st);
            announce('Đã hoàn tác highlight vừa vẽ');
            return;
          }
        } else if (last.type === 'note') {
          const before = rec.notes.length;
          rec.notes = rec.notes.filter((n) => n.id !== last.id);
          if (rec.notes.length < before) {
            if (selectedNoteId === last.id) selectNote(null, null);
            saveStore();
            const st = getPageStates().get(last.pageNum);
            if (st) renderPageNotes(st);
            announce('Đã hoàn tác ghi chú vừa tạo');
            return;
          }
        }
      }
      announce('Không còn thao tác mới để hoàn tác');
    });

    // Clear current page annotations
    btnClearPage?.addEventListener('click', () => {
      const p = getCurrentPage();
      const rec = store.pages[p];
      if (!rec || (!rec.highlights?.length && !rec.notes?.length)) return;
      if (!window.confirm(`Xóa toàn bộ highlight và ghi chú trên trang PDF ${p}?`)) return;
      delete store.pages[p];
      if (selectedNotePage === p) selectNote(null, null);
      saveStore();
      const st = getPageStates().get(p);
      if (st) renderPageAnnotations(st);
      announce(`Đã xóa ghi chú trên trang ${p}`);
    });

    // Deselect note when clicking empty scroller background in lookup mode
    pdfScroller.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.pdf-text-note') && selectedNoteId) {
        selectNote(null, null);
        saveStore();
      }
    });

    // Export / Print modal triggers
    btnOpenExport?.addEventListener('click', openExportModal);
    btnDownloadPdf?.addEventListener('click', downloadAnnotatedPdf);
    btnPrintPdf?.addEventListener('click', printSelectedPages);

    exportRangeInput?.addEventListener('focus', () => {
      const radioRange = document.querySelector('input[name="export-scope"][value="range"]');
      if (radioRange) radioRange.checked = true;
    });

    // Cleanup print stage after printing to save memory
    window.addEventListener('afterprint', () => {
      printStage?.replaceChildren();
    });

    pdfScroller.dataset.annotTool = 'lookup';
    pdfScroller.dataset.hlKind = 'rect';
  }

  initUI();

  return {
    getToolMode: () => toolMode,
    setToolMode,
    attachLayersToPageCard,
    loadForCurrentBook,
    rescaleAllNoteFonts,
    openExportModal,
  };
}
