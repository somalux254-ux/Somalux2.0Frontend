// SimpleScrollReader.jsx - Like Microsoft Edge PDF viewer - just scroll to read
import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { pdfjs } from 'react-pdf';
import { FiBookmark } from 'react-icons/fi';
import { PDFDocument } from 'pdf-lib';
import saveAs from 'file-saver';
import SummaryModal from '../SummaryModal/SummaryModal';
import DownloadModal from '../DownloadModal/DownloadModal';
import StatisticsModal from '../StatisticsModal/StatisticsModal';
import TextSelectionPanel from '../TextSelectionPanel/TextSelectionPanel';
import useWPSPrecisionSelectionPerfect from '../useWPSPrecisionSelectionPerfect';
import { generateSummaryDocument } from '../../../utils/generateWordDoc';
import useMobileZoomGestures from '../useMobileZoomGestures';
import SimpleScrollPdfPages from '../SimpleScrollPdfPages';
import SimpleScrollReaderHeader from '../SimpleScrollReaderHeader';
import SimpleScrollNavigation from '../SimpleScrollNavigation';
import SimpleScrollFloatingAudioPlayer from '../SimpleScrollFloatingAudioPlayer';
import SimpleScrollBookmarksPage from '../SimpleScrollBookmarksPage';
import { cachePdfAfterFirstPage, getPersistentPdfSource } from '../../../utils/persistentPdfCache';
import { SystemBars } from '../../../theme';
import './SimpleScrollReader.css';

const PersistentTts = registerPlugin('PersistentTts');

// Verify worker is configured (set in pdfConfig.js at startup)
let simpleReaderWorkerReady = false;

if (pdfjs.GlobalWorkerOptions.workerSrc) {
  simpleReaderWorkerReady = true;
} else {
  try {
    const fallbackWorker = '/pdf.worker.min.mjs';
    pdfjs.GlobalWorkerOptions.workerSrc = fallbackWorker;
    simpleReaderWorkerReady = true;
  } catch (e) {
    simpleReaderWorkerReady = false;
  }
}

const SimpleScrollReader = ({ src, title, author, coverUrl, onClose, onAudioClose, sampleText, cacheKey, isOpen = true, readerClassName = '' }) => {
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 1;
  const DEFAULT_ZOOM = MIN_ZOOM;
  const audioSentenceIndexRef = useRef(0);
  const nativeReadGenerationRef = useRef(0);
  const useNativeTextToSpeech = Capacitor.isNativePlatform?.() === true;

  useEffect(() => {
    const readerClasses = readerClassName.split(/\s+/);
    const shouldUseImmersiveMode = readerClasses.includes('ssr-past-paper-reader') || readerClasses.includes('ssr-book-reader');
    if (!shouldUseImmersiveMode || !Capacitor.isNativePlatform?.()) return undefined;

    let cancelled = false;

    if (!isOpen) {
      SystemBars.exitImmersiveReader().catch(() => {});
      return undefined;
    }

    SystemBars.enterImmersiveReader().catch(() => {});

    return () => {
      if (cancelled) return;
      cancelled = true;
      SystemBars.exitImmersiveReader().catch(() => {});
    };
  }, [readerClassName, isOpen]);

  const prepareBrowserTextToSpeech = useCallback(async () => {
    if (useNativeTextToSpeech) return true;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }

    window.speechSynthesis.resume();
    let voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) {
      await new Promise(resolve => {
        const timeout = setTimeout(resolve, 1000);
        const handleVoicesChanged = () => {
          clearTimeout(timeout);
          window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
          resolve();
        };
        window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged, { once: true });
      });
      voices = window.speechSynthesis.getVoices();
    }
    // Chrome can speak with its default voice even when getVoices() is still empty.
    return true;
  }, [useNativeTextToSpeech]);

  const getZoomPercent = (value) => Math.max(0, Math.min(100, Math.round((Math.log(Math.max(MIN_ZOOM, value) / MIN_ZOOM) / Math.log(MAX_ZOOM / MIN_ZOOM)) * 100)));
  const loadingStartedAtRef = useRef(Date.now());
  // Debug: Log the PDF source
  useEffect(() => {
    loadingStartedAtRef.current = Date.now();
    if (!src) {
    }
  }, [src, cacheKey]);

  const [numPages, setNumPages] = useState(null);
  const [documentSource, setDocumentSource] = useState(null);
  const [scale, setScale] = useState(DEFAULT_ZOOM);
  const [mobileScale, setMobileScale] = useState(DEFAULT_ZOOM); // Separate mobile zoom state
  const mobileScaleRef = useRef(DEFAULT_ZOOM);
  const zoomTimeoutRef = useRef(null);
  const zoomAnchorRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);
  const [firstPageRendered, setFirstPageRendered] = useState(false);
  const hasRenderedFirstPageRef = useRef(false);
  const [pdfError, setPdfError] = useState(!simpleReaderWorkerReady);
  const [showTOC, setShowTOC] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const audioStateRef = useRef({ isAudioPlaying: false, isPaused: false });
  const [extractedText, setExtractedText] = useState('');
  const [pageTextMap, setPageTextMap] = useState({});
  const pageTextMapRef = useRef({});
  const pdfDocumentRef = useRef(null);
  const textLoadPromiseRef = useRef(null);
  const isReaderMountedRef = useRef(true);

  useEffect(() => {
    isReaderMountedRef.current = true;
    return () => {
      isReaderMountedRef.current = false;
      nativeReadGenerationRef.current += 1;
      isPlayingRef.current = false;
      if (useNativeTextToSpeech) {
        TextToSpeech.stop().catch(() => {});
        PersistentTts.stop().catch(() => {});
      }
      window.speechSynthesis?.cancel?.();
    };
  }, [useNativeTextToSpeech]);
  const [isPaused, setIsPaused] = useState(false);
  const [audioPageIndex, setAudioPageIndex] = useState(1);
  const [bookmarks, setBookmarks] = useState(new Set());
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [summaryPageNumber, setSummaryPageNumber] = useState(null);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [statisticsModalOpen, setStatisticsModalOpen] = useState(false);
  const [bookmarksPageOpen, setBookmarksPageOpen] = useState(false);
  const [notes] = useState(new Map());
  const [totalReadingTime, setTotalReadingTime] = useState(0);

  useEffect(() => {
    if (useNativeTextToSpeech || !isAudioPlaying || !window.speechSynthesis) return undefined;

    const keepSpeechAlive = window.setInterval(() => {
      if (!isPlayingRef.current) return;
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      } else if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending && Date.now() - lastSpeechActivityRef.current > 1800) {
        window.speechSynthesis.cancel();
        lastSpeechActivityRef.current = Date.now();
        playPageAudioRef.current?.();
      }
    }, 4000);

    return () => window.clearInterval(keepSpeechAlive);
  }, [isAudioPlaying, useNativeTextToSpeech]);

  // Use perfect WPS-grade selection with uniform styling support (all colors/styles)
  const { selection, position, clearSelection } = useWPSPrecisionSelectionPerfect('.simple-scroll-reader');
  const scrollAreaRef = useRef(null);
  const contentAreaRef = useRef(null);
  const [pageWidth, setPageWidth] = useState(null);
  const pageRefsMap = useRef({});
  const zoomIndicatorRef = useRef(null);
  const isPlayingRef = useRef(false);
  const audioToggleRef = useRef(null);
  const playPageAudioRef = useRef(null);
  const lastSpeechActivityRef = useRef(0);
  const speechRetryCountRef = useRef(0);
  const currentPageAudioRef = useRef(1);
  const pausedPageRef = useRef(null);
  const pausedSentenceIndexRef = useRef(0);
  
  // Edge optimization: Scroll tracking
  const lastScrollTimeRef = useRef(0);
  const scrollRAFRef = useRef(null);
  
  // Virtual scrolling: only render visible pages + buffer
  const [visiblePages, setVisiblePages] = useState(new Set());
  const RENDER_BUFFER = 2;
  const INITIAL_RENDER_PAGE_COUNT = 3;
  const [shouldRenderTextLayer, setShouldRenderTextLayer] = useState(false); // Delay text layer rendering

  // Check if PDF source is available
  const hasPdfSource = !!src;

  useEffect(() => {
    let active = true;
    setDocumentSource(src || null);
    setNumPages(null);
    setPdfError(false);
    setVisiblePages(new Set([1]));
    hasRenderedFirstPageRef.current = false;
    setFirstPageRendered(false);
    setIsLoading(false);

    if (!src) return () => {
      active = false;
    };

    getPersistentPdfSource(cacheKey, src).then(cachedSource => {
      if (active && cachedSource && cachedSource !== src) setDocumentSource(cachedSource);
    });
    return () => {
      active = false;
    };
  }, [cacheKey, src]);

  useEffect(() => {
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return undefined;

    const updatePageWidth = () => {
      const horizontalInset = window.innerWidth <= 768 ? 0 : 24;
      setPageWidth(Math.max(1, scrollArea.clientWidth - horizontalInset));
    };

    updatePageWidth();
    const resizeObserver = new ResizeObserver(updatePageWidth);
    resizeObserver.observe(scrollArea);
    return () => resizeObserver.disconnect();
  }, []);

  // Debug: Monitor selection state
  useEffect(() => {
  }, [selection, position]);
  const handleDocumentLoad = (pdfDocument) => {
    const nextNumPages = pdfDocument?.numPages || 0;
    pdfDocumentRef.current = pdfDocument;
    setNumPages(nextNumPages);
    // Render the opening pages together so the reader does not open into blanks.
    const initialVisiblePages = new Set(
      Array.from({ length: Math.min(nextNumPages, INITIAL_RENDER_PAGE_COUNT) }, (_, index) => index + 1)
    );
    setVisiblePages(initialVisiblePages);
  };

  const handleFirstPageRender = () => {
    if (hasRenderedFirstPageRef.current) return;

    hasRenderedFirstPageRef.current = true;
    setFirstPageRendered(true);
    cachePdfAfterFirstPage(cacheKey, src);
    setIsLoading(false);

    setShouldRenderTextLayer(true);
  };

  // Track reading time - reduced to 5s interval to prevent excessive re-renders (88% reduction)
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setInterval(() => {
      setTotalReadingTime(prev => prev + 5); // Increment by 5 seconds
    }, 5000);

    return () => clearInterval(timer);
  }, [isOpen]);

  // Add or update note for current page
  // Get note for current page
  // Get reading statistics
  const getStatistics = () => {
    const timeInMinutes = Math.floor(totalReadingTime / 60);
    const readPercentage = numPages ? Math.floor((currentPage / numPages) * 100) : 0;
    
    return {
      totalPages: numPages || 0,
      currentPage: currentPage,
      bookmarkedPages: getBookmarkedPages().length,
      notes: notes.size,
      readingTime: timeInMinutes,
      readPercentage: readPercentage,
      pagesPerMinute: timeInMinutes > 0 ? (currentPage / timeInMinutes).toFixed(2) : 0
    };
  };

  const zoomIn = useCallback(() => {
    requestAnimationFrame(() => {
      setScale(s => Math.min(MAX_ZOOM, s * 1.1));
    });
  }, []);

  const zoomOut = useCallback(() => {
    requestAnimationFrame(() => {
      setScale(s => Math.max(0.25, s - 0.1));
    });
  }, []);

  const resetZoom = useCallback(() => {
    requestAnimationFrame(() => {
      setScale(1.0);
    });
  }, []);

  // Mobile-specific zoom functions
  const mobileZoomIn = useCallback(() => {
    setMobileScale(s => Math.min(MAX_ZOOM, s * 1.1));
  }, []);

  const mobileZoomOut = useCallback(() => {
    setMobileScale(s => Math.max(0.25, s - 0.1));
  }, []);

  const mobileResetZoom = useCallback(() => {
    setMobileScale(1.0);
  }, []);

  const mobileSetZoom = useCallback((nextScale) => {
    setMobileScale(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextScale)));
  }, []);

  useEffect(() => {
    mobileScaleRef.current = mobileScale;
  }, [mobileScale]);

  const previewMobileZoom = useCallback((nextScale, finalScale, pinchCenter) => {
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return;
    if (pinchCenter) {
      const scrollRect = scrollArea.getBoundingClientRect();
      const originX = scrollArea.scrollLeft + pinchCenter.clientX - scrollRect.left;
      const originY = scrollArea.scrollTop + pinchCenter.clientY - scrollRect.top;
      scrollArea.style.setProperty('--pinch-origin-x', `${originX}px`);
      scrollArea.style.setProperty('--pinch-origin-y', `${originY}px`);
    }
    if (nextScale === null) {
      const finalRatio = (finalScale || mobileScaleRef.current || DEFAULT_ZOOM) / (mobileScaleRef.current || DEFAULT_ZOOM);
      scrollArea.style.setProperty('--pinch-ratio', String(finalRatio));
      scrollArea.classList.add('pinch-preview');
      if (zoomIndicatorRef.current) {
        zoomIndicatorRef.current.textContent = `${getZoomPercent(finalScale || mobileScaleRef.current || DEFAULT_ZOOM)}%`;
      }
      return;
    }
    const baseScale = mobileScaleRef.current || DEFAULT_ZOOM;
    const previewRatio = nextScale / baseScale;
    scrollArea.style.setProperty('--pinch-ratio', String(previewRatio));
    scrollArea.classList.add('pinch-preview');
    if (zoomIndicatorRef.current) {
      zoomIndicatorRef.current.textContent = `${getZoomPercent(nextScale)}%`;
    }
  }, [DEFAULT_ZOOM]);

  // Initialize mobile zoom gestures hook - defined after zoom functions
  const handleMobileDoubleTap = useCallback((touch, eventTarget) => {
    const pointTarget = document.elementFromPoint(touch.clientX, touch.clientY);
    const pageElement = eventTarget?.closest?.('[data-reader-page]') || pointTarget?.closest?.('[data-reader-page]');
    let pageNum = Number(pageElement?.dataset?.readerPage);

    if (!pageNum) {
      const pageEntry = Object.entries(pageRefsMap.current).find(([, element]) => {
        if (!element) return false;
        const rect = element.getBoundingClientRect();
        return touch.clientY >= rect.top && touch.clientY <= rect.bottom &&
          touch.clientX >= rect.left && touch.clientX <= rect.right;
      });
      pageNum = Number(pageEntry?.[0]);
    }

    if (audioStateRef.current.isAudioPlaying || audioStateRef.current.isPaused) {
      audioToggleRef.current?.();
      return;
    }
    if (!pageNum) return;

    setCurrentPage(pageNum);
    setAudioPageIndex(pageNum);
    currentPageAudioRef.current = pageNum;
    audioSentenceIndexRef.current = 0;
    pausedPageRef.current = pageNum;
    audioToggleRef.current?.();
  }, []);

  const { isMobileDevice } = useMobileZoomGestures(
    scrollAreaRef,
    mobileZoomIn,
    mobileZoomOut,
    mobileResetZoom,
    mobileSetZoom,
    mobileScale,
    previewMobileZoom,
    handleMobileDoubleTap
  );
  const effectiveScale = isMobileDevice ? mobileScale : scale;

  useEffect(() => {
    if (!isMobileDevice || !scrollAreaRef.current) return undefined;
    scrollAreaRef.current.style.setProperty('--mobile-zoom-ratio', String(mobileScale / DEFAULT_ZOOM));
    const frame = requestAnimationFrame(() => {
      const scrollArea = scrollAreaRef.current;
      if (!scrollArea) return;
      scrollArea.style.removeProperty('--pinch-ratio');
      scrollArea.classList.remove('pinch-preview');
    });
    return () => cancelAnimationFrame(frame);
  }, [mobileScale, isMobileDevice, DEFAULT_ZOOM]);

  // --- Zoom stability & clarity fix ------------------------------------------------
  // (1) devicePixelRatio must only reflect the SCREEN's real pixel density. It was
  //     previously multiplied by the zoom factor on top of `width` (below) already
  //     being scaled by the same factor, so the canvas react-pdf had to draw grew
  //     with the SQUARE of the zoom level (up to ~16x the base pixel count at max
  //     zoom on mobile). That runaway pixel count is what caused stutter, flashes,
  //     and occasional blank/black pages while pinch-zooming on phones. Capping it
  //     to the device's actual pixel ratio keeps every render well within what the
  //     device can comfortably rasterize, without any visible loss of sharpness
  //     (you never see more detail than the screen can show anyway).
  const baseDevicePixelRatio = window.devicePixelRatio || 1;
  const pdfDevicePixelRatio = Math.min(baseDevicePixelRatio, isMobileDevice ? 2 : 3);

  // (2) The PDF canvas was being re-rendered (and, via a `key` containing a
  //     3-decimal scale value, fully REMOUNTED) on every single micro-change of
  //     the live pinch/zoom value. That's the other half of the instability -
  //     dozens of expensive canvas teardown/redraw cycles per second during a
  //     gesture. `committedScale` only updates once zooming has paused briefly,
  //     and is snapped to 5% steps, so the heavy PDF re-render happens a handful
  //     of times per zoom instead of on every frame. The live `effectiveScale`
  //     keeps driving ZoomClarity's instant CSS-based zoom feedback below, so
  //     the zoom still feels immediate - only the expensive redraw is throttled.
  //     The final, settled width/resolution is identical to before, so image
  //     sharpness once you stop zooming is unchanged.
  const [committedScale, setCommittedScale] = useState(DEFAULT_ZOOM);

  useEffect(() => {
    if (isMobileDevice) {
      if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current);
      return undefined;
    }
    const quantized = Math.round(effectiveScale * 20) / 20; // nearest 5%
    if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current);
    zoomTimeoutRef.current = setTimeout(() => {
      const scrollArea = scrollAreaRef.current;
      const anchorPage = pageRefsMap.current[currentPage];
      if (scrollArea && anchorPage) {
        const scrollRect = scrollArea.getBoundingClientRect();
        const pageRect = anchorPage.getBoundingClientRect();
        zoomAnchorRef.current = {
          page: currentPage,
          viewportTop: pageRect.top - scrollRect.top,
        };
      }
      setCommittedScale(quantized);
    }, isMobileDevice ? 180 : 60);
    return () => {
      if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current);
    };
  }, [effectiveScale, isMobileDevice, currentPage]);

  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const scrollArea = scrollAreaRef.current;
    if (!anchor || !scrollArea) return undefined;

    const restoreScrollAnchor = () => {
      const anchorPage = pageRefsMap.current[anchor.page];
      if (!anchorPage) return;
      const scrollRect = scrollArea.getBoundingClientRect();
      const pageRect = anchorPage.getBoundingClientRect();
      const nextScrollTop = scrollArea.scrollTop + pageRect.top - scrollRect.top - anchor.viewportTop;
      const previousBehavior = scrollArea.style.scrollBehavior;
      scrollArea.style.scrollBehavior = 'auto';
      scrollArea.scrollTop = Math.max(0, nextScrollTop);
      scrollArea.style.scrollBehavior = previousBehavior;
      zoomAnchorRef.current = null;
    };

    const frame = requestAnimationFrame(() => {
      restoreScrollAnchor();
      requestAnimationFrame(restoreScrollAnchor);
    });
    return () => cancelAnimationFrame(frame);
  }, [committedScale]);

  // Bridge the short gap between a live zoom change (effectiveScale, updated
  // as soon as a gesture/button commits) and the debounced value that
  // actually drives the PDF canvas resolution (committedScale, above). The
  // live pinch preview (previewMobileZoom/--pinch-ratio) already handles the
  // moment-to-moment finger tracking and clears itself the instant a gesture
  // ends - at that exact instant this takes over with the same effective
  // ratio (effectiveScale / committedScale), so there is no visible "snap"
  // while waiting for the sharper canvas to finish drawing. Once the canvas
  // catches up this resolves to 1x and removes itself.
  useEffect(() => {
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return;
    if (isMobileDevice) {
      scrollArea.style.removeProperty('--zoom-correction');
      scrollArea.classList.remove('zoom-correcting');
      return;
    }
    const ratio = committedScale > 0 ? effectiveScale / committedScale : 1;
    if (Math.abs(ratio - 1) < 0.005) {
      scrollArea.style.removeProperty('--zoom-correction');
      scrollArea.classList.remove('zoom-correcting');
    } else {
      scrollArea.style.setProperty('--zoom-correction', String(ratio));
      scrollArea.classList.add('zoom-correcting');
    }
  }, [effectiveScale, committedScale, isMobileDevice]);

  // Pan gesture hook for zoomed content - allows swiping to see full content when zoomed
  // Ultra-optimized scroll handler with virtual rendering - tracks current page and visible pages
  useEffect(() => {
    const handleScroll = () => {
      // Skip scroll updates during document loading to prevent flickering
      if (isLoading) return;
      
      const now = performance.now();
      
      // Skip if recent scroll update (batch updates)
      if (now - lastScrollTimeRef.current < 16) return;
      lastScrollTimeRef.current = now;
      
      if (scrollRAFRef.current) cancelAnimationFrame(scrollRAFRef.current);
      
      scrollRAFRef.current = requestAnimationFrame(() => {
        if (!scrollAreaRef.current || !numPages || isLoading) return;
        
        const scrollTop = scrollAreaRef.current.scrollTop;
        const containerHeight = scrollAreaRef.current.clientHeight;
        const newVisiblePages = new Set();

        // Keep nearby pages rendered so scrolling never exposes a blank page.
        for (let page = 1; page <= numPages; page++) {
          const pageElement = pageRefsMap.current[page];
          if (!pageElement) continue;

          const rect = pageElement.getBoundingClientRect();
          const elementTop = rect.top + scrollAreaRef.current.scrollTop;
          const elementBottom = elementTop + rect.height;

          if (elementTop <= scrollTop + containerHeight / 2 && elementBottom >= scrollTop + containerHeight / 2) {
            setCurrentPage(previousPage => previousPage === page ? previousPage : page);
            const firstBufferedPage = Math.max(1, page - RENDER_BUFFER);
            const lastBufferedPage = Math.min(numPages, page + RENDER_BUFFER);
            for (let bufferedPage = firstBufferedPage; bufferedPage <= lastBufferedPage; bufferedPage += 1) {
              newVisiblePages.add(bufferedPage);
            }
            break;
          }
        }
        
        // Keep only the viewport window rendered so long PDFs stay responsive.
        setVisiblePages(prev => {
          if (prev.size === newVisiblePages.size && [...prev].every(page => newVisiblePages.has(page))) {
            return prev;
          }
          return newVisiblePages;
        });
      });
    };

    const scrollArea = scrollAreaRef.current;
    if (scrollArea && !isLoading) {
      scrollArea.addEventListener('scroll', handleScroll, { passive: true });
    }

    return () => {
      if (scrollArea) {
        scrollArea.removeEventListener('scroll', handleScroll);
      }
      if (scrollRAFRef.current) {
        cancelAnimationFrame(scrollRAFRef.current);
      }
    };
  }, [isOpen, numPages, isLoading]);



  // Handle keyboard shortcuts - MS Edge style zooming
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          e.stopPropagation();
          zoomIn();
        } else if (e.key === '-') {
          e.preventDefault();
          e.stopPropagation();
          zoomOut();
        } else if (e.key === '0') {
          e.preventDefault();
          e.stopPropagation();
          resetZoom();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, zoomIn, zoomOut, resetZoom]);

  // Handle mouse wheel zooming - MS Edge style (Ctrl + scroll)
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleWheel = (e) => {
      if ((e.ctrlKey || e.metaKey) && scrollAreaRef.current && e.target.closest('.ssr-container')) {
        e.preventDefault();
        e.stopPropagation();
        
        // Zoom in on scroll up, out on scroll down
        if (e.deltaY < 0) {
          zoomIn();
        } else if (e.deltaY > 0) {
          zoomOut();
        }
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => window.removeEventListener('wheel', handleWheel, { capture: true });
  }, [isOpen, zoomIn, zoomOut]);

  // Jump to page
  const jumpToPage = (page) => {
    const pageElement = pageRefsMap.current[page];
    if (pageElement && scrollAreaRef.current) {
      pageElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPage(page);
    }
  };

  // Toggle bookmark for a page
  const toggleBookmark = (page) => {
    setBookmarks(prev => {
      const newBookmarks = new Set(prev);
      if (newBookmarks.has(page)) {
        newBookmarks.delete(page);
      } else {
        newBookmarks.add(page);
      }
      return newBookmarks;
    });
  };

  // Get sorted bookmarked pages
  const getBookmarkedPages = useCallback(() => {
    return Array.from(bookmarks).sort((a, b) => a - b);
  }, [bookmarks]);



  // Open summary modal for a page
  const openSummary = (pageNumber) => {
    setSummaryPageNumber(pageNumber);
    setSummaryModalOpen(true);
  };

  // Open download modal
  const openDownloadModal = () => {
    if (getBookmarkedPages().length === 0) {
      alert('No bookmarked pages to export');
      return;
    }
    setDownloadModalOpen(true);
  };

  // Export bookmarked pages as PDF
  const exportBookmarkedPagesPDF = useCallback(async () => {
    if (getBookmarkedPages().length === 0) {
      alert('No bookmarked pages to export');
      return;
    }

    try {
      const pdfDoc = await PDFDocument.load(await fetch(src).then(res => res.arrayBuffer()));
      const bookmarkedPageIndices = getBookmarkedPages().map(p => p - 1); // Convert to 0-indexed
      
      const newPdf = await PDFDocument.create();
      
      for (const pageIndex of bookmarkedPageIndices) {
        if (pageIndex < pdfDoc.getPageCount()) {
          const [copiedPage] = await newPdf.copyPages(pdfDoc, [pageIndex]);
          newPdf.addPage(copiedPage);
        }
      }

      const pdfBytes = await newPdf.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      saveAs(blob, `${title}-bookmarked-pages.pdf`);
    } catch (error) {
      alert('Failed to export bookmarked pages');
    }
  }, [getBookmarkedPages, src, title]);

  // Export summary as Word document
  const exportSummaryAsWord = useCallback(async () => {
    if (getBookmarkedPages().length === 0) {
      alert('No bookmarked pages to export');
      return;
    }

    try {
      await generateSummaryDocument(pageTextMap, getBookmarkedPages(), title);
    } catch (error) {
      alert('Failed to export summary');
    }
  }, [getBookmarkedPages, pageTextMap, title]);

  // Play audio for current page - page by page reading
  const loadTextPage = useCallback(async (pageNum) => {
    const pdfDoc = pdfDocumentRef.current;
    if (!pdfDoc || pageTextMapRef.current[pageNum]) return pageTextMapRef.current[pageNum];

    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageData = {
      text: textContent.items.map(item => item.str).join(' '),
      pageNum
    };
    pageTextMapRef.current[pageNum] = pageData;
    setPageTextMap(current => ({ ...current, [pageNum]: pageData }));
    return pageData;
  }, []);

  const streamNativeDocumentAudio = useCallback(async (startPage, generation) => {
    try {
      const source = documentSource || src;
      const pdfDoc = pdfDocumentRef.current || (source ? await pdfjs.getDocument(source).promise : null);
      if (!pdfDoc) throw new Error('PDF is not available for audio reading');
      pdfDocumentRef.current = pdfDoc;

      let pageNumber = Math.min(Math.max(startPage, 1), pdfDoc.numPages);
      let firstReadablePage = null;
      while (pageNumber <= pdfDoc.numPages) {
        if (!isReaderMountedRef.current || generation !== nativeReadGenerationRef.current) return;
        const pageData = await loadTextPage(pageNumber);
        pageNumber += 1;
        if (pageData?.text?.trim()) {
          firstReadablePage = pageData;
          break;
        }
      }

      if (!firstReadablePage) {
        if (generation === nativeReadGenerationRef.current) {
          isPlayingRef.current = false;
          setIsAudioPlaying(false);
          setIsPaused(false);
        }
        return;
      }

      while (
        isReaderMountedRef.current
        && generation === nativeReadGenerationRef.current
        && !isPlayingRef.current
      ) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!isReaderMountedRef.current || generation !== nativeReadGenerationRef.current) return;

      await PersistentTts.speak({
        text: `Page ${firstReadablePage.pageNum}. ${firstReadablePage.text.trim()}`,
        title,
        page: firstReadablePage.pageNum,
      });
      setAudioPageIndex(firstReadablePage.pageNum);

      const batchSize = 6;
      for (let batchStart = pageNumber; batchStart <= pdfDoc.numPages; batchStart += batchSize) {
        if (!isReaderMountedRef.current || generation !== nativeReadGenerationRef.current) return;
        const batchEnd = Math.min(pdfDoc.numPages, batchStart + batchSize - 1);
        const pages = await Promise.all(
          Array.from({ length: batchEnd - batchStart + 1 }, (_, index) => loadTextPage(batchStart + index))
        );
        if (!isReaderMountedRef.current || generation !== nativeReadGenerationRef.current) return;

        const readablePages = pages.filter(page => page?.text?.trim());
        if (readablePages.length === 0) continue;
        await PersistentTts.append({
          text: readablePages.map(page => `Page ${page.pageNum}. ${page.text.trim()}`).join('\n\n'),
          page: readablePages[0].pageNum,
        });
      }
    } catch (error) {
      if (generation !== nativeReadGenerationRef.current) return;
      isPlayingRef.current = false;
      setIsAudioPlaying(false);
      setIsPaused(false);
      PersistentTts.stop().catch(() => {});
    }
  }, [documentSource, loadTextPage, src, title]);

  const handlePageDoubleClick = useCallback((pageNum) => {
    setCurrentPage(pageNum);
    setAudioPageIndex(pageNum);
    currentPageAudioRef.current = pageNum;
    pausedPageRef.current = pageNum;
  }, []);

  const playPageAudio = useCallback(() => {
    if (!useNativeTextToSpeech && (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined')) {
      setIsAudioPlaying(false);
      setIsPaused(false);
      return;
    }

    // Check if we've reached the end
    if (currentPageAudioRef.current > numPages) {
      setIsAudioPlaying(false);
      setAudioPageIndex(1);
      currentPageAudioRef.current = 1;
      isPlayingRef.current = false;
      return;
    }

    const pageNum = currentPageAudioRef.current;
    setAudioPageIndex(pageNum);

    // Get text for current page
    const pageData = pageTextMapRef.current[pageNum];
    if (!pageData || !pageData.text) {
      loadTextPage(pageNum).then(loadedPage => {
        if (!isPlayingRef.current) return;
        if (loadedPage?.text?.trim()) {
          playPageAudio();
        } else {
          currentPageAudioRef.current += 1;
          audioSentenceIndexRef.current = 0;
          playPageAudio();
        }
      }).catch(error => {
        currentPageAudioRef.current += 1;
        audioSentenceIndexRef.current = 0;
        if (isPlayingRef.current) playPageAudio();
      });
      return;
    }

    // Extract sentences from this page for natural reading
    const pageText = pageData.text;
    const sentences = pageText
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 5);

    if (sentences.length === 0) {
      // Page has no readable content, skip to next
      currentPageAudioRef.current += 1;
      audioSentenceIndexRef.current = 0;
      setTimeout(() => {
        if (isPlayingRef.current) {
          playPageAudio();
        }
      }, 300);
      return;
    }

    // Scroll to current page
    const pageElement = pageRefsMap.current[pageNum];
    if (pageElement && scrollAreaRef.current) {
      scrollAreaRef.current.scrollIntoView = true;
      pageElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPage(pageNum);
    }

    // Read all sentences on this page
    let sentenceIndex = audioSentenceIndexRef.current;

    if (useNativeTextToSpeech) {
      const speakNextNativeSentence = () => {
        if (!isPlayingRef.current || sentenceIndex >= sentences.length) {
          if (isPlayingRef.current) {
            currentPageAudioRef.current += 1;
            audioSentenceIndexRef.current = 0;
            playPageAudio();
          }
          return;
        }

        TextToSpeech.speak({
          text: sentences[sentenceIndex],
          lang: 'en-US',
          rate: 1.0,
          pitch: 1.0,
          volume: 1.0,
          queueStrategy: 0
        }).then(() => {
          sentenceIndex += 1;
          audioSentenceIndexRef.current = sentenceIndex;
          setTimeout(speakNextNativeSentence, 150);
        }).catch(error => {
          setIsAudioPlaying(false);
          isPlayingRef.current = false;
        });
      };

      speakNextNativeSentence();
      return;
    }

    const readNextSentence = () => {
      if (sentenceIndex >= sentences.length) {
        // Page finished, move to next page
        currentPageAudioRef.current += 1;
        audioSentenceIndexRef.current = 0;
        setTimeout(() => {
          if (isPlayingRef.current) {
            playPageAudio();
          }
        }, 500); // Pause between pages
        return;
      }

      if (!isPlayingRef.current) {
        return; // Audio stopped
      }

      const sentence = sentences[sentenceIndex];
      const utterance = new SpeechSynthesisUtterance(sentence);
      lastSpeechActivityRef.current = Date.now();

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = voices.find(voice => /^en(-|_)/i.test(voice.lang)) || voices[0];
      if (preferredVoice) utterance.voice = preferredVoice;
      utterance.lang = preferredVoice?.lang || 'en-US';
      utterance.pitch = 1;
      utterance.volume = 1;

      utterance.onend = () => {
        lastSpeechActivityRef.current = Date.now();
        speechRetryCountRef.current = 0;
        sentenceIndex += 1;
        audioSentenceIndexRef.current = sentenceIndex;
        if (isPlayingRef.current) {
          // Natural pause between sentences
          setTimeout(readNextSentence, 350);
        }
      };

      utterance.onerror = () => {
        if (isPlayingRef.current && speechRetryCountRef.current < 2) {
          speechRetryCountRef.current += 1;
          setTimeout(readNextSentence, 500);
          return;
        }
        setIsAudioPlaying(false);
        setIsPaused(false);
        isPlayingRef.current = false;
      };

      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    };

    // Start reading sentences on this page
    readNextSentence();
  }, [loadTextPage, numPages, useNativeTextToSpeech]);

  playPageAudioRef.current = playPageAudio;

  const ensureTextLoaded = useCallback(async () => {
    const loadedPageCount = Object.keys(pageTextMapRef.current).length;
    const expectedPageCount = pdfDocumentRef.current?.numPages || 0;
    const nativeTextComplete = useNativeTextToSpeech
      && expectedPageCount > 0
      && loadedPageCount >= expectedPageCount;
    if (extractedText === 'PDF loaded'
      && pageTextMapRef.current[currentPage]?.text?.trim()
      && (!useNativeTextToSpeech || nativeTextComplete)) return;
    if (!textLoadPromiseRef.current || (useNativeTextToSpeech && !nativeTextComplete)) {
      textLoadPromiseRef.current = (async () => {
        try {
          const textSource = documentSource || src;
          if (!textSource && !pdfDocumentRef.current) return;

          const pdfDoc = pdfDocumentRef.current || await pdfjs.getDocument(textSource).promise;
          pdfDocumentRef.current = pdfDoc;
          const pageMapData = {};

          if (!isReaderMountedRef.current) return;
          const startPage = Math.min(Math.max(currentPage, 1), pdfDoc.numPages);
          const endPage = useNativeTextToSpeech
            ? pdfDoc.numPages
            : Math.min(pdfDoc.numPages, startPage + 10);
          for (let pageNum = startPage; pageNum <= endPage; pageNum += 1) {
            const page = await pdfDoc.getPage(pageNum);
            const textContent = await page.getTextContent();
            const text = textContent.items.map(item => item.str).join(' ').trim();
            pageMapData[pageNum] = { text, pageNum };
            if (text && !useNativeTextToSpeech) break;
          }

          if (!isReaderMountedRef.current) return;
          pageTextMapRef.current = pageMapData;
          setPageTextMap(pageMapData);
          setExtractedText('PDF loaded');
        } catch (error) {
          if (!isReaderMountedRef.current) return;
          setPageTextMap({});
          pageTextMapRef.current = {};
          setExtractedText('');
          textLoadPromiseRef.current = null;
        }
      })();
    }
    await textLoadPromiseRef.current;
  }, [currentPage, documentSource, extractedText, src, useNativeTextToSpeech]);

  // Toggle audio playback (play/pause)
  const toggleAudio = useCallback(async () => {
    if (useNativeTextToSpeech) {
      if (isAudioPlaying) {
        isPlayingRef.current = false;
        await PersistentTts.pause();
        setIsAudioPlaying(false);
        setIsPaused(true);
        pausedPageRef.current = currentPageAudioRef.current;
        return;
      }

      if (isPaused) {
        currentPageAudioRef.current = pausedPageRef.current || currentPageAudioRef.current;
        await PersistentTts.resume();
        isPlayingRef.current = true;
        setIsAudioPlaying(true);
        setIsPaused(false);
        return;
      }

      audioSentenceIndexRef.current = 0;
      pausedPageRef.current = null;
      pausedSentenceIndexRef.current = 0;
      if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
      currentPageAudioRef.current = currentPage;
      setAudioPageIndex(currentPage);
      isPlayingRef.current = true;
      setIsAudioPlaying(true);
      setIsPaused(false);
      const generation = ++nativeReadGenerationRef.current;
      void streamNativeDocumentAudio(currentPage, generation);
      return;
    }

    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }

    if (isAudioPlaying) {
      window.speechSynthesis.pause();
      setIsAudioPlaying(false);
      setIsPaused(true);
      isPlayingRef.current = false;
      pausedPageRef.current = currentPageAudioRef.current;
    } else if (isPaused) {
      window.speechSynthesis.resume();
      setIsAudioPlaying(true);
      setIsPaused(false);
      isPlayingRef.current = true;
    } else {
      const ready = await prepareBrowserTextToSpeech();
      if (!ready) return;
      await ensureTextLoaded();
      const readablePages = Object.values(pageTextMapRef.current)
        .filter(page => page.text?.trim())
        .sort((firstPage, secondPage) => firstPage.pageNum - secondPage.pageNum);
      const readablePage = readablePages[0];
      const selectedPageText = readablePages
        .map(page => `Page ${page.pageNum}. ${page.text.trim()}`)
        .join('\n\n');
      if (!selectedPageText) {
        setIsAudioPlaying(false);
        isPlayingRef.current = false;
        return;
      }
      // Start at the first page containing text; covers and scanned pages are skipped.
      window.speechSynthesis.cancel();
      audioSentenceIndexRef.current = 0;
      pausedPageRef.current = null;
      pausedSentenceIndexRef.current = 0;
      
      if (scrollAreaRef.current) {
        scrollAreaRef.current.scrollTop = 0;
      }

      setAudioPageIndex(readablePage?.pageNum || currentPage);
      currentPageAudioRef.current = readablePage?.pageNum || currentPage;
      isPlayingRef.current = true;
      setIsAudioPlaying(true);
      setIsPaused(false);
      playPageAudio();
    }
  }, [currentPage, ensureTextLoaded, isAudioPlaying, isPaused, playPageAudio, prepareBrowserTextToSpeech, streamNativeDocumentAudio, useNativeTextToSpeech]);

  audioToggleRef.current = toggleAudio;
  audioStateRef.current = { isAudioPlaying, isPaused };

  const stopAudio = useCallback(() => {
    nativeReadGenerationRef.current += 1;
    if (useNativeTextToSpeech) {
      TextToSpeech.stop().catch(() => {});
      PersistentTts.stop().catch(() => {});
    } else {
      window.speechSynthesis?.cancel?.();
    }
    setIsAudioPlaying(false);
    setIsPaused(false);
    isPlayingRef.current = false;
    pausedPageRef.current = null;
    audioSentenceIndexRef.current = 0;
  }, [useNativeTextToSpeech]);

  // Copy selected text
  const copyText = async () => {
    if (selection && selection.text && selection.text.length > 0) {
      try {
        await navigator.clipboard.writeText(selection.text);
        // Panel stays open with feedback animation
      } catch (err) {
        // Fallback
        const textarea = document.createElement('textarea');
        textarea.value = selection.text;
        document.body.appendChild(textarea);
        textarea.select();
        try {
          document.execCommand('copy');
        } catch  {
        }
        document.body.removeChild(textarea);
      }
    }
  };

  // Add highlight for selected text
  const addHighlight = (color) => {
    if (!selection || !selection.text || selection.text.length === 0) return;

    try {
      const sel = window.getSelection();
      if (!sel.rangeCount || sel.rangeCount === 0) {
        return;
      }

      const range = sel.getRangeAt(0);
      const highlightColor = getHighlightColor(color);
      
      // Clone the range to avoid mutating it
      const rangeCopy = range.cloneRange();
      
      // Get all text nodes in the range
      const textNodes = [];
      const walker = document.createTreeWalker(
        rangeCopy.commonAncestorContainer,
        NodeFilter.SHOW_TEXT,
        null,
        false
      );

      let node;
      while ((node = walker.nextNode())) {
        // Check if node is within the range
        const nodeRange = document.createRange();
        nodeRange.selectNode(node);
        
        // If ranges overlap, include the node
        if (rangeCopy.compareBoundaryPoints(Range.END_TO_START, nodeRange) < 1 &&
            rangeCopy.compareBoundaryPoints(Range.START_TO_END, nodeRange) > -1) {
          textNodes.push(node);
        }
      }

      if (textNodes.length === 0) {
        return;
      }

      // Highlight each text node (handles multi-line selections)
      textNodes.forEach((textNode) => {
        const span = document.createElement('span');
        span.style.backgroundColor = highlightColor;
        span.style.opacity = '0.35';
        span.className = 'highlighted-text';
        
        // For each text node, wrap it or partial text if at boundaries
        const parent = textNode.parentNode;
        
        if (textNode === rangeCopy.startContainer && textNode === rangeCopy.endContainer) {
          // Single node: partial selection
          const beforeText = textNode.nodeValue.substring(0, rangeCopy.startOffset);
          const selectedPart = textNode.nodeValue.substring(rangeCopy.startOffset, rangeCopy.endOffset);
          const afterText = textNode.nodeValue.substring(rangeCopy.endOffset);
          
          // Replace node with: before + span(selected) + after
          if (beforeText) {
            parent.insertBefore(document.createTextNode(beforeText), textNode);
          }
          
          span.appendChild(document.createTextNode(selectedPart));
          parent.insertBefore(span, textNode);
          
          if (afterText) {
            parent.insertBefore(document.createTextNode(afterText), textNode);
          }
          
          parent.removeChild(textNode);
        } else if (textNode === rangeCopy.startContainer) {
          // Start node: partial from startOffset to end
          const beforeText = textNode.nodeValue.substring(0, rangeCopy.startOffset);
          const selectedPart = textNode.nodeValue.substring(rangeCopy.startOffset);
          
          if (beforeText) {
            parent.insertBefore(document.createTextNode(beforeText), textNode);
          }
          
          span.appendChild(document.createTextNode(selectedPart));
          parent.insertBefore(span, textNode);
          parent.removeChild(textNode);
        } else if (textNode === rangeCopy.endContainer) {
          // End node: partial from start to endOffset
          const selectedPart = textNode.nodeValue.substring(0, rangeCopy.endOffset);
          const afterText = textNode.nodeValue.substring(rangeCopy.endOffset);
          
          span.appendChild(document.createTextNode(selectedPart));
          parent.insertBefore(span, textNode);
          
          if (afterText) {
            parent.insertBefore(document.createTextNode(afterText), textNode);
          }
          
          parent.removeChild(textNode);
        } else {
          // Middle node: wrap entire text
          span.appendChild(document.createTextNode(textNode.nodeValue));
          parent.insertBefore(span, textNode);
          parent.removeChild(textNode);
        }
      });

      sel.removeAllRanges();
    } catch  {
    }
  };

  // Helper to get highlight color hex value
  const getHighlightColor = (colorName) => {
    const colors = {
      yellow: '#FFFF00',
      green: '#00FF00',
      blue: '#0080FF',
      pink: '#FF0080',
      orange: '#FF3300'
    };
    return colors[colorName.toLowerCase()] || '#FFFF00';
  };

  if (!isOpen) {
    return (
      <SimpleScrollFloatingAudioPlayer
        title={title}
        audioPageIndex={audioPageIndex}
        isAudioPlaying={isAudioPlaying}
        isPaused={isPaused}
        onToggleAudio={toggleAudio}
        onClose={() => {
          stopAudio();
          onAudioClose?.();
        }}
      />
    );
  }

  return (
    <div className={`ssr-overlay ${readerClassName}`.trim()} style={{ pointerEvents: 'none' }}>
      <div className="ssr-container" onClick={e => e.stopPropagation()} style={{ pointerEvents: 'auto' }}>
        <SimpleScrollReaderHeader
          title={title}
          author={author}
          currentPage={currentPage}
          bookmarks={bookmarks}
          onToggleBookmark={toggleBookmark}
          zoomIndicatorRef={zoomIndicatorRef}
          zoomPercent={getZoomPercent(isMobileDevice ? mobileScale : scale)}
          onToggleTOC={() => setShowTOC(!showTOC)}
          isAudioPlaying={isAudioPlaying}
          isPaused={isPaused}
          onToggleAudio={toggleAudio}
          numPages={numPages}
          onClose={onClose}
        />

        {/* Main content area with TOC sidebar */}
        <div className="ssr-main-content">
          <SimpleScrollNavigation
            isOpen={showTOC}
            numPages={numPages}
            currentPage={currentPage}
            bookmarkPages={getBookmarkedPages()}
            onJumpToPage={jumpToPage}
            onOpenSummary={openSummary}
            onToggleBookmark={toggleBookmark}
            onDownloadBookmarks={openDownloadModal}
          />

          {/* Scroll area - continuous pages */}
          <div className={`ssr-scroll-area simple-scroll-reader ${isMobileDevice && mobileScale > DEFAULT_ZOOM ? 'mobile-zoom-active' : ''}`} ref={(el) => {
            scrollAreaRef.current = el;
            contentAreaRef.current = el;
          }}>
            {isLoading && !hasPdfSource && (
              <div className="ssr-loading simple-reader-loader" role="status" aria-live="polite">
                <p className="simple-reader-loader__message">Opening reader</p>
              </div>
            )}

            {coverUrl && !firstPageRendered && (
              <div className="ssr-cover-opening" role="status" aria-live="polite">
                <img
                  className="ssr-cover-opening__image"
                  src={coverUrl}
                  alt={title ? `${title} cover` : 'Book cover'}
                />
                <div className="ssr-cover-opening__title">{title || 'Opening book…'}</div>
              </div>
            )}

            {!coverUrl && hasPdfSource && !firstPageRendered && (
              <div className="ssr-instant-preview" role="status" aria-live="polite">
                <div className="ssr-instant-preview__bar" />
                <div className="ssr-instant-preview__title">{title || 'Opening book…'}</div>
                <div className="ssr-instant-preview__page">
                  <div className="ssr-instant-preview__line ssr-instant-preview__line--short" />
                  <div className="ssr-instant-preview__line" />
                  <div className="ssr-instant-preview__line" />
                  <div className="ssr-instant-preview__line ssr-instant-preview__line--medium" />
                </div>
              </div>
            )}

            {hasPdfSource && documentSource && (
              <SimpleScrollPdfPages
                documentSource={documentSource}
                isMobileDevice={isMobileDevice}
                onDocumentLoad={handleDocumentLoad}
                onPdfError={() => setPdfError(true)}
                pdfError={pdfError}
                numPages={numPages}
                effectiveScale={effectiveScale}
                defaultScale={DEFAULT_ZOOM}
                visiblePages={visiblePages}
                currentPage={currentPage}
                shouldRenderTextLayer={shouldRenderTextLayer}
                pageRefsMap={pageRefsMap}
                onPageDoubleClick={handlePageDoubleClick}
                pageWidth={pageWidth}
                committedScale={committedScale}
                minZoom={MIN_ZOOM}
                pdfDevicePixelRatio={pdfDevicePixelRatio}
                onFirstPageRender={handleFirstPageRender}
              />
            )}
            {!hasPdfSource && (
              <div className="ssr-error">
                ❌ No PDF source provided. The file location may be invalid.
              </div>
            )}

          </div>
        </div>

        {/* Floating View Bookmarks Button - Mobile Only, Shows only when bookmarks exist */}
        {getBookmarkedPages().length > 0 && (
          <button
            onClick={() => setBookmarksPageOpen(true)}
            className="ssr-floating-bookmarks-btn"
            title="View all bookmarks"
          >
            <FiBookmark size={24} />
            <span className="ssr-bookmarks-badge">{getBookmarkedPages().length}</span>
          </button>
        )}

        {/* Summary Modal */}
        <SummaryModal
          isOpen={summaryModalOpen}
          pageNumber={summaryPageNumber}
          pageText={summaryPageNumber ? pageTextMap[summaryPageNumber]?.text : ''}
          title={title}
          onClose={() => setSummaryModalOpen(false)}
        />

        {/* Download Modal */}
        <DownloadModal
          isOpen={downloadModalOpen}
          onClose={() => setDownloadModalOpen(false)}
          onDownloadPDF={exportBookmarkedPagesPDF}
          onDownloadSummary={exportSummaryAsWord}
          bookmarkCount={getBookmarkedPages().length}
        />

        {/* Statistics Modal */}
        <StatisticsModal
          isOpen={statisticsModalOpen}
          statistics={getStatistics()}
          onClose={() => setStatisticsModalOpen(false)}
        />

        <SimpleScrollBookmarksPage
          isOpen={bookmarksPageOpen}
          bookmarkPages={getBookmarkedPages()}
          currentPage={currentPage}
          notes={notes}
          onClose={() => setBookmarksPageOpen(false)}
          onJumpToPage={(page) => {
            jumpToPage(page);
            setBookmarksPageOpen(false);
          }}
          onOpenSummary={openSummary}
          onToggleBookmark={toggleBookmark}
          onDownloadBookmarks={openDownloadModal}
        />
      </div>

      {/* High-precision Text Selection Panel */}
      {selection && position && (
        <TextSelectionPanel
          position={position}
          selectedText={selection.text}
          onCopy={copyText}
          onHighlight={addHighlight}
          onClose={clearSelection}
          summaryModalOpen={summaryModalOpen}
        />
      )}

      {/* Mobile Zoom Controls - Only visible on mobile (≤ 768px) */}
      {/* Mobile Zoom Controls moved to header */}
    </div>
  );
};

export default SimpleScrollReader;