import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { chromium } from 'playwright';

export const PDF_RENDERER = Symbol('PDF_RENDERER');

export interface PdfRendererAdapter {
  renderHtmlToPdf(html: string): Promise<Buffer>;
}

/**
 * Renders HTML/CSS documents to pixel-perfect A4 PDFs using Playwright headless Chromium.
 * Injected via PDF_RENDERER token so unit tests mock PDF rendering in milliseconds.
 */
@Injectable()
export class PlaywrightPdfRenderer implements PdfRendererAdapter {
  async renderHtmlToPdf(html: string): Promise<Buffer> {
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle' });
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '16mm', right: '14mm', bottom: '16mm', left: '14mm' },
      });
      return Buffer.from(pdfBytes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF rendering failed';
      if (msg.includes('Executable doesn\'t exist')) {
        throw new ServiceUnavailableException(
          'Playwright Chromium binary is not installed. Run: pnpm --filter api exec playwright install chromium',
        );
      }
      throw new ServiceUnavailableException(`Failed to render PDF: ${msg}`);
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }
}
