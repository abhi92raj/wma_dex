import type { CthApi } from './cthApi';

declare global {
  interface Window {
    cth: CthApi;
  }
}

export {};
