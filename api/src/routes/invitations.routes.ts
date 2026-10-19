import { Router } from 'express';

import { env } from '../config/env.js';

import {
  supabaseAdmin,
} from '../lib/supabaseAdmin.js';

import {
  supabaseForUser,
} from '../lib/supabaseForUser.js';

import {
  requireAuth,
} from '../middleware/requireAuth.js';

export const invitationsRouter =
  Router();

type InvitationRole =
  | 'Manager'
  | 'Operations Staff';

type CreatedInvitation = {
  invitation: {
    invitation_id: number;
    email: string;
    role_name: 'Manager';
    status: 'pending';
    expires_at: string;
  };
};

function getAccessToken(
  authorizationHeader:
    | string
    | undefined,
): string | null {
  const match =
    authorizationHeader?.match(
      /^Bearer (\S+)$/i,
    );

  return match
    ? match[1]
    : null;
}

function readPositiveInteger(
  value: unknown,
): number | null {
  const rawValue =
    Array.isArray(value)
      ? value[0]
      : value;

  if (
    typeof rawValue !== 'string' ||
    !/^[1-9]\d*$/.test(rawValue)
  ) {
    return null;
  }

  const number =
    Number(rawValue);

  return Number.isSafeInteger(
    number,
  )
    ? number
    : null;
}

function readBranchIds(
  value: unknown,
): number[] | null {
  if (value === undefined) {
    return [];
  }

  if (
    !Array.isArray(value) ||
    value.length > 100
  ) {
    return null;
  }

  const branchIds: number[] = [];

  for (const item of value) {
    if (
      typeof item !== 'number' ||
      !Number.isSafeInteger(item) ||
      item <= 0
    ) {
      return null;
    }

    branchIds.push(item);
  }

  if (
    new Set(branchIds).size !==
    branchIds.length
  ) {
    return null;
  }

  return branchIds;
}

function isInvitationRole(
  value: unknown,
): value is InvitationRole {
  return (
    value === 'Manager' ||
    value === 'Operations Staff'
  );
}

function isSettingsRole(
  value: unknown,
): value is 'Manager' {
  return value === 'Manager';
}

function sendRpcError(
  res: Parameters<
    Router['get']
  >[1] extends (
    ...args: infer Args
  ) => unknown
    ? Args[1]
    : never,
  error: {
    code?: string;
    message?: string;
  },
  fallbackCode: string,
  fallbackMessage: string,
): void {
  const statuses:
    Record<string, number> = {
      PT400: 400,
      PT401: 401,
      PT403: 403,
      PT404: 404,
      PT409: 409,
      PT410: 410,
    };

  const status =
    statuses[
      error.code ?? ''
    ] ?? 500;

  if (status === 500) {
    console.error(
      `${fallbackCode} failed:`,
      error.code ??
        'UNKNOWN',
    );
  }

  res.status(status).json({
    error: {
      code:
        status === 500
          ? fallbackCode
          : error.code ??
            'REQUEST_REJECTED',
      message:
        status === 500
          ? fallbackMessage
          : error.message ??
            fallbackMessage,
    },
  });
}

invitationsRouter.get(
  '/',
  requireAuth,
  async (req, res) => {
    res.setHeader(
      'Cache-Control',
      'no-store',
    );

    const accessToken =
      getAccessToken(
        req.header(
          'authorization',
        ),
      );

    if (!accessToken) {
      res.status(401).json({
        error: {
          code:
            'UNAUTHORIZED',
          message:
            'Sign in to continue.',
        },
      });

      return;
    }

    try {
      const client =
        supabaseForUser(
          accessToken,
        );

      const {
        data,
        error,
      } =
        await client.rpc(
          'get_business_invitations',
        );

      if (error) {
        sendRpcError(
          res,
          error,
          'INVITATIONS_REQUEST_FAILED',
          'Could not load business invitations.',
        );

        return;
      }

      res
        .status(200)
        .json(data);
    } catch (error) {
      console.error(
        'Invitation list failed:',
        error,
      );

      res.status(503).json({
        error: {
          code:
            'SERVICE_UNAVAILABLE',
          message:
            'The invitation service is temporarily unavailable.',
        },
      });
    }
  },
);

invitationsRouter.post(
  '/',
  requireAuth,
  async (req, res) => {
    const body: unknown =
      req.body;

    if (
      !body ||
      typeof body !==
        'object' ||
      Array.isArray(body)
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'Provide the invitation details.',
        },
      });

      return;
    }

    const allowedFields =
      new Set([
        'email',
        'role_name',
        'branch_ids',
      ]);

    if (
      Object.keys(
        body,
      ).some(
        (key) =>
          !allowedFields.has(
            key,
          ),
      )
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'The invitation contains unsupported fields.',
        },
      });

      return;
    }

    const {
      email,
      role_name,
      branch_ids,
    } =
      body as Record<
        string,
        unknown
      >;

    if (
      typeof email !==
        'string' ||
      email.trim().length ===
        0 ||
      email.trim().length >
        320
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'Provide a valid email address.',
        },
      });

      return;
    }

    /*
     * Settings is intentionally
     * restricted to Manager
     * invitations.
     *
     * Operations Staff must be
     * created and invited through
     * the Employees module so an
     * employee record always
     * exists.
     */
    if (
      !isSettingsRole(
        role_name,
      )
    ) {
      res.status(403).json({
        error: {
          code:
            'SETTINGS_ROLE_NOT_ALLOWED',
          message:
            'Settings may be used only to invite Managers. Add Operations Staff from Employees.',
        },
      });

      return;
    }

    const branchIds =
      readBranchIds(
        branch_ids,
      );

    if (!branchIds) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'Branch assignments must be a list of valid branch IDs.',
        },
      });

      return;
    }

    const accessToken =
      getAccessToken(
        req.header(
          'authorization',
        ),
      );

    if (!accessToken) {
      res.status(401).json({
        error: {
          code:
            'UNAUTHORIZED',
          message:
            'Sign in to continue.',
        },
      });

      return;
    }

    try {
      const client =
        supabaseForUser(
          accessToken,
        );

      const {
        data,
        error,
      } =
        await client.rpc(
          'create_business_invitation',
          {
            p_email:
              email
                .trim()
                .toLowerCase(),
            p_role_name:
              role_name,
            p_branch_ids:
              branchIds,
          },
        );

      if (error) {
        sendRpcError(
          res,
          error,
          'INVITATION_CREATE_FAILED',
          'Could not create the invitation.',
        );

        return;
      }

      const payload =
        data as
          | CreatedInvitation
          | null;

      const invitation =
        payload?.invitation;

      if (
        !invitation ||
        !Number.isSafeInteger(
          invitation
            .invitation_id,
        ) ||
        invitation
          .invitation_id <= 0 ||
        invitation.role_name !==
          'Manager'
      ) {
        console.error(
          'INVITATION_CREATE_FAILED: invalid invitation response',
        );

        res.status(500).json({
          error: {
            code:
              'INVITATION_CREATE_FAILED',
            message:
              'Could not create the invitation.',
          },
        });

        return;
      }

      const redirectTo =
        `${env.webAppUrl.replace(
          /\/$/,
          '',
        )}` +
        `/accept-invitation?invitation=${invitation.invitation_id}`;

      const {
        error:
          authInviteError,
      } =
        await supabaseAdmin
          .auth
          .admin
          .inviteUserByEmail(
            invitation.email,
            {
              redirectTo,
              data: {
                invitation_id:
                  invitation
                    .invitation_id,
                business_invitation:
                  true,
                settings_invitation:
                  true,
              },
            },
          );

      if (authInviteError) {
        /*
         * Do not leave a
         * pending invitation
         * when its email was
         * not delivered.
         */
        const {
          error:
            revokeError,
        } =
          await client.rpc(
            'revoke_business_invitation',
            {
              p_invitation_id:
                invitation
                  .invitation_id,
            },
          );

        if (revokeError) {
          console.error(
            'Invitation email failed and invitation revoke failed:',
            revokeError.code,
          );
        }

        console.error(
          'Supabase invitation email failed:',
          authInviteError.message,
        );

        res.status(409).json({
          error: {
            code:
              'INVITATION_EMAIL_FAILED',
            message:
              'The invitation email could not be sent. This can happen when the email already has a VISION-OS account.',
          },
        });

        return;
      }

      res
        .status(201)
        .json(payload);
    } catch (error) {
      console.error(
        'Invitation creation failed:',
        error,
      );

      res.status(503).json({
        error: {
          code:
            'SERVICE_UNAVAILABLE',
          message:
            'The invitation service is temporarily unavailable.',
        },
      });
    }
  },
);

invitationsRouter.delete(
  '/:invitationId',
  requireAuth,
  async (req, res) => {
    const invitationId =
      readPositiveInteger(
        req.params
          .invitationId,
      );

    if (!invitationId) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INVITATION_ID',
          message:
            'Provide a valid invitation ID.',
        },
      });

      return;
    }

    const accessToken =
      getAccessToken(
        req.header(
          'authorization',
        ),
      );

    if (!accessToken) {
      res.status(401).json({
        error: {
          code:
            'UNAUTHORIZED',
          message:
            'Sign in to continue.',
        },
      });

      return;
    }

    try {
      const client =
        supabaseForUser(
          accessToken,
        );

      const {
        data,
        error,
      } =
        await client.rpc(
          'revoke_business_invitation',
          {
            p_invitation_id:
              invitationId,
          },
        );

      if (error) {
        sendRpcError(
          res,
          error,
          'INVITATION_REVOKE_FAILED',
          'Could not revoke the invitation.',
        );

        return;
      }

      res
        .status(200)
        .json(data);
    } catch (error) {
      console.error(
        'Invitation revoke failed:',
        error,
      );

      res.status(503).json({
        error: {
          code:
            'SERVICE_UNAVAILABLE',
          message:
            'The invitation service is temporarily unavailable.',
        },
      });
    }
  },
);

invitationsRouter.post(
  '/:invitationId/accept',
  requireAuth,
  async (req, res) => {
    const invitationId =
      readPositiveInteger(
        req.params
          .invitationId,
      );

    const body: unknown =
      req.body;

    if (
      !invitationId ||
      !body ||
      typeof body !==
        'object' ||
      Array.isArray(body)
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'Provide a valid invitation and your first and last name.',
        },
      });

      return;
    }

    const allowedFields =
      new Set([
        'first_name',
        'last_name',
      ]);

    if (
      Object.keys(
        body,
      ).some(
        (key) =>
          !allowedFields.has(
            key,
          ),
      )
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'The acceptance form contains unsupported fields.',
        },
      });

      return;
    }

    const {
      first_name,
      last_name,
    } =
      body as Record<
        string,
        unknown
      >;

    if (
      typeof first_name !==
        'string' ||
      typeof last_name !==
        'string' ||
      first_name
        .trim()
        .length === 0 ||
      last_name
        .trim()
        .length === 0 ||
      first_name
        .trim()
        .length > 100 ||
      last_name
        .trim()
        .length > 100
    ) {
      res.status(400).json({
        error: {
          code:
            'INVALID_INPUT',
          message:
            'Provide your first and last name, up to 100 characters each.',
        },
      });

      return;
    }

    const accessToken =
      getAccessToken(
        req.header(
          'authorization',
        ),
      );

    if (!accessToken) {
      res.status(401).json({
        error: {
          code:
            'UNAUTHORIZED',
          message:
            'Sign in through your invitation email before accepting.',
        },
      });

      return;
    }

    try {
      const client =
        supabaseForUser(
          accessToken,
        );

      const {
        data,
        error,
      } =
        await client.rpc(
          'accept_business_invitation',
          {
            p_invitation_id:
              invitationId,
            p_first_name:
              first_name.trim(),
            p_last_name:
              last_name.trim(),
          },
        );

      if (error) {
        sendRpcError(
          res,
          error,
          'INVITATION_ACCEPT_FAILED',
          'Could not accept the invitation.',
        );

        return;
      }

      res
        .status(200)
        .json(data);
    } catch (error) {
      console.error(
        'Invitation acceptance failed:',
        error,
      );

      res.status(503).json({
        error: {
          code:
            'SERVICE_UNAVAILABLE',
          message:
            'The invitation service is temporarily unavailable.',
        },
      });
    }
  },
);

/*
 * This helper remains used by the
 * invitation list response, which
 * may contain historical
 * Operations Staff invitations.
 */
void isInvitationRole;