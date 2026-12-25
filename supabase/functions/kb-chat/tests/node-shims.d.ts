// Minimal local typecheck shims for the Node built-in test modules.
declare module 'node:test' {
  type TestFn = () => void | Promise<void>;
  const test: (name: string, fn: TestFn) => void;
  export default test;
}

declare module 'node:assert/strict' {
  interface Assert {
    equal(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    ok(value: unknown, message?: string): void;
    match(value: string, pattern: RegExp, message?: string): void;
    doesNotMatch(value: string, pattern: RegExp, message?: string): void;
    throws(fn: () => unknown, expected?: RegExp | (new () => Error), message?: string): void;
    rejects(block: Promise<unknown> | (() => Promise<unknown>), expected?: RegExp | (new () => Error), message?: string): Promise<void>;
  }
  const assert: Assert;
  export default assert;
}
