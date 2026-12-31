import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
import { createAnnotationController } from './annotations.js';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

const DEFAULT_PDF_URL = './book.pdf';
const HANGUL_RE = /[가-힣]/;
const CLEAN_EDGE_RE = /^[^가-힣ㄱ-ㅎㅏ-ㅣ]+|[^가-힣ㄱ-ㅎㅏ-ㅣ]+$/g;
const HISTORY_STORAGE_KEY = 'snu1a_naver_history_v1';
const THEME_STORAGE_KEY = 'snu1a_reader_theme_v1';
const GEMINI_KEY_STORAGE = 'snu1a_gemini_api_key_v1';

const TOC_ITEMS = [
  { title: 'Bìa sách & Giới thiệu', sub: '서울대 한국어+ Student’s Book 1A', pdfPage: 1, label: 'PDF 1' },
  { title: '머리말 · 일러두기', sub: 'Lời nói đầu & Hướng dẫn sử dụng sách', pdfPage: 5, label: 'PDF 5' },
  { title: '차례 · 교재 구성표', sub: 'Mục lục & Cấu trúc chương trình', pdfPage: 14, label: 'PDF 14' },
  { title: '등장인물 (Nhân vật)', sub: 'Giới thiệu các nhân vật trong sách', pdfPage: 19, label: 'PDF 19' },
  { title: '한글 배우기 (Học bảng chữ cái Hangul)', sub: 'Nguyên âm, phụ âm, patchim & luyện phát âm', pdfPage: 22, label: 'Hangul · PDF 22' },
  { title: '1단원 · 인사 (Chào hỏi)', sub: '1-1 저는 이유진이에요 · 1-2 유진 씨는 학생이에요?', pdfPage: 82, label: 'Tr. 20 · PDF 82' },
  { title: '2단원 · 교실과 방 (Lớp học & Căn phòng)', sub: '2-1 이게 뭐예요? · 2-2 방에 침대가 있어요', pdfPage: 102, label: 'Tr. 40 · PDF 102' },
  { title: '3단원 · 일상생활 (Sinh hoạt hằng ngày)', sub: '3-1 한국어를 공부해요 · 3-2 어디에서 운동해요?', pdfPage: 122, label: 'Tr. 60 · PDF 122' },
  { title: '4단원 · 위치와 장소 (Vị trí & Địa điểm)', sub: '4-1 우체국이 어디에 있어요? · 4-2 도서관에 가요', pdfPage: 142, label: 'Tr. 80 · PDF 142' },
  { title: '5단원 · 날짜와 주말 활동 (Ngày tháng & Cuối tuần)', sub: '5-1 생일이 언제예요? · 5-2 주말에 친구를 만났어요', pdfPage: 162, label: 'Tr. 100 · PDF 162' },
  { title: '6단원 · 물건 사기 (Mua sắm)', sub: '6-1 사과 세 개 주세요 · 6-2 이 신발은 얼마예요?', pdfPage: 182, label: 'Tr. 120 · PDF 182' },
  { title: '7단원 · 음식과 주문 (Ẩm식 & Gọi món)', sub: '7-1 비빔밥 하나 주세요 · 7-2 불고기가 맛있어요', pdfPage: 202, label: 'Tr. 140 · PDF 202' },
  { title: '8단원 · 날씨 (Thời tiết)', sub: '8-1 오늘 날씨가 어때요? · 8-2 눈이 오고 추워요', pdfPage: 222, label: 'Tr. 160 · PDF 222' },
  { title: '부록 (Phụ lục, Đáp án & Từ vựng)', sub: '듣기 지문 · 모범 답안 · 문법/어휘 색인', pdfPage: 242, label: 'Tr. 180 · PDF 242' },
];

const NAVER_URLS = {
  kovi: (q) =>
    `https://korean.dict.naver.com/kovidict/?w=${encodeURIComponent(q)}#/search?query=${encodeURIComponent(q)}`,
  koko: (q) =>
    `https://ko.dict.naver.com/?w=${encodeURIComponent(q)}#/search?query=${encodeURIComponent(q)}`,
  koen: (q) =>
    `https://korean.dict.naver.com/koendict/?w=${encodeURIComponent(q)}#/search?query=${encodeURIComponent(q)}`,
  kovi_example: (q) =>
    `https://korean.dict.naver.com/kovidict/?w=${encodeURIComponent(q)}&r=ex#/search?range=example&query=${encodeURIComponent(q)}`,
};

// DOM References
const workspace = document.getElementById('workspace');
const pdfScroller = document.getElementById('pdf-scroller');
const helperStatus = document.getElementById('helper-status');
const srStatus = document.getElementById('sr-status');
const bookTitleEl = document.getElementById('book-title');

const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const pageInput = document.getElementById('page-input');
const pageTotalEl = document.getElementById('page-total');
const btnZoomOut = document.getElementById('btn-zoom-out');
const btnZoomIn = document.getElementById('btn-zoom-in');
const zoomSelect = document.getElementById('zoom-select');
const btnToggleBoxes = document.getElementById('btn-toggle-boxes');
const btnRegionOcr = document.getElementById('btn-region-ocr');
const btnToggleDict = document.getElementById('btn-toggle-dict');
const btnOpenPdf = document.getElementById('btn-open-pdf');
const pdfFileInput = document.getElementById('pdf-file-input');
const btnTheme = document.getElementById('btn-theme');

const dictSearchForm = document.getElementById('dict-search-form');
const dictInput = document.getElementById('dict-input');
const stemChipsEl = document.getElementById('stem-chips');
let naverIframe = document.getElementById('naver-iframe');
const dictEmptyState = document.getElementById('dict-empty-state');
const naverExternalLink = document.getElementById('naver-external-link');
const btnSpeak = document.getElementById('btn-speak');
const btnCopyWord = document.getElementById('btn-copy-word');
const btnCloseDict = document.getElementById('btn-close-dict');
const dictHistoryEl = document.getElementById('dict-history');
const hoverPill = document.getElementById('word-hover-pill');
const paneResizer = document.getElementById('pane-resizer');
const tocDialog = document.getElementById('toc-dialog');
const tocList = document.getElementById('toc-list');
const btnToc = document.getElementById('btn-toc');
const btnGoogleAi = document.getElementById('btn-google-ai');
const geminiDialog = document.getElementById('gemini-dialog');
const geminiForm = document.getElementById('gemini-form');
const geminiKeyInput = document.getElementById('gemini-key-input');
const btnClearGemini = document.getElementById('btn-clear-gemini');

// Application State
let pdfDoc = null;
let totalPages = 0;
let currentPage = 1;
let basePageRatio = 1980 / 2745; // default SNU 1A aspect ratio
let basePageWidthPt = 595;
let zoomMode = 'fit'; // 'fit' or numeric multiplier
let isDefaultBook = true;

let currentWord = '';
let currentRawClickedWord = '';
let currentDictMode = 'kovi';
let lastIframeBaseOriginMode = '';
let activeWordButton = null;
let regionOcrEnabled = false;
let liveOcrWorkerPromise = null;
let annotCtrl = null;
let currentBookKey = 'default_snu_1a';

// Per-page state map: pageNum -> { card, rendered, rendering, renderTask, ocrWords }
const pageStates = new Map();
let pageObserver = null;
let activePageTrackerObserver = null;

/* ==========================================================================
   1. Modern Web Guidance Progressive Enhancement Fallbacks
   ========================================================================== */
function initPlatformFallbacks() {
  // Roving tabindex fallback for role="toolbar" when native focusgroup is unsupported
  const toolbar = document.getElementById('reader-toolbar');
  if (toolbar && !('focusGroup' in HTMLElement.prototype)) {
    const items = Array.from(toolbar.querySelectorAll('button, input, select'));
    items.forEach((el, i) => {
      el.tabIndex = i === 0 ? 0 : -1;
    });
    toolbar.addEventListener('focusin', ({ target }) => {
      if (items.includes(target)) {
        items.forEach((el) => {
          el.tabIndex = el === target ? 0 : -1;
        });
      }
    });
    toolbar.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        return;
      }
      const idx = items.indexOf(e.target);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = items.length - 1;
      if (nextIdx !== -1) {
        e.preventDefault();
        items[nextIdx].focus();
      }
    });
  }

  // Invoker commands fallback (command="show-modal" commandfor="...")
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    if (btnToc && tocDialog) {
      btnToc.addEventListener('click', () => {
        if (!tocDialog.open) tocDialog.showModal();
      });
    }
    if (btnGoogleAi && geminiDialog) {
      btnGoogleAi.addEventListener('click', () => {
        if (!geminiDialog.open) geminiDialog.showModal();
      });
    }
  }

  // Dialog closedby="any" light-dismiss fallback
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dlg);
      });
      dlg.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dlg)) dlg.close();
      });
    }
  }
}

function announce(msg) {
  if (srStatus) srStatus.textContent = msg;
}

/* ==========================================================================
   2. Korean Morphological Stem & Particle Suggestion Engine
   ========================================================================== */
const PARTICLES = [
  ['에서는', 'trợ từ'],
  ['에서도', 'trợ từ'],
  ['에게서', 'trợ từ'],
  ['한테서', 'trợ từ'],
  ['으로부터', 'trợ từ'],
  ['로부터', 'trợ từ'],
  ['들하고', 'số nhiều + với'],
  ['들이랑', 'số nhiều + với'],
  ['들의', 'số nhiều + của'],
  ['들은', 'số nhiều'],
  ['들이', 'số nhiều'],
  ['들을', 'số nhiều'],
  ['들과', 'số nhiều'],
  ['에서', 'tại/ở'],
  ['에게', 'cho/tới'],
  ['한테', 'cho/tới'],
  ['하고', 'và/với'],
  ['이랑', 'và/với'],
  ['으로', 'bằng/hướng'],
  ['부터', 'từ'],
  ['까지', 'đến'],
  ['마다', 'mỗi'],
  ['처럼', 'như'],
  ['보다', 'hơn'],
  ['밖에', 'ngoài'],
  ['이나', 'hoặc'],
  ['에는', 'ở/vào'],
  ['에도', 'cũng ở'],
  ['은', 'chủ đề'],
  ['는', 'chủ đề'],
  ['이', 'chủ ngữ'],
  ['가', 'chủ ngữ'],
  ['을', 'tân ngữ'],
  ['를', 'tân ngữ'],
  ['의', 'sở hữu'],
  ['에', 'ở/lúc'],
  ['도', 'cũng'],
  ['만', 'chỉ'],
  ['와', 'và'],
  ['과', 'và'],
  ['로', 'bằng/hướng'],
  ['랑', 'với'],
];

const VERB_ENDINGS = [
  { suffix: ' 공부해요', replace: '공부하다', tag: 'động từ gốc' },
  { suffix: '했어요', replace: '하다', tag: 'gốc -하다' },
  { suffix: '해요', replace: '하다', tag: 'gốc -하다' },
  { suffix: '합니다', replace: '하다', tag: 'gốc -하다' },
  { suffix: '합니까', replace: '하다', tag: 'gốc -하다' },
  { suffix: '하세요', replace: '하다', tag: 'gốc -하다' },
  { suffix: '있어요', replace: '있다', tag: 'gốc -있다' },
  { suffix: '있습니다', replace: '있다', tag: 'gốc -있다' },
  { suffix: '있었어요', replace: '있다', tag: 'gốc -있다' },
  { suffix: '없어요', replace: '없다', tag: 'gốc -없다' },
  { suffix: '없습니다', replace: '없다', tag: 'gốc -없다' },
  { suffix: '워요', replace: null, bIrregular: true, tag: 'bất quy tắc ㅂ' },
  { suffix: '웠어요', replace: null, bIrregular: true, tag: 'bất quy tắc ㅂ' },
  { suffix: '으세요', replace: '다', tag: 'động từ gốc' },
  { suffix: '세요', replace: '다', tag: 'động từ gốc' },
  { suffix: '습니다', replace: '다', tag: 'gốc từ' },
  { suffix: '습니까', replace: '다', tag: 'gốc từ' },
  { suffix: '았어요', replace: '다', tag: 'gốc từ' },
  { suffix: '었어요', replace: '다', tag: 'gốc từ' },
  { suffix: '아요', replace: '다', tag: 'gốc từ' },
  { suffix: '어요', replace: '다', tag: 'gốc từ' },
];

function addBatchimB(syllable) {
  const code = syllable.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null;
  const offset = code - 0xac00;
  if (offset % 28 !== 0) return null; // Already has batchim
  return String.fromCharCode(code + 17); // +17 = ㅂ batchim
}

function stripBatchimB_N(syllable) {
  const code = syllable.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null;
  const offset = code - 0xac00;
  const jong = offset % 28;
  // 17 = ㅂ (e.g. 입 -> 이, 반갑 -> 반가, 맛있/먹...)
  if (jong === 17) {
    return String.fromCharCode(code - 17);
  }
  return null;
}

export function analyzeKoreanSuggestions(rawWord) {
  const cleaned = (rawWord || '').replace(CLEAN_EDGE_RE, '').trim();
  if (!cleaned || !HANGUL_RE.test(cleaned)) return [];

  const suggestions = [];
  const seen = new Set();
  const push = (word, label) => {
    if (!word || !HANGUL_RE.test(word) || seen.has(word)) return;
    seen.add(word);
    suggestions.push({ word, label });
  };

  // Always include the exact clicked word
  push(cleaned, 'từ đã nhấn');

  // 1. Copula endings (-이에요 / -예요 / -입니다 / -입니까 / -이네요)
  for (const cop of ['이에요', '예요', '입니다', '입니까', '이네요', '이군요', '이어요']) {
    if (cleaned.endsWith(cop) && cleaned.length > cop.length) {
      const noun = cleaned.slice(0, -cop.length);
      push(noun, 'danh từ gốc');
    }
  }

  // 2. Verb / adjective polite endings
  for (const rule of VERB_ENDINGS) {
    if (cleaned.endsWith(rule.suffix) && cleaned.length > rule.suffix.length) {
      const prefix = cleaned.slice(0, -rule.suffix.length);
      if (rule.bIrregular && prefix.length >= 1) {
        const lastChar = prefix[prefix.length - 1];
        const withB = addBatchimB(lastChar);
        if (withB) {
          push(prefix.slice(0, -1) + withB + '다', rule.tag);
        }
      } else if (rule.replace) {
        push(prefix + rule.replace, rule.tag);
        if (rule.replace === '하다' && prefix.length >= 2) {
          push(prefix, 'danh từ');
        }
      }
    }
  }

  // Handle -ㅂ니다 / -ㅂ니까 (e.g. 갑니다 -> 가다, 마십니다 -> 마시다, 감사합니다 -> 감사하다)
  for (const pSuffix of ['니다', '니까']) {
    if (cleaned.endsWith(pSuffix) && cleaned.length > pSuffix.length) {
      const stemPart = cleaned.slice(0, -pSuffix.length);
      const last = stemPart[stemPart.length - 1];
      const noB = stripBatchimB_N(last);
      if (noB) {
        const base = stemPart.slice(0, -1) + noB;
        if (base.endsWith('하')) push(base + '다', 'gốc -하다');
        else push(base + '다', 'động từ gốc');
      }
    }
  }

  // Handle contracted vowel + 요 (e.g. 가요->가다, 만나요->만나다, 와요->오다, 봐요->보다, 마셔요->마시다)
  if (
    cleaned.endsWith('요') &&
    cleaned.length >= 2 &&
    !cleaned.endsWith('어요') &&
    !cleaned.endsWith('아요') &&
    !cleaned.endsWith('해요') &&
    !cleaned.endsWith('예요') &&
    !cleaned.endsWith('에요')
  ) {
    const stem = cleaned.slice(0, -1);
    const last = stem[stem.length - 1];
    if (last === '와') push(stem.slice(0, -1) + '오다', 'động từ gốc');
    else if (last === '봐') push(stem.slice(0, -1) + '보다', 'động từ gốc');
    else if (last === '마셔' || stem.endsWith('셔')) push(stem.slice(0, -1) + '시다', 'động từ gốc');
    else push(stem + '다', 'gốc -다');
  }

  // 3. Particles (조사)
  for (const [p, tag] of PARTICLES) {
    if (cleaned.endsWith(p) && cleaned.length > p.length) {
      const stem = cleaned.slice(0, -p.length);
      if (stem.length >= 1) {
        push(stem, `bỏ -${p}`);
        if (stem.endsWith('들') && stem.length >= 2) {
          push(stem.slice(0, -1), 'danh từ đơn');
        }
      }
      break;
    }
  }

  return suggestions.slice(0, 6);
}

/* ==========================================================================
   3. Naver Dictionary Lookup, Tabs, History & Pronunciation
   ========================================================================== */
function openDictionaryPanel() {
  workspace.classList.add('dict-open');
  btnToggleDict.setAttribute('aria-pressed', 'true');
}

function closeDictionaryPanel() {
  workspace.classList.remove('dict-open');
  btnToggleDict.setAttribute('aria-pressed', 'false');
}

function navigateNaverIframe(word, mode) {
  const urlBuilder = NAVER_URLS[mode] || NAVER_URLS.kovi;
  const targetUrl = urlBuilder(word);
  naverExternalLink.href = targetUrl;
  dictEmptyState.hidden = true;

  // Replace iframe element cleanly so every word click loads reliably without blank cross-origin hash issues or history pollution
  const freshFrame = document.createElement('iframe');
  freshFrame.id = 'naver-iframe';
  freshFrame.className = 'naver-iframe';
  freshFrame.title = `Kết quả Từ điển Naver cho ${word}`;
  freshFrame.src = targetUrl;
  naverIframe.replaceWith(freshFrame);
  naverIframe = freshFrame;
}

function renderStemChips(rawWord, activeLookupWord) {
  const suggestions = analyzeKoreanSuggestions(rawWord);
  if (suggestions.length <= 1) {
    stemChipsEl.hidden = true;
    stemChipsEl.replaceChildren();
    return;
  }

  stemChipsEl.hidden = false;
  stemChipsEl.replaceChildren();

  const label = document.createElement('span');
  label.className = 'chips-label';
  label.textContent = 'Gợi ý gốc từ:';
  stemChipsEl.append(label);

  for (const item of suggestions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn' + (item.word === activeLookupWord ? ' is-selected' : '');
    btn.textContent = item.word + ' ';
    const small = document.createElement('small');
    small.textContent = `(${item.label})`;
    btn.append(small);
    btn.addEventListener('click', () => {
      lookupKoreanWord(item.word, { rawSourceWord: rawWord, keepChips: true });
    });
    stemChipsEl.append(btn);
  }
}

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((w) => typeof w === 'string' && w.length > 0) : [];
  } catch {
    return [];
  }
}

function saveToHistory(word) {
  const list = loadHistory().filter((w) => w !== word);
  list.unshift(word);
  const trimmed = list.slice(0, 14);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  renderHistoryBar(trimmed);
}

function renderHistoryBar(items = loadHistory()) {
  if (!items.length) {
    dictHistoryEl.hidden = true;
    dictHistoryEl.replaceChildren();
    return;
  }
  dictHistoryEl.hidden = false;
  dictHistoryEl.replaceChildren();

  const label = document.createElement('span');
  label.className = 'chips-label';
  label.style.flexShrink = '0';
  label.textContent = 'Vừa tra:';
  dictHistoryEl.append(label);

  for (const word of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.style.flexShrink = '0';
    btn.textContent = word;
    btn.addEventListener('click', () => lookupKoreanWord(word));
    dictHistoryEl.append(btn);
  }
}

export function lookupKoreanWord(word, opts = {}) {
  const cleaned = (word || '').trim();
  if (!cleaned) return;

  currentWord = cleaned;
  if (!opts.keepChips) {
    currentRawClickedWord = opts.rawSourceWord || cleaned;
  }
  dictInput.value = cleaned;

  openDictionaryPanel();
  renderStemChips(currentRawClickedWord, cleaned);
  navigateNaverIframe(cleaned, currentDictMode);
  saveToHistory(cleaned);
  announce(`Đang tra từ điển Naver cho từ ${cleaned}`);
}

function speakCurrentWord() {
  const text = (dictInput.value || currentWord || '').trim();
  if (!text) return;
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ko-KR';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
    announce(`Đang phát âm ${text}`);
  }
}

/* ==========================================================================
   4. PDF Page Rendering + Clickable Korean Word Hotspots
   ========================================================================== */
function formatBookPageBadge(pdfPage) {
  if (!isDefaultBook) return `Trang ${pdfPage}`;
  if (pdfPage >= 22 && pdfPage <= 81) {
    return `PDF ${pdfPage} · Hangul tr. ${pdfPage - 21}`;
  }
  if (pdfPage >= 82) {
    return `PDF ${pdfPage} · Sách tr. ${pdfPage - 62}`;
  }
  return `PDF ${pdfPage}`;
}

function computeTargetPageDimensions() {
  const scrollerWidth = Math.max(280, pdfScroller.clientWidth - 36);
  let targetWidth;
  if (zoomMode === 'fit') {
    targetWidth = Math.min(scrollerWidth, 860);
  } else {
    const factor = Number(zoomMode) || 1;
    targetWidth = Math.round(740 * factor);
  }
  const targetHeight = Math.round(targetWidth / basePageRatio);
  return { targetWidth, targetHeight };
}

function buildPageCards() {
  pdfScroller.replaceChildren();
  pageStates.clear();

  const { targetWidth, targetHeight } = computeTargetPageDimensions();

  for (let p = 1; p <= totalPages; p++) {
    const card = document.createElement('div');
    card.className = 'pdf-page-card';
    card.dataset.page = String(p);
    card.style.inlineSize = `${targetWidth}px`;
    card.style.blockSize = `${targetHeight}px`;

    const placeholder = document.createElement('div');
    placeholder.className = 'page-placeholder';
    placeholder.textContent = `Đang tải trang ${p}…`;

    const wordLayer = document.createElement('div');
    wordLayer.className = 'korean-word-layer';

    const regionLayer = document.createElement('div');
    regionLayer.className = 'region-select-layer';
    regionLayer.hidden = !regionOcrEnabled;
    attachRegionOcrHandlers(regionLayer, p);

    const badge = document.createElement('span');
    badge.className = 'page-badge';
    badge.textContent = formatBookPageBadge(p);

    card.append(placeholder, wordLayer, regionLayer, badge);
    pdfScroller.append(card);

    const preIndexed =
      isDefaultBook && window.SNU_OCR_DATA?.pages?.[p] ? window.SNU_OCR_DATA.pages[p] : null;

    const state = {
      pageNum: p,
      card,
      placeholder,
      wordLayer,
      regionLayer,
      canvas: null,
      rendered: false,
      rendering: false,
      ocrWords: preIndexed,
      wordsPopulated: false,
    };
    pageStates.set(p, state);
    annotCtrl?.attachLayersToPageCard(state);
  }

  setupObservers();
}

function populateWordHotspots(state, wordsArray) {
  state.wordLayer.replaceChildren();
  if (!wordsArray || !wordsArray.length) return;

  const frag = document.createDocumentFragment();
  for (const entry of wordsArray) {
    const [x, y, w, h, word] = entry;
    if (!word || !HANGUL_RE.test(word)) continue;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kr-word';
    btn.style.insetInlineStart = `${(x / 100).toFixed(2)}%`;
    btn.style.insetBlockStart = `${(y / 100).toFixed(2)}%`;
    btn.style.inlineSize = `${(w / 100).toFixed(2)}%`;
    btn.style.blockSize = `${(h / 100).toFixed(2)}%`;
    btn.dataset.word = word;
    btn.setAttribute('aria-label', `Tra từ ${word} trên Naver`);
    btn.textContent = word;

    frag.append(btn);
  }

  state.wordLayer.append(frag);
  state.wordsPopulated = true;
}

async function extractNativePdfTextWords(page, viewport) {
  try {
    const textContent = await page.getTextContent();
    if (!textContent?.items?.length) return [];

    const words = [];
    const vpWidth = viewport.width;
    const vpHeight = viewport.height;

    for (const item of textContent.items) {
      const str = item.str?.trim();
      if (!str || !HANGUL_RE.test(str)) continue;

      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height * viewport.scale) || 16;
      const itemLeft = tx[4];
      const itemTop = tx[5] - fontHeight * 0.88;
      const itemWidth = (item.width ? item.width * viewport.scale : str.length * fontHeight * 0.8);

      // Split whitespace-separated tokens inside the PDF text run
      const tokens = str.split(/\s+/);
      const totalChars = str.length || 1;
      let offsetChars = 0;

      for (const rawTok of tokens) {
        const cleaned = rawTok.replace(CLEAN_EDGE_RE, '');
        const tokLen = rawTok.length;
        if (cleaned && HANGUL_RE.test(cleaned)) {
          const subLeft = itemLeft + (offsetChars / totalChars) * itemWidth;
          const subW = Math.max(8, (tokLen / totalChars) * itemWidth);
          const x = Math.max(0, Math.round((subLeft / vpWidth) * 10000));
          const y = Math.max(0, Math.round((itemTop / vpHeight) * 10000));
          const w = Math.min(10000 - x, Math.max(25, Math.round((subW / vpWidth) * 10000)));
          const h = Math.min(10000 - y, Math.max(25, Math.round((fontHeight * 1.1 / vpHeight) * 10000)));
          words.push([x, y, w, h, cleaned]);
        }
        offsetChars += tokLen + 1;
      }
    }
    return words;
  } catch {
    return [];
  }
}

async function renderPdfPage(pageNum) {
  const state = pageStates.get(pageNum);
  if (!state || state.rendered || state.rendering || !pdfDoc) return;

  state.rendering = true;
  try {
    const page = await pdfDoc.getPage(pageNum);
    const cssWidth = state.card.clientWidth || computeTargetPageDimensions().targetWidth;
    const unscaledVp = page.getViewport({ scale: 1 });
    const cssScale = cssWidth / unscaledVp.width;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    const renderViewport = page.getViewport({ scale: cssScale * dpr });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(renderViewport.width);
    canvas.height = Math.floor(renderViewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });

    await page.render({
      canvasContext: ctx,
      viewport: renderViewport,
    }).promise;

    if (state.canvas) state.canvas.remove();
    state.canvas = canvas;
    state.card.prepend(canvas);
    state.placeholder.hidden = true;
    state.rendered = true;

    // Populate clickable Korean words
    if (state.ocrWords && state.ocrWords.length > 0) {
      if (!state.wordsPopulated) populateWordHotspots(state, state.ocrWords);
    } else {
      const nativeWords = await extractNativePdfTextWords(page, renderViewport);
      if (nativeWords.length > 0) {
        state.ocrWords = nativeWords;
        populateWordHotspots(state, nativeWords);
      }
    }

    page.cleanup();
  } catch (err) {
    console.error(`Lỗi hiển thị trang ${pageNum}:`, err);
    state.placeholder.textContent = `Không thể tải trang ${pageNum}`;
  } finally {
    state.rendering = false;
  }
}

function evictDistantPages(centerPage) {
  for (const [p, st] of pageStates.entries()) {
    if (st.rendered && Math.abs(p - centerPage) > 16) {
      if (st.canvas) {
        st.canvas.width = 1;
        st.canvas.height = 1;
        st.canvas.remove();
        st.canvas = null;
      }
      st.placeholder.hidden = false;
      st.rendered = false;
    }
  }
}

function setupObservers() {
  if (pageObserver) pageObserver.disconnect();
  if (activePageTrackerObserver) activePageTrackerObserver.disconnect();

  pageObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const p = Number(entry.target.dataset.page);
          renderPdfPage(p);
        }
      }
    },
    { root: pdfScroller, rootMargin: '1100px 0px' }
  );

  activePageTrackerObserver = new IntersectionObserver(
    (entries) => {
      let bestPage = null;
      let bestRatio = 0;
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
          bestRatio = entry.intersectionRatio;
          bestPage = Number(entry.target.dataset.page);
        }
      }
      if (bestPage && bestPage !== currentPage) {
        setCurrentPageIndicator(bestPage);
        evictDistantPages(bestPage);
      }
    },
    { root: pdfScroller, threshold: [0.25, 0.55, 0.8] }
  );

  for (const st of pageStates.values()) {
    pageObserver.observe(st.card);
    activePageTrackerObserver.observe(st.card);
  }
}

function setCurrentPageIndicator(pageNum) {
  currentPage = pageNum;
  if (document.activeElement !== pageInput) {
    pageInput.value = String(pageNum);
  }
  btnPrev.setAttribute('aria-disabled', pageNum <= 1 ? 'true' : 'false');
  btnNext.setAttribute('aria-disabled', pageNum >= totalPages ? 'true' : 'false');
}

export function scrollToPage(pageNum, smooth = false) {
  const clamped = Math.max(1, Math.min(totalPages || 1, Math.round(pageNum)));
  const st = pageStates.get(clamped);
  if (!st) return;
  setCurrentPageIndicator(clamped);
  renderPdfPage(clamped);
  st.card.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'start' });
}

function resizeAllPageCards() {
  if (!totalPages) return;
  const anchorPage = currentPage;
  const { targetWidth, targetHeight } = computeTargetPageDimensions();

  for (const st of pageStates.values()) {
    st.card.style.inlineSize = `${targetWidth}px`;
    st.card.style.blockSize = `${targetHeight}px`;
    // Re-render visible canvases cleanly at new resolution
    if (st.rendered) {
      st.rendered = false;
    }
  }

  scrollToPage(anchorPage, false);
  annotCtrl?.rescaleAllNoteFonts();
  for (let p = Math.max(1, anchorPage - 1); p <= Math.min(totalPages, anchorPage + 2); p++) {
    renderPdfPage(p);
  }
}

/* ==========================================================================
   5. Drag-to-OCR Region Selection (Live Tesseract.js Fallback for Any Spot)
   ========================================================================== */
async function recognizeKoreanFromCrop(cropCanvas) {
  const apiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  if (apiKey) {
    try {
      const base64Png = cropCanvas.toDataURL('image/png').split(',')[1];
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Read the Korean word closest to the center of this textbook crop. Reply with ONLY that single Korean word (or short phrase if selected), no punctuation, no explanation. If there is no Korean text, reply NONE.',
                  },
                  { inlineData: { mimeType: 'image/png', data: base64Png } },
                ],
              },
            ],
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const candidate = (json?.candidates?.[0]?.content?.parts?.[0]?.text || '')
          .trim()
          .replace(CLEAN_EDGE_RE, '');
        if (candidate && candidate !== 'NONE' && HANGUL_RE.test(candidate)) {
          return candidate;
        }
      }
    } catch (err) {
      console.warn('Gemini Vision fallback to Tesseract:', err);
    }
  }

  const worker = await getLiveBrowserOcrWorker();
  const { data } = await worker.recognize(cropCanvas);
  const raw = (data.text || '').replace(/\s+/g, ' ').trim();
  const tokens = raw
    .split(/\s+/)
    .map((t) => t.replace(CLEAN_EDGE_RE, ''))
    .filter((t) => HANGUL_RE.test(t));
  if (tokens.length > 0) {
    // Pick token near center or longest clean Hangul word in spot crop
    return tokens.sort((a, b) => b.length - a.length)[0];
  }
  return '';
}

async function spotClickOcrOnCard(cardEl, clientX, clientY) {
  const pageNum = Number(cardEl.dataset.page);
  const st = pageStates.get(pageNum);
  if (!st?.canvas) return;

  const bounds = cardEl.getBoundingClientRect();
  const relX = clientX - bounds.left;
  const relY = clientY - bounds.top;

  const pulse = document.createElement('div');
  pulse.className = 'lens-spot-pulse';
  pulse.style.insetInlineStart = `${relX}px`;
  pulse.style.insetBlockStart = `${relY}px`;
  cardEl.append(pulse);

  try {
    const scaleX = st.canvas.width / bounds.width;
    const scaleY = st.canvas.height / bounds.height;

    const boxW = Math.round(170 * scaleX);
    const boxH = Math.round(58 * scaleY);
    const sx = Math.max(0, Math.min(st.canvas.width - boxW, Math.round(relX * scaleX - boxW / 2)));
    const sy = Math.max(0, Math.min(st.canvas.height - boxH, Math.round(relY * scaleY - boxH / 2)));
    const sw = Math.min(boxW, st.canvas.width - sx);
    const sh = Math.min(boxH, st.canvas.height - sy);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw * 2;
    cropCanvas.height = sh * 2;
    const cctx = cropCanvas.getContext('2d');
    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    cctx.drawImage(st.canvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);

    helperStatus.textContent = '🔍 Đang đọc chữ tiếng Hàn tại vị trí bạn nhấn…';
    const recognized = await recognizeKoreanFromCrop(cropCanvas);
    if (recognized && HANGUL_RE.test(recognized)) {
      helperStatus.textContent = `Đã nhận diện: "${recognized}" → Mở Từ điển Naver`;
      lookupKoreanWord(recognized, { rawSourceWord: recognized });
    } else {
      updateReadyStatus();
    }
  } catch (err) {
    console.error('Spot OCR error:', err);
    updateReadyStatus();
  } finally {
    pulse.remove();
  }
}
async function getLiveBrowserOcrWorker() {
  if (!liveOcrWorkerPromise) {
    helperStatus.textContent = 'Đang khởi tạo bộ nhận diện chữ Hàn (OCR)…';
    liveOcrWorkerPromise = (async () => {
      const mod = await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/+esm');
      const createWorker = mod.createWorker || mod.default?.createWorker;
      const worker = await createWorker('kor');
      return worker;
    })();
  }
  return liveOcrWorkerPromise;
}

function attachRegionOcrHandlers(layerEl, pageNum) {
  let startX = 0;
  let startY = 0;
  let rectEl = null;

  layerEl.addEventListener('pointerdown', (e) => {
    if (!regionOcrEnabled) return;
    e.preventDefault();
    layerEl.setPointerCapture(e.pointerId);
    const bounds = layerEl.getBoundingClientRect();
    startX = e.clientX - bounds.left;
    startY = e.clientY - bounds.top;

    rectEl = document.createElement('div');
    rectEl.className = 'region-rect';
    rectEl.style.insetInlineStart = `${startX}px`;
    rectEl.style.insetBlockStart = `${startY}px`;
    rectEl.style.inlineSize = '0px';
    rectEl.style.blockSize = '0px';
    layerEl.append(rectEl);
  });

  layerEl.addEventListener('pointermove', (e) => {
    if (!rectEl) return;
    const bounds = layerEl.getBoundingClientRect();
    const curX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
    const curY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));

    const left = Math.min(startX, curX);
    const top = Math.min(startY, curY);
    const width = Math.abs(curX - startX);
    const height = Math.abs(curY - startY);

    rectEl.style.insetInlineStart = `${left}px`;
    rectEl.style.insetBlockStart = `${top}px`;
    rectEl.style.inlineSize = `${width}px`;
    rectEl.style.blockSize = `${height}px`;
  });

  layerEl.addEventListener('pointerup', async (e) => {
    if (!rectEl) return;
    const bounds = layerEl.getBoundingClientRect();
    const curX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
    const curY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));

    const left = Math.min(startX, curX);
    const top = Math.min(startY, curY);
    const width = Math.abs(curX - startX);
    const height = Math.abs(curY - startY);

    rectEl.remove();
    rectEl = null;

    if (width < 12 || height < 10) return;

    const st = pageStates.get(pageNum);
    if (!st?.canvas) await renderPdfPage(pageNum);
    if (!st?.canvas) return;

    // Crop from high-DPI rendered canvas with padding
    const scaleX = st.canvas.width / bounds.width;
    const scaleY = st.canvas.height / bounds.height;
    const pad = 6;
    const sx = Math.max(0, Math.floor(left * scaleX - pad));
    const sy = Math.max(0, Math.floor(top * scaleY - pad));
    const sw = Math.min(st.canvas.width - sx, Math.ceil(width * scaleX + pad * 2));
    const sh = Math.min(st.canvas.height - sy, Math.ceil(height * scaleY + pad * 2));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw * 2;
    cropCanvas.height = sh * 2;
    const cctx = cropCanvas.getContext('2d');
    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    cctx.drawImage(st.canvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);

    try {
      helperStatus.textContent = 'Đang nhận diện chữ tiếng Hàn trong vùng chọn…';
      const recognized = await recognizeKoreanFromCrop(cropCanvas);

      if (recognized && HANGUL_RE.test(recognized)) {
        helperStatus.textContent = `Đã nhận diện: "${recognized}"`;
        setRegionOcrMode(false);
        lookupKoreanWord(recognized);
      } else {
        helperStatus.textContent = 'Không tìm thấy chữ tiếng Hàn rõ trong vùng vừa chọn. Hãy kéo rộng hơn một chút!';
      }
    } catch (err) {
      console.error('Region OCR failed:', err);
      helperStatus.textContent = 'Lỗi nhận diện OCR trực tuyến.';
    }
  });
}

function setRegionOcrMode(enabled) {
  if (enabled && annotCtrl && annotCtrl.getToolMode() !== 'lookup') {
    annotCtrl.setToolMode('lookup');
  }
  regionOcrEnabled = enabled;
  btnRegionOcr.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  for (const st of pageStates.values()) {
    st.regionLayer.hidden = !enabled;
  }
  if (enabled) {
    helperStatus.textContent = 'Kéo chuột khoanh vùng chữ tiếng Hàn bất kỳ trên trang để tra Naver';
  } else if (pdfDoc && (!annotCtrl || annotCtrl.getToolMode() === 'lookup')) {
    updateReadyStatus();
  }
}

/* ==========================================================================
   6. Loading the PDF Document
   ========================================================================== */
function updateReadyStatus() {
  const totalWords = isDefaultBook ? window.SNU_OCR_DATA?.totalWords || 0 : 0;
  if (totalWords > 0) {
    helperStatus.textContent = `Sẵn sàng · ${totalPages} trang · ${totalWords.toLocaleString('vi-VN')} từ tiếng Hàn có thể nhấn`;
  } else {
    helperStatus.textContent = `Sẵn sàng · ${totalPages} trang`;
  }
}

async function loadPdfDocument(source, titleText, isDefault = true) {
  try {
    isDefaultBook = isDefault;
    helperStatus.textContent = 'Đang tải sách PDF…';
    bookTitleEl.textContent = titleText;

    if (pdfDoc) {
      await pdfDoc.destroy();
      pdfDoc = null;
    }

    const loadingTask = pdfjsLib.getDocument({
      ...(typeof source === 'string' ? { url: source } : { data: source }),
      cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',
      cMapPacked: true,
    });

    let docReady = false;
    loadingTask.onProgress = ({ loaded, total }) => {
      if (!docReady && total > 0) {
        const pct = Math.min(100, Math.round((loaded / total) * 100));
        helperStatus.textContent = `Đang tải sách PDF… ${pct}%`;
      }
    };

    pdfDoc = await loadingTask.promise;
    docReady = true;
    totalPages = pdfDoc.numPages;
    currentBookKey = isDefault ? 'default_snu_1a' : `custom_${titleText}_${totalPages}`;
    pageInput.max = String(totalPages);
    pageTotalEl.textContent = `/ ${totalPages}`;

    const firstPage = await pdfDoc.getPage(1);
    const vp = firstPage.getViewport({ scale: 1 });
    basePageWidthPt = vp.width;
    basePageRatio = vp.width / vp.height;
    firstPage.cleanup();

    buildPageCards();
    annotCtrl?.loadForCurrentBook();
    setCurrentPageIndicator(1);
    updateReadyStatus();

    // Render initial pages immediately
    renderPdfPage(1);
    if (totalPages >= 2) renderPdfPage(2);
  } catch (err) {
    console.error('Failed to load PDF:', err);
    helperStatus.textContent = 'Không thể tải file PDF. Bạn có thể bấm "Mở PDF khác" để chọn file trực tiếp.';
  }
}

/* ==========================================================================
   7. Event Delegation & UI Controls
   ========================================================================== */
function initEvents() {
  // Delegated click & hover on Korean words inside PDF scroller
  pdfScroller.addEventListener('click', (e) => {
    if (regionOcrEnabled) return;
    if (annotCtrl && annotCtrl.getToolMode() !== 'lookup') return;
    if (e.target.closest('.pdf-text-note')) return;
    const wordBtn = e.target.closest('.kr-word');
    if (wordBtn) {
      const word = wordBtn.dataset.word;
      if (!word) return;

      if (activeWordButton) activeWordButton.classList.remove('is-active');
      activeWordButton = wordBtn;
      wordBtn.classList.add('is-active');

      lookupKoreanWord(word, { rawSourceWord: word });
      return;
    }

    // Lens-style Click-Anywhere fallback: if user clicks Korean text without a pre-indexed box,
    // automatically crop around the cursor, recognize Korean text, and open Naver Dictionary!
    const cardEl = e.target.closest('.pdf-page-card');
    if (cardEl) {
      spotClickOcrOnCard(cardEl, e.clientX, e.clientY);
    }
  });

  pdfScroller.addEventListener('pointerover', (e) => {
    const wordBtn = e.target.closest('.kr-word');
    if (!wordBtn) {
      hoverPill.hidden = true;
      return;
    }
    const word = wordBtn.dataset.word;
    if (!word) return;

    const rect = wordBtn.getBoundingClientRect();
    hoverPill.replaceChildren();
    const wordSpan = document.createElement('span');
    wordSpan.textContent = word;
    const tagSpan = document.createElement('span');
    tagSpan.className = 'pill-tag';
    tagSpan.textContent = 'Tra Naver';
    hoverPill.append(wordSpan, tagSpan);

    hoverPill.style.insetInlineStart = `${rect.left + rect.width / 2}px`;
    hoverPill.style.insetBlockStart = `${Math.max(44, rect.top)}px`;
    hoverPill.hidden = false;
  });

  pdfScroller.addEventListener('pointerout', (e) => {
    if (e.target.closest('.kr-word')) {
      hoverPill.hidden = true;
    }
  });

  pdfScroller.addEventListener(
    'scroll',
    () => {
      if (!hoverPill.hidden) hoverPill.hidden = true;
    },
    { passive: true }
  );

  // Page navigation
  btnPrev.addEventListener('click', () => {
    if (btnPrev.getAttribute('aria-disabled') === 'true') return;
    scrollToPage(currentPage - 1);
  });

  btnNext.addEventListener('click', () => {
    if (btnNext.getAttribute('aria-disabled') === 'true') return;
    scrollToPage(currentPage + 1);
  });

  pageInput.addEventListener('change', () => {
    const val = Number(pageInput.value);
    if (Number.isFinite(val)) scrollToPage(val);
  });

  pageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = Number(pageInput.value);
      if (Number.isFinite(val)) scrollToPage(val);
      pageInput.blur();
    }
  });

  // Zoom controls
  const ZOOM_STEPS = [0.75, 0.85, 1, 1.2, 1.45, 1.75, 2.0];
  zoomSelect.addEventListener('change', () => {
    zoomMode = zoomSelect.value === 'fit' ? 'fit' : Number(zoomSelect.value);
    resizeAllPageCards();
  });

  btnZoomIn.addEventListener('click', () => {
    const cur = zoomMode === 'fit' ? 1 : Number(zoomMode);
    const next = ZOOM_STEPS.find((z) => z > cur + 0.01) || ZOOM_STEPS[ZOOM_STEPS.length - 1];
    zoomMode = next;
    zoomSelect.value = ZOOM_STEPS.includes(next) && zoomSelect.querySelector(`option[value="${next}"]`)
      ? String(next)
      : zoomSelect.value;
    resizeAllPageCards();
  });

  btnZoomOut.addEventListener('click', () => {
    const cur = zoomMode === 'fit' ? 1 : Number(zoomMode);
    const prev = [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.01) || ZOOM_STEPS[0];
    zoomMode = prev;
    if (zoomSelect.querySelector(`option[value="${prev}"]`)) {
      zoomSelect.value = String(prev);
    }
    resizeAllPageCards();
  });

  // Toggle Korean word boxes highlight
  btnToggleBoxes.addEventListener('click', () => {
    const next = btnToggleBoxes.getAttribute('aria-pressed') !== 'true';
    btnToggleBoxes.setAttribute('aria-pressed', next ? 'true' : 'false');
    pdfScroller.classList.toggle('show-word-boxes', next);
    announce(next ? 'Đã bật khung đánh dấu chữ tiếng Hàn' : 'Đã ẩn khung đánh dấu chữ tiếng Hàn');
  });

  // Toggle Drag-to-OCR region mode
  btnRegionOcr.addEventListener('click', () => {
    setRegionOcrMode(!regionOcrEnabled);
  });

  // Toggle Dictionary Panel
  btnToggleDict.addEventListener('click', () => {
    const isOpen = workspace.classList.contains('dict-open');
    if (isOpen) closeDictionaryPanel();
    else openDictionaryPanel();
  });

  btnCloseDict.addEventListener('click', closeDictionaryPanel);

  // Open custom PDF file
  btnOpenPdf.addEventListener('click', () => pdfFileInput.click());
  pdfFileInput.addEventListener('change', async () => {
    const file = pdfFileInput.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    await loadPdfDocument(buf, file.name.replace(/\.pdf$/i, ''), false);
  });

  // Dictionary search form
  dictSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = dictInput.value.trim();
    if (q) lookupKoreanWord(q, { rawSourceWord: q });
  });

  // Dictionary mode tabs (Hàn-Việt / Hàn-Hàn / Hàn-Anh / Ví dụ)
  document.querySelectorAll('.dict-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.dictMode;
      if (!mode || mode === currentDictMode) return;
      currentDictMode = mode;
      document.querySelectorAll('.dict-tab').forEach((t) => {
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });
      const q = (dictInput.value || currentWord || '').trim();
      if (q) navigateNaverIframe(q, currentDictMode);
    });
  });

  // Sample words in empty state
  document.querySelectorAll('[data-sample-word]').forEach((btn) => {
    btn.addEventListener('click', () => {
      lookupKoreanWord(btn.dataset.sampleWord);
    });
  });

  // Speak & Copy buttons
  btnSpeak.addEventListener('click', speakCurrentWord);
  btnCopyWord.addEventListener('click', async () => {
    const text = (dictInput.value || currentWord || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      announce(`Đã sao chép từ ${text}`);
      const prev = btnCopyWord.textContent;
      btnCopyWord.textContent = '✓';
      setTimeout(() => {
        btnCopyWord.textContent = prev;
      }, 1200);
    } catch {
      announce('Không thể sao chép');
    }
  });

  // Theme toggle
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initDark = savedTheme ? savedTheme === 'dark' : prefersDark;
  if (initDark) {
    document.documentElement.dataset.theme = 'dark';
    btnTheme.setAttribute('aria-pressed', 'true');
  }

  btnTheme.addEventListener('click', () => {
    const isDark = document.documentElement.dataset.theme === 'dark';
    const nextDark = !isDark;
    document.documentElement.dataset.theme = nextDark ? 'dark' : 'light';
    btnTheme.setAttribute('aria-pressed', nextDark ? 'true' : 'false');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  });

  // Resizable Split Pane Divider
  let draggingResizer = false;
  paneResizer.addEventListener('pointerdown', (e) => {
    draggingResizer = true;
    paneResizer.classList.add('is-dragging');
    paneResizer.setPointerCapture(e.pointerId);
    // Prevent iframe from swallowing pointer events while resizing
    naverIframe.style.pointerEvents = 'none';
  });

  paneResizer.addEventListener('pointermove', (e) => {
    if (!draggingResizer) return;
    const newWidth = Math.max(340, Math.min(window.innerWidth * 0.62, window.innerWidth - e.clientX));
    document.documentElement.style.setProperty('--dict-width', `${Math.round(newWidth)}px`);
  });

  const endResize = () => {
    if (!draggingResizer) return;
    draggingResizer = false;
    paneResizer.classList.remove('is-dragging');
    naverIframe.style.pointerEvents = '';
    if (zoomMode === 'fit') resizeAllPageCards();
  };
  paneResizer.addEventListener('pointerup', endResize);
  paneResizer.addEventListener('pointercancel', endResize);

  // Window resize (debounced for fit-width mode)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (zoomMode !== 'fit') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => resizeAllPageCards(), 180);
  });

  // Google Gemini Vision (Google Lens-grade OCR) optional API key dialog
  if (geminiKeyInput && btnGoogleAi) {
    const existingKey = localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    if (existingKey) {
      geminiKeyInput.value = existingKey;
      btnGoogleAi.setAttribute('aria-pressed', 'true');
    }
    geminiForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = geminiKeyInput.value.trim();
      if (val) {
        localStorage.setItem(GEMINI_KEY_STORAGE, val);
        btnGoogleAi.setAttribute('aria-pressed', 'true');
        announce('Đã kích hoạt Google Gemini Vision OCR');
      }
      geminiDialog?.close();
    });
    btnClearGemini?.addEventListener('click', () => {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
      geminiKeyInput.value = '';
      btnGoogleAi.setAttribute('aria-pressed', 'false');
      geminiDialog?.close();
    });
  }

  // Build Table of Contents Modal Items
  for (const item of TOC_ITEMS) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toc-item';

    const leftDiv = document.createElement('div');
    const titleSpan = document.createElement('span');
    titleSpan.className = 'toc-item-title';
    titleSpan.textContent = item.title;
    const subSpan = document.createElement('span');
    subSpan.className = 'toc-item-sub';
    subSpan.textContent = item.sub;
    leftDiv.append(titleSpan, subSpan);

    const pagePill = document.createElement('span');
    pagePill.className = 'toc-page-num';
    pagePill.textContent = item.label;

    btn.append(leftDiv, pagePill);
    btn.addEventListener('click', () => {
      tocDialog.close();
      scrollToPage(item.pdfPage, false);
    });
    li.append(btn);
    tocList.append(li);
  }
}

/* ==========================================================================
   8. Bootstrap
   ========================================================================== */
annotCtrl = createAnnotationController({
  pdfScroller,
  getPageStates: () => pageStates,
  getTotalPages: () => totalPages,
  getCurrentPage: () => currentPage,
  getPdfDoc: () => pdfDoc,
  getBookKey: () => currentBookKey,
  getBookTitle: () => bookTitleEl.textContent || 'SNU-Korean-1A',
  renderPdfPage,
  onToolModeChange: (nextMode) => {
    if (nextMode !== 'lookup' && regionOcrEnabled) {
      setRegionOcrMode(false);
    } else if (nextMode === 'lookup' && pdfDoc && !regionOcrEnabled) {
      updateReadyStatus();
    }
  },
  announce,
  setHelperStatus: (msg) => {
    helperStatus.textContent = msg;
  },
});

initPlatformFallbacks();
initEvents();
renderHistoryBar();
// Start with dictionary closed on narrow viewports so full PDF page is visible until a word is clicked
if (window.innerWidth <= 620) {
  closeDictionaryPanel();
}
loadPdfDocument(DEFAULT_PDF_URL, '서울대 한국어+ Student’s Book 1A', true);
