export const ERROR_STATUS = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  ALLERGEN_CONFLICT: 422,
  DIET_CONFLICT: 422,
  RESTAURANT_CLOSED: 422,
  OUT_OF_DELIVERY_AREA: 422,
  DIFFERENT_RESTAURANT: 409,
  QUANTITY_LIMIT: 422,
  CART_EMPTY: 422,
  OVER_MAX_TOTAL: 422,
  CONFIRMATION_INVALID: 422,
  CONFIRMATION_EXPIRED: 422,
  CONFIRMATION_ALREADY_USED: 409,
  CART_CHANGED: 409,
  RECONFIRMATION_REQUIRED: 409,
  NOT_CANCELLABLE: 409,
  MODEL_NOT_CONFIGURED: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/**
 * An expected failure of a business rule. The message is written for whoever acts on it next,
 * which may be a language model, so it says what to do and not just what went wrong.
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'DomainError';
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }

  toJSON() {
    return { error: { code: this.code, message: this.message, ...this.details } };
  }
}
