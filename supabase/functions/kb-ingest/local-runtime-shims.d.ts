// Local typecheck shims only. Supabase Edge Functions provide these at runtime.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
  resolveDns?: (name: string, type: 'A' | 'AAAA') => Promise<string[]>;
  connect(options: { hostname: string; port: number; transport?: 'tcp' }): Promise<Deno.Conn>;
  startTls(
    conn: Deno.Conn,
    options?: { hostname?: string; alpnProtocols?: string[] },
  ): Promise<Deno.Conn>;
};

declare namespace Deno {
  interface Conn {
    read(p: Uint8Array): Promise<number | null>;
    write(p: Uint8Array): Promise<number>;
    close(): void;
  }
}

declare module 'npm:@supabase/supabase-js@2' {
  export * from '@supabase/supabase-js';
}
