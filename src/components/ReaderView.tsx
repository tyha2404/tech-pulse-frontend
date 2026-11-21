import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../api';
import type { Article, ReaderContent } from '../types';
import { IconChevronLeft, IconSpinner } from './icons';

type RTheme = 'white' | 'paper' | 'gray' | 'night';
type RFont = 'serif' | 'sans';
type RMode = 'paged' | 'scroll';

interface Prefs {
  theme: RTheme;
  font: RFont;
  size: number; // index into SIZES
  leading: number; // index into LEADINGS
  margin: number; // index into MARGINS
  mode: RMode;
}

const SIZES = [16, 18, 20, 22, 25];
const LEADINGS = [1.5, 1.7, 1.9];
const MARGINS = [18, 28, 40];
const THEMES: { id: RTheme; label: string; bg: string; fg: string }[] = [
  { id: 'white', label: 'Trắng', bg: '#ffffff', fg: '#1a1a1a' },
  { id: 'paper', label: 'Giấy', bg: '#f3ead7', fg: '#3a2f22' },
  { id: 'gray', label: 'Xám', bg: '#dedcd6', fg: '#25241f' },
  { id: 'night', label: 'Đêm', bg: '#121212', fg: '#c9c6bf' },
];

const PREFS_KEY = 'techpulse-reader';
const DEFAULTS: Prefs = {
  theme: 'paper',
  font: 'serif',
  size: 2,
  leading: 1,
  margin: 1,
  mode: 'paged',
};

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
}
const posKey = (id: number) => `techpulse-reader-pos-${id}`;

/** Short lines with no closing punctuation read as sub-headings in extracted text. */
function parseBlocks(text: string): { heading: boolean; text: string }[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((l, i) => ({
    heading: i > 0 && l.length < 70 && !/[.!?:;,…)"”]$/.test(l) && i < lines.length - 1,
    text: l,
  }));
}

export const ReaderView: React.FC<{ article: Article; onClose: () => void }> = ({
  article,
  onClose,
}) => {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [data, setData] = useState<ReaderContent | null>(null);
  const [error, setError] = useState(false);
  const [chrome, setChrome] = useState(false);
  const [panel, setPanel] = useState(false);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [scrollFrac, setScrollFrac] = useState(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const fraction = useRef(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const margin = MARGINS[prefs.margin];
  const size = SIZES[prefs.size];

  const update = (patch: Partial<Prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // Preferences stay in memory for this session.
      }
      return next;
    });

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<ReaderContent>(`/articles/${article.id}/reader`)
      .then((r) => !cancelled && setData(r.data))
      .catch(() => !cancelled && setError(true));
    try {
      fraction.current = parseFloat(localStorage.getItem(posKey(article.id)) || '0') || 0;
    } catch {
      fraction.current = 0;
    }
    return () => {
      cancelled = true;
    };
  }, [article.id]);

  const blocks = useMemo(() => (data ? parseBlocks(data.content) : []), [data]);

  const saveFraction = (f: number) => {
    fraction.current = f;
    try {
      localStorage.setItem(posKey(article.id), String(f));
    } catch {
      // Position is a convenience only.
    }
  };

  // Paged layout: measure how many viewport-wide columns the text fills, then keep the
  // reader at the same relative position when size, margins or window change it.
  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const flow = flowRef.current;
    if (!vp || !flow || prefs.mode !== 'paged') return;
    const w = vp.clientWidth;
    const n = Math.max(1, Math.round((flow.scrollWidth + 2 * margin) / w));
    setPages(n);
    setPage(Math.min(n - 1, Math.floor(fraction.current * n)));
  }, [prefs.mode, margin]);

  useLayoutEffect(() => {
    if (!data) return;
    measure();
    const ro = new ResizeObserver(measure);
    if (viewportRef.current) ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [data, measure, prefs.size, prefs.leading, prefs.font]);

  // Webfonts load after first paint and change the column count.
  useEffect(() => {
    document.fonts?.ready.then(measure);
  }, [measure, data]);

  // Scroll mode: restore position once content exists
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!data || !vp || prefs.mode !== 'scroll') return;
    vp.scrollTop = fraction.current * (vp.scrollHeight - vp.clientHeight);
  }, [data, prefs.mode]);

  const go = useCallback(
    (delta: number) => {
      setPage((p) => {
        const next = Math.max(0, Math.min(pages - 1, p + delta));
        if (next !== p) saveFraction(pages > 1 ? next / pages : 0);
        return next;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return panel ? setPanel(false) : onClose();
      if (prefs.mode !== 'paged') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        go(1);
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, onClose, panel, prefs.mode]);

  const onTap = (e: React.MouseEvent) => {
    if (panel) return setPanel(false);
    const x = e.clientX / window.innerWidth;
    if (prefs.mode === 'paged' && x < 0.3 && !chrome) return go(-1);
    if (prefs.mode === 'paged' && x > 0.7 && !chrome) return go(1);
    setChrome((c) => !c);
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touchStart.current;
    touchStart.current = null;
    if (!s || prefs.mode !== 'paged') return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      e.preventDefault();
      go(dx < 0 ? 1 : -1);
    }
  };

  const progress = prefs.mode === 'paged' ? (pages > 1 ? page / (pages - 1) : 1) : scrollFrac;
  const minutesLeft = data
    ? Math.max(0, Math.ceil(data.reading_time_minutes * (1 - Math.min(1, progress))))
    : 0;

  const title = article.vietnamese_title || article.title;
  const fontFamily = prefs.font === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)';
  const topPad = 'calc(max(env(safe-area-inset-top, 0px), 12px) + 30px)';
  const bottomPad = 'calc(env(safe-area-inset-bottom, 0px) + 40px)';

  const seg = (active: boolean) =>
    `flex h-11 flex-1 cursor-pointer items-center justify-center rounded-lg text-[14px] transition-colors ${
      active ? 'bg-(--r-bg) font-semibold shadow-sm' : 'text-(--r-muted) font-medium'
    }`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Đọc: ${title}`}
      data-rt={prefs.theme}
      className="reader fade-in fixed inset-0 z-[60] select-none"
      style={{ fontFamily }}
    >
      {/* Running head and page number stay put so the text block never shifts */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 truncate px-6 text-center text-[12px] text-(--r-muted)"
        style={{
          paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {data?.source_name || article.source_name || ''}
      </div>
      <div
        className="score-numeral pointer-events-none absolute inset-x-0 bottom-0 flex justify-between px-6 text-[12px] text-(--r-muted)"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        <span>
          {prefs.mode === 'paged' ? `Trang ${page + 1}/${pages}` : `${Math.round(progress * 100)}%`}
        </span>
        <span>{data ? `Còn khoảng ${minutesLeft} phút` : ''}</span>
      </div>

      <div
        ref={viewportRef}
        onClick={onTap}
        onTouchStart={(e) =>
          (touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })
        }
        onTouchEnd={onTouchEnd}
        onScroll={(e) => {
          if (prefs.mode !== 'scroll') return;
          const el = e.currentTarget;
          const max = el.scrollHeight - el.clientHeight;
          const f = max > 0 ? el.scrollTop / max : 1;
          saveFraction(f);
          setScrollFrac(f);
        }}
        className={`absolute inset-x-0 ${prefs.mode === 'paged' ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'}`}
        style={{
          top: topPad,
          bottom: bottomPad,
          touchAction: prefs.mode === 'paged' ? 'pan-y' : undefined,
        }}
      >
        {!data && !error && (
          <div
            role="status"
            className="flex h-full items-center justify-center gap-2 text-[14px] text-(--r-muted)"
          >
            <IconSpinner className="h-4 w-4 animate-spin" />
            Đang chuẩn bị trang đọc…
          </div>
        )}
        {error && (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
            <p className="text-[16px]">Không tải được nội dung bài này.</p>
            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[14px] font-semibold underline underline-offset-4"
            >
              Mở bài gốc
            </a>
          </div>
        )}
        {data && (
          <div
            ref={flowRef}
            className="reader-flow"
            lang="vi"
            style={
              prefs.mode === 'paged'
                ? {
                    marginLeft: margin,
                    width: `calc(100% - ${2 * margin}px)`,
                    height: '100%',
                    columnWidth: `calc(100vw - ${2 * margin}px)`,
                    columnGap: 2 * margin,
                    columnFill: 'auto',
                    transform: `translateX(${-page * 100}vw)`,
                    fontSize: size,
                    lineHeight: LEADINGS[prefs.leading],
                  }
                : {
                    padding: `0 ${margin}px 2rem`,
                    maxWidth: '40rem',
                    margin: '0 auto',
                    fontSize: size,
                    lineHeight: LEADINGS[prefs.leading],
                  }
            }
          >
            <h1
              className="mb-3 font-semibold text-balance"
              style={{ fontSize: '1.35em', lineHeight: 1.25, letterSpacing: '-0.01em' }}
            >
              {title}
            </h1>
            <p
              className="mb-6 border-b border-(--r-rule) pb-4 text-(--r-muted)"
              style={{ fontSize: '0.72em', fontFamily: 'var(--font-sans)' }}
            >
              {[data.author, data.source_name, `${data.reading_time_minutes} phút đọc`]
                .filter(Boolean)
                .join(', ')}
            </p>
            {blocks.map((b, i) =>
              b.heading ? (
                <h2 key={i} className="mt-5 mb-2 font-semibold" style={{ fontSize: '1.08em' }}>
                  {b.text}
                </h2>
              ) : (
                <p key={i} className="mb-[0.85em] break-words">
                  {b.text}
                </p>
              )
            )}
          </div>
        )}
      </div>

      {/* Toolbar, shown on a centre tap */}
      {chrome && (
        <>
          <div
            className="fade-in absolute inset-x-0 top-0 flex items-center justify-between bg-(--r-ui) px-2 pb-1.5"
            style={{
              paddingTop: 'max(env(safe-area-inset-top, 0px), 8px)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            <button
              onClick={onClose}
              aria-label="Thoát chế độ đọc"
              className="flex h-11 cursor-pointer items-center gap-1 rounded-full pr-3 pl-1 text-[15px] font-medium"
            >
              <IconChevronLeft className="h-5 w-5" /> Quay lại
            </button>
            <button
              onClick={() => setPanel(true)}
              aria-label="Cỡ chữ và giao diện"
              className="flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-3 text-[17px] font-semibold"
            >
              A<span className="text-[13px]">a</span>
            </button>
          </div>
          {prefs.mode === 'paged' && pages > 1 && (
            <div
              className="fade-in absolute inset-x-0 bottom-0 bg-(--r-ui) px-5 pt-3"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
            >
              <input
                type="range"
                min={0}
                max={pages - 1}
                value={page}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setPage(n);
                  saveFraction(n / pages);
                }}
                aria-label="Vị trí trang"
                className="h-8 w-full cursor-pointer accent-current"
              />
            </div>
          )}
        </>
      )}

      {/* Display settings sheet */}
      {panel && (
        <div
          className="absolute inset-x-0 bottom-0 z-10"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          <div
            className="sheet-in rounded-t-3xl bg-(--r-ui) px-5 pt-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.18)]"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-4 h-1 w-9 rounded-full bg-(--r-muted)/40"
            />

            <div className="mb-4 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Màu nền">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={prefs.theme === t.id}
                  onClick={() => update({ theme: t.id })}
                  className={`flex h-14 cursor-pointer flex-col items-center justify-center rounded-xl text-[13px] font-medium ${
                    prefs.theme === t.id ? 'ring-2 ring-current' : 'ring-1 ring-(--r-rule)'
                  }`}
                  style={{ background: t.bg, color: t.fg }}
                >
                  <span
                    className="text-[18px] leading-none"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    Aa
                  </span>
                  {t.label}
                </button>
              ))}
            </div>

            <div className="mb-3 flex items-center gap-2">
              <button
                onClick={() => update({ size: Math.max(0, prefs.size - 1) })}
                disabled={prefs.size === 0}
                aria-label="Giảm cỡ chữ"
                className="h-11 flex-1 cursor-pointer rounded-lg bg-(--r-bg) text-[14px] font-semibold disabled:opacity-35"
              >
                A
              </button>
              <span className="score-numeral w-12 text-center text-[13px] text-(--r-muted)">
                {size}
              </span>
              <button
                onClick={() => update({ size: Math.min(SIZES.length - 1, prefs.size + 1) })}
                disabled={prefs.size === SIZES.length - 1}
                aria-label="Tăng cỡ chữ"
                className="h-11 flex-1 cursor-pointer rounded-lg bg-(--r-bg) text-[22px] font-semibold disabled:opacity-35"
              >
                A
              </button>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-3">
              <div
                className="flex rounded-xl bg-(--r-rule) p-1"
                role="radiogroup"
                aria-label="Phông chữ"
              >
                <button
                  role="radio"
                  aria-checked={prefs.font === 'serif'}
                  onClick={() => update({ font: 'serif' })}
                  className={seg(prefs.font === 'serif')}
                  style={{ fontFamily: 'var(--font-serif)' }}
                >
                  Có chân
                </button>
                <button
                  role="radio"
                  aria-checked={prefs.font === 'sans'}
                  onClick={() => update({ font: 'sans' })}
                  className={seg(prefs.font === 'sans')}
                >
                  Trơn
                </button>
              </div>
              <div
                className="flex rounded-xl bg-(--r-rule) p-1"
                role="radiogroup"
                aria-label="Kiểu đọc"
              >
                <button
                  role="radio"
                  aria-checked={prefs.mode === 'paged'}
                  onClick={() => update({ mode: 'paged' })}
                  className={seg(prefs.mode === 'paged')}
                >
                  Lật trang
                </button>
                <button
                  role="radio"
                  aria-checked={prefs.mode === 'scroll'}
                  onClick={() => update({ mode: 'scroll' })}
                  className={seg(prefs.mode === 'scroll')}
                >
                  Cuộn
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div
                className="flex rounded-xl bg-(--r-rule) p-1"
                role="radiogroup"
                aria-label="Giãn dòng"
              >
                {LEADINGS.map((l, i) => (
                  <button
                    key={l}
                    role="radio"
                    aria-checked={prefs.leading === i}
                    aria-label={`Giãn dòng ${l}`}
                    onClick={() => update({ leading: i })}
                    className={seg(prefs.leading === i)}
                  >
                    <span className="score-numeral">{l}</span>
                  </button>
                ))}
              </div>
              <div className="flex rounded-xl bg-(--r-rule) p-1" role="radiogroup" aria-label="Lề">
                {['Hẹp', 'Vừa', 'Rộng'].map((l, i) => (
                  <button
                    key={l}
                    role="radio"
                    aria-checked={prefs.margin === i}
                    onClick={() => update({ margin: i })}
                    className={seg(prefs.margin === i)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
