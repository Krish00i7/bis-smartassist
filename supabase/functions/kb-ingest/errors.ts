export class IngestError extends Error {
  readonly code: string;
  readonly stage: string;

  constructor(code: string, message: string, stage = 'worker') {
    super(message);
    this.name = 'IngestError';
    this.code = code;
    this.stage = stage;
  }
}

export class SafeFetchError extends Error {
  readonly code: string;
  readonly httpStatus: number | null;
  readonly blocked: boolean;

  constructor(code: string, message: string, options: { httpStatus?: number | null; blocked?: boolean } = {}) {
    super(message);
    this.name = 'SafeFetchError';
    this.code = code;
    this.httpStatus = options.httpStatus ?? null;
    this.blocked = options.blocked === true;
  }
}

export class StoreError extends Error {
  readonly operation: string;
  readonly pgCode: string | null;

  constructor(operation: string, pgCode: string | null = null) {
    super('Database operation failed');
    this.name = 'StoreError';
    this.operation = operation;
    this.pgCode = pgCode;
  }
}
