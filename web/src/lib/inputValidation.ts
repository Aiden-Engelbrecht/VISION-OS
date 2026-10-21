export type ValidationResult = {
  valid: boolean;
  message: string;
};

const validResult: ValidationResult = {
  valid: true,
  message: '',
};

/*
 * Supports Unicode letters, accents and combining marks.
 *
 * Valid examples:
 * - Aiden
 * - Mary Jane
 * - Dlamini-Zuma
 * - O'Connor
 * - Ndlovu–Mokoena
 *
 * Invalid examples:
 * - John123
 * - ---Name
 * - Name@
 */
const personNamePattern =
  /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u;

const emailPattern =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const phonePattern =
  /^\+?[0-9()\s-]+$/;

export function collapseWhitespace(
  value: string,
): string {
  return value.replace(/\s+/g, ' ');
}

export function normalizeText(
  value: string,
): string {
  return collapseWhitespace(value).trim();
}

export function normalizeMultilineText(
  value: string,
): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeEmail(
  value: string,
): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(
  value: string,
): string {
  return collapseWhitespace(value).trim();
}

export function validatePersonName(
  value: string,
  label: string,
  options: {
    required?: boolean;
    maxLength?: number;
  } = {},
): ValidationResult {
  const {
    required = true,
    maxLength = 100,
  } = options;

  const normalized = normalizeText(value);

  if (!normalized) {
    return required
      ? {
          valid: false,
          message: `${label} is required.`,
        }
      : validResult;
  }

  if (normalized.length > maxLength) {
    return {
      valid: false,
      message: `${label} must be ${maxLength} characters or fewer.`,
    };
  }

  if (!personNamePattern.test(normalized)) {
    return {
      valid: false,
      message:
        `${label} may contain letters, spaces, apostrophes and hyphens only.`,
    };
  }

  return validResult;
}

export function validateEmail(
  value: string,
  options: {
    required?: boolean;
    maxLength?: number;
  } = {},
): ValidationResult {
  const {
    required = false,
    maxLength = 254,
  } = options;

  const normalized = normalizeEmail(value);

  if (!normalized) {
    return required
      ? {
          valid: false,
          message: 'Email address is required.',
        }
      : validResult;
  }

  if (normalized.length > maxLength) {
    return {
      valid: false,
      message:
        `Email address must be ${maxLength} characters or fewer.`,
    };
  }

  if (!emailPattern.test(normalized)) {
    return {
      valid: false,
      message:
        'Enter a valid email address, for example name@example.com.',
    };
  }

  return validResult;
}

export function validatePhone(
  value: string,
  options: {
    required?: boolean;
  } = {},
): ValidationResult {
  const {
    required = false,
  } = options;

  const normalized = normalizePhone(value);

  if (!normalized) {
    return required
      ? {
          valid: false,
          message: 'Phone number is required.',
        }
      : validResult;
  }

  if (!phonePattern.test(normalized)) {
    return {
      valid: false,
      message:
        'Phone number may contain numbers, spaces, brackets, hyphens and one leading + only.',
    };
  }

  const digitCount =
    normalized.match(/\d/g)?.length ?? 0;

  if (digitCount < 7 || digitCount > 15) {
    return {
      valid: false,
      message:
        'Phone number must contain between 7 and 15 digits.',
    };
  }

  if (
    normalized.includes('+') &&
    !normalized.startsWith('+')
  ) {
    return {
      valid: false,
      message:
        'The + symbol may only appear at the beginning of the phone number.',
    };
  }

  return validResult;
}

export function validateRequiredText(
  value: string,
  label: string,
  options: {
    minLength?: number;
    maxLength?: number;
  } = {},
): ValidationResult {
  const {
    minLength = 1,
    maxLength = 5000,
  } = options;

  const normalized = normalizeText(value);

  if (!normalized) {
    return {
      valid: false,
      message: `${label} is required.`,
    };
  }

  if (normalized.length < minLength) {
    return {
      valid: false,
      message:
        `${label} must be at least ${minLength} characters.`,
    };
  }

  if (normalized.length > maxLength) {
    return {
      valid: false,
      message:
        `${label} must be ${maxLength} characters or fewer.`,
    };
  }

  return validResult;
}

export function validateOptionalText(
  value: string,
  label: string,
  options: {
    maxLength?: number;
  } = {},
): ValidationResult {
  const {
    maxLength = 5000,
  } = options;

  const normalized = normalizeText(value);

  if (normalized.length > maxLength) {
    return {
      valid: false,
      message:
        `${label} must be ${maxLength} characters or fewer.`,
    };
  }

  return validResult;
}

export function firstValidationError(
  results: ValidationResult[],
): string | null {
  const invalid = results.find(
    (result) => !result.valid,
  );

  return invalid?.message ?? null;
}