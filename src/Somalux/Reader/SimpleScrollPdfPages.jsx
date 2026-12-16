import React from 'react';
import { Document, Page } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import ZoomClarity from './ZoomClarity';

const SimpleScrollPdfPages = ({
  documentSource,
  isMobileDevice,
  onDocumentLoad,
  onPdfError,
  pdfError,
  numPages,
  effectiveScale,
  defaultScale,
  visiblePages,
  currentPage,
  shouldRenderTextLayer,
  pageRefsMap,
  onPageDoubleClick,
  pageWidth,
  committedScale,
  minZoom,
  pdfDevicePixelRatio,
  onFirstPageRender,
}) => (
  <div
    style={isMobileDevice ? {
      width: '100%',
      willChange: 'contents',
      height: 'auto',
      display: 'block',
      pointerEvents: 'auto',
      backfaceVisibility: 'hidden',
      overflow: 'visible',
    } : {}}
  >
    <Document
      file={documentSource}
      onLoadSuccess={onDocumentLoad}
      onError={onPdfError}
      loading={null}
      error={(
        <div className="ssr-error">
          {pdfError
            ? '❌ Failed to load PDF. The file may be corrupted or inaccessible. Please refresh and try again.'
            : 'Failed to load PDF. The file may be corrupted or inaccessible.'}
        </div>
      )}
    >
      <ZoomClarity scale={effectiveScale} defaultScale={defaultScale}>
        <div className="ssr-document">
          {numPages && Array.from({ length: numPages }, (_, index) => {
            const pageNumber = index + 1;
            const isVisible = visiblePages.has(pageNumber);
            const isCurrentPage = pageNumber === currentPage;
            const enableTextLayer = shouldRenderTextLayer
              && (isCurrentPage || Math.abs(pageNumber - currentPage) === 1);
            const setPageRef = (element) => {
              if (element) pageRefsMap.current[pageNumber] = element;
            };
            const handleDoubleClick = (event) => {
              event.stopPropagation();
              onPageDoubleClick(pageNumber);
            };

            if (!isVisible) {
              return (
                <div
                  key={pageNumber}
                  className="ssr-page ssr-page-placeholder"
                  data-reader-page={pageNumber}
                  onDoubleClick={handleDoubleClick}
                  ref={setPageRef}
                  style={{ minHeight: '800px' }}
                  aria-hidden="true"
                />
              );
            }

            return (
              <div
                key={pageNumber}
                className="ssr-page"
                data-reader-page={pageNumber}
                onDoubleClick={handleDoubleClick}
                ref={setPageRef}
              >
                <Page
                  pageNumber={pageNumber}
                  width={pageWidth
                    ? pageWidth * (isMobileDevice ? 1 : committedScale / minZoom)
                    : undefined}
                  devicePixelRatio={pdfDevicePixelRatio}
                  renderTextLayer={enableTextLayer}
                  renderAnnotationLayer={false}
                  loading=""
                  onRenderError={onPdfError}
                  onRenderSuccess={pageNumber === 1 ? onFirstPageRender : undefined}
                />
              </div>
            );
          })}
        </div>
      </ZoomClarity>
    </Document>
  </div>
);

export default SimpleScrollPdfPages;