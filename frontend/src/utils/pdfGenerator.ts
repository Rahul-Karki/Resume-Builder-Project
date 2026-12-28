import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { A4_WIDTH_PX, A4_HEIGHT_PX } from './resumePagination';

export interface PDFOptions {
  filename: string;
  orientation: 'portrait' | 'landscape';
  pageSize?: 'A4' | 'Letter';
  quality?: 'high' | 'medium' | 'low';
  includeBackground?: boolean;
}

export interface PDFGenerationOptions {
  targetElement: HTMLElement;
  options: PDFOptions;
  backgroundColor?: string;
  scale?: number;
  useCORS?: boolean;
  allowTaint?: boolean;
  timeout?: number;
}

const PAGE_SIZE_MM = {
  A4: { width: 210, height: 297 },
  Letter: { width: 216, height: 279 }
};

const QUALITY_SETTINGS = {
  high: 1,
  medium: 0.75,
  low: 0.5
};

/**
 * Enhanced PDF generation with better error handling and performance
 */
export const generatePDF = async ({
  targetElement,
  options,
  backgroundColor = '#ffffff',
  scale = 2,
  useCORS = true,
  allowTaint = true,
  timeout = 30000
}: PDFGenerationOptions): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('PDF generation timeout'));
    }, timeout);

    const cleanup = () => {
      clearTimeout(timeoutId);
    };

    try {
      // Hide any scrollbars and overflow temporarily
      const originalOverflow = targetElement.style.overflow;
      const originalScrollTop = targetElement.scrollTop;
      const originalScrollLeft = targetElement.scrollLeft;
      
      targetElement.style.overflow = 'hidden';
      targetElement.scrollTop = 0;
      targetElement.scrollLeft = 0;

      // Calculate dimensions
      const pageSize = PAGE_SIZE_MM[options.pageSize || 'A4'];
      const isLandscape = options.orientation === 'landscape';
      
      // Create canvas with high resolution
      html2canvas(targetElement, {
        scale,
        useCORS,
        allowTaint,
        backgroundColor: options.includeBackground !== false ? backgroundColor : null,
        logging: false,
        width: targetElement.scrollWidth,
        height: targetElement.scrollHeight,
        windowWidth: targetElement.scrollWidth,
        windowHeight: targetElement.scrollHeight,
      }).then(canvas => {
        cleanup();
        
        // Restore original styles
        targetElement.style.overflow = originalOverflow;
        targetElement.scrollTop = originalScrollTop;
        targetElement.scrollLeft = originalScrollLeft;

        // Create PDF
        const pdf = new jsPDF({
          orientation: options.orientation,
          unit: 'mm',
          format: [pageSize.width, pageSize.height],
        });

        // Calculate dimensions
        const pageWidth = pageSize.width;
        const pageHeight = pageSize.height;
        const imgWidth = pageWidth;
        const imgHeight = (canvas.height * pageWidth) / canvas.width;

        // Scale to fit single page (never create multiple pages)
        const fitScale = Math.min(1, pageHeight / imgHeight);
        const displayH = imgHeight * fitScale;
        const offsetY = (pageHeight - displayH) / 2; // center vertically

        pdf.addImage(
          canvas.toDataURL('image/png', QUALITY_SETTINGS[options.quality || 'high']),
          'PNG',
          0,
          offsetY,
          imgWidth,
          displayH
        );

        resolve(pdf.output('blob'));
      }).catch(error => {
        cleanup();
        targetElement.style.overflow = originalOverflow;
        targetElement.scrollTop = originalScrollTop;
        targetElement.scrollLeft = originalScrollLeft;
        reject(error);
      });
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
};

/**
 * Download PDF with browser's native save dialog
 */
export const downloadPDF = async (blob: Blob, filename: string): Promise<void> => {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';

    // Trigger download
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Clean up
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    throw new Error(`Failed to download PDF: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

/**
 * Preload images to ensure they're available for PDF generation
 */
export const preloadImages = async (element: HTMLElement): Promise<void> => {
  const images = element.querySelectorAll('img');
  const promises: Promise<void>[] = [];

  images.forEach(img => {
    if (img.src && !img.src.startsWith('data:')) {
      const promise = new Promise<void>((resolve, reject) => {
        const testImg = new Image();
        testImg.onload = () => resolve();
        testImg.onerror = () => {
          console.warn(`Failed to load image: ${img.src}`);
          resolve();
        };
        testImg.src = img.src;
      });
      promises.push(promise);
    }
  });

  await Promise.all(promises);
};

/**
 * Wait for fonts to load
 */
export const waitForFonts = async (): Promise<void> => {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch (error) {
      console.warn('Font loading completed with errors:', error);
    }
  }
};

/**
 * Generate and download PDF with comprehensive error handling
 */
export const generateAndDownloadPDF = async (
  targetElement: HTMLElement,
  options: PDFOptions,
  fallback?: () => Promise<Blob>
): Promise<void> => {
  try {
    // Preload resources
    await preloadImages(targetElement);
    await waitForFonts();

    // Generate PDF
    const pdfBlob = await generatePDF({
      targetElement,
      options,
    });

    await downloadPDF(pdfBlob, options.filename);
  } catch (error) {
    console.error('Primary PDF generation failed:', error);
    
    if (fallback) {
      try {
        const pdfBlob = await fallback();
        await downloadPDF(pdfBlob, options.filename);
      } catch (fallbackError) {
        console.error('Fallback PDF generation also failed:', fallbackError);
        throw new Error('PDF generation failed in both primary and fallback methods.');
      }
    } else {
      throw error;
    }
  }
}

/**
 * Multi-page PDF download from the rendered resume preview.
 * Captures each page individually so the output matches the on-screen pagination.
 * Works on mobile where window.print() often shows a blank screen.
 */
export async function downloadPdfFromPreview(selector: string): Promise<void> {
  const root = document.querySelector<HTMLElement>(selector);
  if (!root) throw new Error("Resume element not found");

  // Find all rendered page wrappers
  const pageWrappers = root.querySelectorAll<HTMLElement>("[data-resume-page]");
  if (!pageWrappers.length) throw new Error("No resume pages found");

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  for (let i = 0; i < pageWrappers.length; i++) {
    const wrapper = pageWrappers[i];

    // Find the inner content slice within this page
    const sliceEl = wrapper.querySelector<HTMLElement>("[data-page-slice]");
    if (!sliceEl) continue;

    // Clone the slice into an off-screen full-size container so html2canvas
    // captures at full resolution — unaffected by ancestor CSS scale transforms
    // or overflow clips (which would otherwise produce a tiny, collapsed image
    // on mobile where scale ≈ 0.45).
    const clone = sliceEl.cloneNode(true) as HTMLElement;
    // In the on-screen preview, each slice is scaled to fit the editor pane.
    // Capture its original A4 layout for a crisp, correctly sized PDF page.
    clone.style.transform = "none";
    clone.style.transformOrigin = "top left";

    const tempBox = document.createElement('div');
    tempBox.style.position = 'fixed';
    tempBox.style.left = '-9999px';
    tempBox.style.top = '-9999px';
    tempBox.style.width = `${A4_WIDTH_PX}px`;
    tempBox.style.height = `${A4_HEIGHT_PX}px`;
    tempBox.style.overflow = 'hidden';
    tempBox.style.background = '#ffffff';
    tempBox.style.zIndex = '-1';
    tempBox.appendChild(clone);
    document.body.appendChild(tempBox);

    // Wait a frame so the browser lays out the clone
    await new Promise((r) => requestAnimationFrame(r));

    const actualHeight = Math.min(clone.scrollHeight, A4_HEIGHT_PX);

    const canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      width: A4_WIDTH_PX,
      height: actualHeight,
      windowWidth: A4_WIDTH_PX,
      windowHeight: actualHeight,
      logging: false,
    });

    document.body.removeChild(tempBox);

    if (i > 0) pdf.addPage();

    const imgWidthMm = 210;
    const imgHeightMm = 210 * canvas.height / canvas.width;

    pdf.addImage(
      canvas.toDataURL('image/jpeg', 0.95),
      'JPEG',
      0,
      0,
      imgWidthMm,
      imgHeightMm,
    );
  }

  const filename = `resume-${Date.now()}.pdf`;
  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
