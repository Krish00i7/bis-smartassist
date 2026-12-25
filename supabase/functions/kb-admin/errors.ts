export interface ValidationIssue {
  field: string;
  code: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super('Validation failed');
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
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
