declare module "cloudflare:test" {
  export const SELF: {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response & { webSocket?: WebSocket & { accept(): void } }>;
  };
  export const env: Record<string, unknown>;
  export const fetchMock: {
    activate(): void;
    deactivate(): void;
    disableNetConnect(): void;
    get(origin: string): {
      intercept(opts: { path: string; method: string }): {
        reply(status: number, body: unknown): { times(n: number): void };
      };
    };
  };
}
