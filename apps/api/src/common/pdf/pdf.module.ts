import { Global, Module } from '@nestjs/common';
import {
  PDF_RENDERER,
  PlaywrightPdfRenderer,
} from './pdf-renderer.adapter.js';

@Global()
@Module({
  providers: [
    {
      provide: PDF_RENDERER,
      useClass: PlaywrightPdfRenderer,
    },
  ],
  exports: [PDF_RENDERER],
})
export class PdfModule {}
