export {};

declare global {
  interface Error {
    code?: string;
    details?: unknown;
    status?: number;
    isClientError?: boolean;
    isAmbiguous?: boolean;
    originalError?: unknown;
  }
}
