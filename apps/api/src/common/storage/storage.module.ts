import { Global, Module } from '@nestjs/common';
import {
  LocalPrivateStorageAdapter,
  STORAGE_ADAPTER,
} from './storage.adapter.js';

@Global()
@Module({
  providers: [
    {
      provide: STORAGE_ADAPTER,
      useClass: LocalPrivateStorageAdapter,
    },
  ],
  exports: [STORAGE_ADAPTER],
})
export class StorageModule {}
