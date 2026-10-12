import {
  Router,
  type Request,
  type Response,
} from 'express';

import { requireAuth } from
  '../middleware/requireAuth.js';

import { supabaseForUser } from
  '../lib/supabaseForUser.js';

export const settingsRouter = Router();

type RpcError = {
  code?: string;
  message?: string;
};

type TextResult =
  | {
      valid: true;
      value: string | null;
    }
  | {
      valid: false;
      value: null;
    };

function readBearerToken(
  request: Request,
): string | null {
  const match = request
    .header('authorization')
    ?.match(/^Bearer (\S+)$/i);

  return match?.[1] ?? null;
}

function sendUnauthorized(
  response: Response,
) {
  response.status(401).json({
    error: {
      code: 'UNAUTHORIZED',
      message: 'Sign in to continue.',
    },
  });
}

function sendInvalidInput(
  response: Response,
  message: string,
) {
  response.status(400).json({
    error: {
      code: 'INVALID_INPUT',
      message,
    },
  });
}

function sendRpcError(
  response: Response,
  error: RpcError,
  fallbackCode: string,
  fallbackMessage: string,
) {
  const statusByCode: Record<string, number> = {
    PT400: 400,
    PT401: 401,
    PT403: 403,
    PT404: 404,
    PT409: 409,
    '23505': 409,
  };

  const status =
    statusByCode[error.code ?? ''] ?? 500;

  if (status === 500) {
    console.error(
      `${fallbackCode}:`,
      error.code ?? 'UNKNOWN_DATABASE_ERROR',
    );
  }

  response.status(status).json({
    error: {
      code:
        status === 500
          ? fallbackCode
          : error.code ?? fallbackCode,

      message:
        status === 500
          ? fallbackMessage
          : error.message ?? fallbackMessage,
    },
  });
}

function sendUnavailable(
  response: Response,
) {
  response.status(503).json({
    error: {
      code: 'SETTINGS_SERVICE_UNAVAILABLE',
      message:
        'The settings service is temporarily unavailable.',
    },
  });
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function containsOnlyKeys(
  body: Record<string, unknown>,
  allowedKeys: readonly string[],
) {
  const allowed = new Set(allowedKeys);

  return Object.keys(body).every((key) =>
    allowed.has(key),
  );
}

function readRequiredText(
  value: unknown,
  maximumLength: number,
): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const cleaned = value.trim();

  if (
    cleaned.length < 1 ||
    cleaned.length > maximumLength
  ) {
    return null;
  }

  return cleaned;
}

function readOptionalText(
  value: unknown,
  maximumLength: number,
): TextResult {
  if (value === undefined || value === null) {
    return {
      valid: true,
      value: null,
    };
  }

  if (typeof value !== 'string') {
    return {
      valid: false,
      value: null,
    };
  }

  const cleaned = value.trim();

  if (cleaned.length === 0) {
    return {
      valid: true,
      value: null,
    };
  }

  if (cleaned.length > maximumLength) {
    return {
      valid: false,
      value: null,
    };
  }

  return {
    valid: true,
    value: cleaned,
  };
}

function readPositiveInteger(
  value: string,
): number | null {
  if (!/^[1-9][0-9]*$/.test(value)) {
    return null;
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number < 1
  ) {
    return null;
  }

  return number;
}


// ============================================================
// GET /api/settings
// ============================================================

settingsRouter.get(
  '/',
  requireAuth,
  async (request, response) => {
    response.setHeader(
      'Cache-Control',
      'no-store',
    );

    const token = readBearerToken(request);

    if (!token) {
      sendUnauthorized(response);
      return;
    }

    try {
      const client = supabaseForUser(token);

      const { data, error } =
        await client.rpc(
          'get_settings_workspace',
        );

      if (error) {
        sendRpcError(
          response,
          error,
          'SETTINGS_REQUEST_FAILED',
          'Could not load Settings.',
        );
        return;
      }

      response.status(200).json(data);
    } catch {
      sendUnavailable(response);
    }
  },
);


// ============================================================
// PATCH /api/settings/business
// ============================================================

settingsRouter.patch(
  '/business',
  requireAuth,
  async (request, response) => {
    const token = readBearerToken(request);

    if (!token) {
      sendUnauthorized(response);
      return;
    }

    if (!isObject(request.body)) {
      sendInvalidInput(
        response,
        'Provide the business profile details.',
      );
      return;
    }

    const allowedKeys = [
      'business_name',
      'registration_number',
      'vat_number',
      'industry',
      'email',
      'phone',
      'address',
      'timezone',
      'currency',
    ] as const;

    if (
      !containsOnlyKeys(
        request.body,
        allowedKeys,
      )
    ) {
      sendInvalidInput(
        response,
        'The business profile contains unsupported fields.',
      );
      return;
    }

    const businessName = readRequiredText(
      request.body.business_name,
      200,
    );

    const registrationNumber =
      readOptionalText(
        request.body.registration_number,
        100,
      );

    const vatNumber = readOptionalText(
      request.body.vat_number,
      50,
    );

    const industry = readOptionalText(
      request.body.industry,
      150,
    );

    const email = readOptionalText(
      request.body.email,
      254,
    );

    const phone = readOptionalText(
      request.body.phone,
      50,
    );

    const address = readOptionalText(
      request.body.address,
      500,
    );

    const timezone = readRequiredText(
      request.body.timezone,
      100,
    );

    const currency = readRequiredText(
      request.body.currency,
      10,
    );

    if (
      !businessName ||
      !registrationNumber.valid ||
      !vatNumber.valid ||
      !industry.valid ||
      !email.valid ||
      !phone.valid ||
      !address.valid ||
      !timezone ||
      !currency
    ) {
      sendInvalidInput(
        response,
        'Check the business profile fields and try again.',
      );
      return;
    }

    try {
      const client = supabaseForUser(token);

      const { data, error } =
        await client.rpc(
          'update_business_settings',
          {
            p_business_name:
              businessName,

            p_registration_number:
              registrationNumber.value,

            p_vat_number:
              vatNumber.value,

            p_industry:
              industry.value,

            p_email:
              email.value
                ? email.value.toLowerCase()
                : null,

            p_phone:
              phone.value,

            p_address:
              address.value,

            p_timezone:
              timezone,

            p_currency:
              currency.toUpperCase(),
          },
        );

      if (error) {
        sendRpcError(
          response,
          error,
          'BUSINESS_SETTINGS_UPDATE_FAILED',
          'Could not update the business profile.',
        );
        return;
      }

      response.status(200).json({
        business: data,
      });
    } catch {
      sendUnavailable(response);
    }
  },
);


// ============================================================
// POST /api/settings/branches
// ============================================================

settingsRouter.post(
  '/branches',
  requireAuth,
  async (request, response) => {
    const token = readBearerToken(request);

    if (!token) {
      sendUnauthorized(response);
      return;
    }

    if (!isObject(request.body)) {
      sendInvalidInput(
        response,
        'Provide the branch details.',
      );
      return;
    }

    const allowedKeys = [
      'branch_name',
      'address',
      'contact_number',
      'email',
    ] as const;

    if (
      !containsOnlyKeys(
        request.body,
        allowedKeys,
      )
    ) {
      sendInvalidInput(
        response,
        'The branch contains unsupported fields.',
      );
      return;
    }

    const branchName = readRequiredText(
      request.body.branch_name,
      150,
    );

    const address = readOptionalText(
      request.body.address,
      500,
    );

    const contactNumber =
      readOptionalText(
        request.body.contact_number,
        50,
      );

    const email = readOptionalText(
      request.body.email,
      254,
    );

    if (
      !branchName ||
      !address.valid ||
      !contactNumber.valid ||
      !email.valid
    ) {
      sendInvalidInput(
        response,
        'Check the branch details and try again.',
      );
      return;
    }

    try {
      const client = supabaseForUser(token);

      const { data, error } =
        await client.rpc(
          'create_business_branch',
          {
            p_branch_name:
              branchName,

            p_address:
              address.value,

            p_contact_number:
              contactNumber.value,

            p_email:
              email.value
                ? email.value.toLowerCase()
                : null,
          },
        );

      if (error) {
        sendRpcError(
          response,
          error,
          'BRANCH_CREATE_FAILED',
          'Could not create the branch.',
        );
        return;
      }

      response.status(201).json({
        branch: data,
      });
    } catch {
      sendUnavailable(response);
    }
  },
);


// ============================================================
// PATCH /api/settings/branches/:branchId
// ============================================================

settingsRouter.patch(
  '/branches/:branchId',
  requireAuth,
  async (request, response) => {
    const token = readBearerToken(request);

    if (!token) {
      sendUnauthorized(response);
      return;
    }

    const branchIdParam = request.params.branchId;

const branchId = readPositiveInteger(
  Array.isArray(branchIdParam)
    ? branchIdParam[0] ?? ''
    : branchIdParam ?? '',
);
    if (!branchId) {
      sendInvalidInput(
        response,
        'Select a valid branch.',
      );
      return;
    }

    if (!isObject(request.body)) {
      sendInvalidInput(
        response,
        'Provide the branch details.',
      );
      return;
    }

    const allowedKeys = [
      'branch_name',
      'address',
      'contact_number',
      'email',
      'is_active',
    ] as const;

    if (
      !containsOnlyKeys(
        request.body,
        allowedKeys,
      )
    ) {
      sendInvalidInput(
        response,
        'The branch contains unsupported fields.',
      );
      return;
    }

    const branchName = readRequiredText(
      request.body.branch_name,
      150,
    );

    const address = readOptionalText(
      request.body.address,
      500,
    );

    const contactNumber =
      readOptionalText(
        request.body.contact_number,
        50,
      );

    const email = readOptionalText(
      request.body.email,
      254,
    );

    if (
      !branchName ||
      !address.valid ||
      !contactNumber.valid ||
      !email.valid ||
      typeof request.body.is_active !==
        'boolean'
    ) {
      sendInvalidInput(
        response,
        'Check the branch details and try again.',
      );
      return;
    }

    try {
      const client = supabaseForUser(token);

      const { data, error } =
        await client.rpc(
          'update_business_branch',
          {
            p_branch_id:
              branchId,

            p_branch_name:
              branchName,

            p_address:
              address.value,

            p_contact_number:
              contactNumber.value,

            p_email:
              email.value
                ? email.value.toLowerCase()
                : null,

            p_is_active:
              request.body.is_active,
          },
        );

      if (error) {
        sendRpcError(
          response,
          error,
          'BRANCH_UPDATE_FAILED',
          'Could not update the branch.',
        );
        return;
      }

      response.status(200).json({
        branch: data,
      });
    } catch {
      sendUnavailable(response);
    }
  },
);


// ============================================================
// PATCH /api/settings/notifications
// ============================================================

settingsRouter.patch(
  '/notifications',
  requireAuth,
  async (request, response) => {
    const token = readBearerToken(request);

    if (!token) {
      sendUnauthorized(response);
      return;
    }

    if (!isObject(request.body)) {
      sendInvalidInput(
        response,
        'Provide the notification preferences.',
      );
      return;
    }

    const preferenceKeys = [
      'in_app_enabled',
      'compliance_enabled',
      'actions_enabled',
      'projects_enabled',
      'finance_enabled',
    ] as const;

    if (
      !containsOnlyKeys(
        request.body,
        preferenceKeys,
      )
    ) {
      sendInvalidInput(
        response,
        'The notification preferences contain unsupported fields.',
      );
      return;
    }

    const everyPreferenceIsBoolean =
      preferenceKeys.every(
        (key) =>
          typeof request.body[key] ===
          'boolean',
      );

    if (!everyPreferenceIsBoolean) {
      sendInvalidInput(
        response,
        'Every notification preference must be enabled or disabled.',
      );
      return;
    }

    try {
      const client = supabaseForUser(token);

      const { data, error } =
        await client.rpc(
          'update_notification_preferences',
          {
            p_in_app_enabled:
              request.body.in_app_enabled as boolean,

            p_compliance_enabled:
              request.body.compliance_enabled as boolean,

            p_actions_enabled:
              request.body.actions_enabled as boolean,

            p_projects_enabled:
              request.body.projects_enabled as boolean,

            p_finance_enabled:
              request.body.finance_enabled as boolean,
          },
        );

      if (error) {
        sendRpcError(
          response,
          error,
          'NOTIFICATION_PREFERENCES_UPDATE_FAILED',
          'Could not update notification preferences.',
        );
        return;
      }

      response.status(200).json({
        notification_preferences: data,
      });
    } catch {
      sendUnavailable(response);
    }
  },
);