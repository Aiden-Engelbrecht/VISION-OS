import { createHash } from 'node:crypto';

import PDFDocument from 'pdfkit';

import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

const PACKAGE_BUCKET =
  'vision-verification-packages';

const DECISION_LETTER_TYPE =
  'reviewer_decision_letter';

const PDF_TYPE =
  'application/pdf';

const database =
  supabaseAdmin as any;

type ReviewDecision =
  | 'returned_for_action'
  | 'verified'
  | 'not_verified';

type DecisionLetterData = {
  businessId: number;
  businessName: string;
  registrationNumber: string | null;
  submissionId: number;
  submissionReference: string;
  submissionVersion: number;
  schemeName: string;
  authorityName: string;
  reviewId: number;
  reviewerName: string;
  decision: ReviewDecision;
  decisionComment: string | null;
  resubmissionDueDate: string | null;
  verificationReference: string | null;
  validFrom: string | null;
  validUntil: string | null;
  conditions: string[];
  startedAt: string;
  decidedAt: string;
};

export type VerificationDecisionLetterArtifact = {
  verification_package_document_id: number;
  file_name: string;
  generated_at: string;
  submission_version: number;
};

export class VerificationDecisionLetterError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name =
      'VerificationDecisionLetterError';
  }
}

function record(
  value: unknown,
  message =
    'The reviewer decision data is unavailable.',
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new VerificationDecisionLetterError(
      502,
      message,
    );
  }

  return value as Record<
    string,
    unknown
  >;
}

function positiveInteger(
  value: unknown,
  message: string,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1
  ) {
    throw new VerificationDecisionLetterError(
      502,
      message,
    );
  }

  return value;
}

function requiredText(
  value: unknown,
  message: string,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0
  ) {
    throw new VerificationDecisionLetterError(
      502,
      message,
    );
  }

  return value;
}

function optionalText(
  value: unknown,
): string | null {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  )
    ? value
    : null;
}

function conditions(
  value: unknown,
): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (item): item is string =>
      typeof item === 'string' &&
      item.trim().length > 0,
  );
}

function decision(
  value: unknown,
): ReviewDecision {
  if (
    value !==
      'returned_for_action' &&
    value !== 'verified' &&
    value !== 'not_verified'
  ) {
    throw new VerificationDecisionLetterError(
      409,
      'A final reviewer decision has not been recorded.',
    );
  }

  return value;
}

function statusFor(
  code: string | undefined,
): number {
  if (
    code === 'PT400' ||
    code === '22001' ||
    code === '22007' ||
    code === '22008' ||
    code === '22P02' ||
    code === '23514'
  ) {
    return 400;
  }

  if (code === 'PT401') {
    return 401;
  }

  if (
    code === 'PT403' ||
    code === '42501'
  ) {
    return 403;
  }

  if (code === 'PT404') {
    return 404;
  }

  if (
    code === 'PT409' ||
    code === '23505'
  ) {
    return 409;
  }

  return 502;
}

async function authorize(
  accessToken: string,
  submissionId: number,
  workspace:
    | 'verification_hub_workspace'
    | 'verification_reviewer_workspace',
): Promise<number> {
  const client =
    supabaseForUser(accessToken);

  const {
    data,
    error,
  } = await client.rpc(
    workspace,
    {
      p_operation:
        'submission.get',
      p_input: {
        id: submissionId,
      },
    },
  );

  if (error) {
    throw new VerificationDecisionLetterError(
      statusFor(error.code),
      error.code?.startsWith('PT')
        ? error.message
        : 'The reviewer decision document is temporarily unavailable.',
    );
  }

  const detail = record(
    data,
    'The submission details are unavailable.',
  );

  const submission = record(
    detail.submission,
    'The submission record is unavailable.',
  );

  return positiveInteger(
    submission.current_version,
    'The submission version is unavailable.',
  );
}

function fileName(
  reference: string,
  version: number,
): string {
  return `${reference}-reviewer-decision-v${version}.pdf`;
}

function storagePath(
  businessId: number,
  submissionId: number,
  version: number,
): string {
  return [
    `business-${businessId}`,
    `submission-${submissionId}`,
    `version-${version}`,
    'reviewer-decision-letter.pdf',
  ].join('/');
}

function decisionTitle(
  value: ReviewDecision,
): string {
  if (
    value ===
    'returned_for_action'
  ) {
    return 'Returned for action';
  }

  if (value === 'verified') {
    return 'Verified';
  }

  return 'Not verified';
}

function formatDate(
  value: string | null,
): string {
  if (!value) {
    return 'Not applicable';
  }

  const parsed =
    new Date(value);

  if (
    Number.isNaN(
      parsed.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone:
        'Africa/Johannesburg',
    },
  ).format(parsed);
}

async function existingArtifact(
  submissionId: number,
  version: number,
): Promise<
  VerificationDecisionLetterArtifact | null
> {
  const {
    data,
    error,
  } = await database
    .from(
      'verification_package_document',
    )
    .select(
      [
        'verification_package_document_id',
        'file_name',
        'generated_at',
        'submission_version',
      ].join(','),
    )
    .eq(
      'verification_submission_id',
      submissionId,
    )
    .eq(
      'submission_version',
      version,
    )
    .eq(
      'package_document_type',
      DECISION_LETTER_TYPE,
    )
    .maybeSingle();

  if (error) {
    throw new VerificationDecisionLetterError(
      502,
      'The reviewer decision document record could not be read.',
    );
  }

  if (!data) {
    return null;
  }

  return {
    verification_package_document_id:
      positiveInteger(
        data.verification_package_document_id,
        'The decision document ID is invalid.',
      ),
    file_name:
      requiredText(
        data.file_name,
        'The decision document file name is invalid.',
      ),
    generated_at:
      requiredText(
        data.generated_at,
        'The decision document date is invalid.',
      ),
    submission_version:
      positiveInteger(
        data.submission_version,
        'The decision document version is invalid.',
      ),
  };
}

async function loadDecisionData(
  submissionId: number,
  version: number,
): Promise<DecisionLetterData> {
  const {
    data: submission,
    error: submissionError,
  } = await database
    .from(
      'verification_submission',
    )
    .select(
      [
        'business_id',
        'verification_scheme_id',
        'submission_reference',
      ].join(','),
    )
    .eq(
      'verification_submission_id',
      submissionId,
    )
    .single();

  if (
    submissionError ||
    !submission
  ) {
    throw new VerificationDecisionLetterError(
      404,
      'The verification submission was not found.',
    );
  }

  const businessId =
    positiveInteger(
      submission.business_id,
      'The business record is unavailable.',
    );

  const schemeId =
    positiveInteger(
      submission.verification_scheme_id,
      'The verification route is unavailable.',
    );

  const {
    data: business,
    error: businessError,
  } = await database
    .from('business')
    .select(
      [
        'business_name',
        'registration_number',
      ].join(','),
    )
    .eq(
      'business_id',
      businessId,
    )
    .single();

  if (
    businessError ||
    !business
  ) {
    throw new VerificationDecisionLetterError(
      502,
      'The business details are unavailable.',
    );
  }

  const {
    data: scheme,
    error: schemeError,
  } = await database
    .from(
      'verification_scheme',
    )
    .select(
      [
        'scheme_name',
        'authority_name',
      ].join(','),
    )
    .eq(
      'verification_scheme_id',
      schemeId,
    )
    .single();

  if (
    schemeError ||
    !scheme
  ) {
    throw new VerificationDecisionLetterError(
      502,
      'The verification route details are unavailable.',
    );
  }

  const {
    data: review,
    error: reviewError,
  } = await database
    .from(
      'verification_review',
    )
    .select(
      [
        'verification_review_id',
        'reviewer_name',
        'review_status',
        'decision_comment',
        'resubmission_due_date',
        'verification_reference',
        'valid_from',
        'valid_until',
        'conditions',
        'started_at',
        'decided_at',
      ].join(','),
    )
    .eq(
      'verification_submission_id',
      submissionId,
    )
    .eq(
      'submission_version',
      version,
    )
    .single();

  if (
    reviewError ||
    !review
  ) {
    throw new VerificationDecisionLetterError(
      404,
      'The reviewer decision was not found.',
    );
  }

  const decidedAt =
    optionalText(
      review.decided_at,
    );

  if (!decidedAt) {
    throw new VerificationDecisionLetterError(
      409,
      'The review is still in progress.',
    );
  }

  return {
    businessId,
    businessName:
      requiredText(
        business.business_name,
        'The business name is unavailable.',
      ),
    registrationNumber:
      optionalText(
        business.registration_number,
      ),
    submissionId,
    submissionReference:
      requiredText(
        submission.submission_reference,
        'The submission reference is unavailable.',
      ),
    submissionVersion:
      version,
    schemeName:
      requiredText(
        scheme.scheme_name,
        'The verification route name is unavailable.',
      ),
    authorityName:
      requiredText(
        scheme.authority_name,
        'The reviewer organisation is unavailable.',
      ),
    reviewId:
      positiveInteger(
        review.verification_review_id,
        'The reviewer record is invalid.',
      ),
    reviewerName:
      requiredText(
        review.reviewer_name,
        'The reviewer name is unavailable.',
      ),
    decision:
      decision(
        review.review_status,
      ),
    decisionComment:
      optionalText(
        review.decision_comment,
      ),
    resubmissionDueDate:
      optionalText(
        review.resubmission_due_date,
      ),
    verificationReference:
      optionalText(
        review.verification_reference,
      ),
    validFrom:
      optionalText(
        review.valid_from,
      ),
    validUntil:
      optionalText(
        review.valid_until,
      ),
    conditions:
      conditions(
        review.conditions,
      ),
    startedAt:
      requiredText(
        review.started_at,
        'The review start date is unavailable.',
      ),
    decidedAt,
  };
}

function renderDecisionLetter(
  data: DecisionLetterData,
): Promise<Buffer> {
  return new Promise(
    (
      resolve,
      reject,
    ) => {
      const document =
        new PDFDocument({
          size: 'A4',
          margin: 54,
          bufferPages: false,
          info: {
            Title:
              `${data.submissionReference} reviewer decision`,
            Author:
              data.authorityName,
            Subject:
              'VISION-OS simulated reviewer decision',
          },
        });

      const chunks: Buffer[] =
        [];

      document.on(
        'data',
        (
          chunk: Buffer,
        ) => {
          chunks.push(chunk);
        },
      );

      document.on(
        'error',
        reject,
      );

      document.on(
        'end',
        () => {
          resolve(
            Buffer.concat(
              chunks,
            ),
          );
        },
      );

      const pageWidth =
        document.page.width;

      const contentWidth =
        pageWidth -
        document.page.margins.left -
        document.page.margins.right;

      const charcoal =
        '#252823';

      const muted =
        '#62675f';

      const olive =
        '#667254';

      const sage =
        '#e9ede4';

      const cream =
        '#faf8f2';

      const tan =
        '#d8c8ad';

      const danger =
        '#8a4d3b';

      function sectionTitle(
        title: string,
      ) {
        document
          .moveDown(0.8)
          .font(
            'Helvetica-Bold',
          )
          .fontSize(9)
          .fillColor(olive)
          .text(
            title.toUpperCase(),
            {
              characterSpacing:
                0.8,
            },
          )
          .moveDown(0.35);
      }

      function fact(
        label: string,
        value: string,
      ) {
        const startY =
          document.y;

        document
          .font(
            'Helvetica',
          )
          .fontSize(8)
          .fillColor(muted)
          .text(
            label,
            document.page
              .margins.left,
            startY,
            {
              width: 155,
            },
          );

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(9)
          .fillColor(charcoal)
          .text(
            value,
            document.page
              .margins.left +
              165,
            startY,
            {
              width:
                contentWidth -
                165,
            },
          );

        document.y =
          Math.max(
            document.y,
            startY + 16,
          );
      }

      document
        .rect(
          0,
          0,
          pageWidth,
          document.page.height,
        )
        .fill(cream);

      document
        .fillColor(charcoal)
        .font(
          'Helvetica-Bold',
        )
        .fontSize(11)
        .text(
          'VISION-OS',
          document.page
            .margins.left,
          48,
        );

      document
        .font(
          'Helvetica',
        )
        .fontSize(8)
        .fillColor(muted)
        .text(
          'SIMULATED EXTERNAL REVIEW RECORD',
          {
            align: 'right',
          },
        );

      document
        .moveTo(
          document.page
            .margins.left,
          73,
        )
        .lineTo(
          pageWidth -
            document.page
              .margins.right,
          73,
        )
        .lineWidth(1)
        .strokeColor(tan)
        .stroke();

      document
        .roundedRect(
          document.page
            .margins.left,
          88,
          contentWidth,
          42,
          6,
        )
        .fill(sage);

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(10)
        .fillColor(olive)
        .text(
          'VISION-OS SIMULATION — NOT A REAL AUTHORITY CERTIFICATE',
          document.page
            .margins.left +
            14,
          103,
          {
            width:
              contentWidth -
              28,
            align: 'center',
          },
        );

      document.y = 154;

      document
        .font(
          'Helvetica',
        )
        .fontSize(9)
        .fillColor(muted)
        .text(
          data.authorityName,
        );

      document
        .moveDown(0.35)
        .font(
          'Helvetica-Bold',
        )
        .fontSize(22)
        .fillColor(charcoal)
        .text(
          'Reviewer decision',
        );

      document
        .moveDown(0.25)
        .font(
          'Helvetica',
        )
        .fontSize(10)
        .fillColor(muted)
        .text(
          data.schemeName,
        );

      const stampX =
        pageWidth -
        document.page
          .margins.right -
        62;

      const stampY = 191;

      document
        .circle(
          stampX,
          stampY,
          47,
        )
        .lineWidth(2)
        .strokeColor(
          data.decision ===
            'verified'
            ? olive
            : danger,
        )
        .stroke();

      document
        .circle(
          stampX,
          stampY,
          40,
        )
        .lineWidth(0.8)
        .stroke();

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(8)
        .fillColor(
          data.decision ===
            'verified'
            ? olive
            : danger,
        )
        .text(
          'SIMULATED',
          stampX - 38,
          stampY - 13,
          {
            width: 76,
            align: 'center',
          },
        );

      document
        .fontSize(7)
        .text(
          decisionTitle(
            data.decision,
          ).toUpperCase(),
          stampX - 38,
          stampY + 1,
          {
            width: 76,
            align: 'center',
          },
        );

      document.y = 249;

      sectionTitle(
        'Submission record',
      );

      fact(
        'Submission reference',
        data.submissionReference,
      );

      fact(
        'Submission version',
        `Version ${data.submissionVersion}`,
      );

      fact(
        'Organisation reviewed',
        data.businessName,
      );

      if (
        data.registrationNumber
      ) {
        fact(
          'Registration number',
          data.registrationNumber,
        );
      }

      fact(
        'Reviewer',
        data.reviewerName,
      );

      fact(
        'Decision date',
        formatDate(
          data.decidedAt,
        ),
      );

      sectionTitle(
        'Review outcome',
      );

      document
        .roundedRect(
          document.page
            .margins.left,
          document.y,
          contentWidth,
          48,
          6,
        )
        .fill(
          data.decision ===
            'verified'
            ? sage
            : '#f3e9e4',
        );

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(15)
        .fillColor(
          data.decision ===
            'verified'
            ? olive
            : danger,
        )
        .text(
          decisionTitle(
            data.decision,
          ),
          document.page
            .margins.left +
            14,
          document.y + 15,
          {
            width:
              contentWidth -
              28,
          },
        );

      document.y += 58;

      if (
        data.decisionComment
      ) {
        sectionTitle(
          'Reviewer feedback',
        );

        document
          .font(
            'Helvetica',
          )
          .fontSize(10)
          .fillColor(charcoal)
          .text(
            data.decisionComment,
            {
              lineGap: 3,
            },
          );
      }

      if (
        data.decision ===
        'returned_for_action'
      ) {
        sectionTitle(
          'Required next step',
        );

        fact(
          'Resubmission deadline',
          formatDate(
            data.resubmissionDueDate,
          ),
        );

        document
          .moveDown(0.4)
          .font(
            'Helvetica',
          )
          .fontSize(9)
          .fillColor(muted)
          .text(
            'The owner must address the reviewer feedback, complete the linked corrective action and submit a new frozen version for review.',
            {
              lineGap: 2,
            },
          );
      }

      if (
        data.decision ===
        'verified'
      ) {
        sectionTitle(
          'Verification details',
        );

        fact(
          'Verification reference',
          data.verificationReference ??
            'Not available',
        );

        fact(
          'Valid from',
          formatDate(
            data.validFrom,
          ),
        );

        fact(
          'Valid until',
          formatDate(
            data.validUntil,
          ),
        );

        if (
          data.conditions.length >
          0
        ) {
          sectionTitle(
            'Conditions',
          );

          for (
            const item of
            data.conditions
          ) {
            document
              .font(
                'Helvetica',
              )
              .fontSize(9)
              .fillColor(charcoal)
              .text(
                `• ${item}`,
                {
                  indent: 8,
                  lineGap: 2,
                },
              )
              .moveDown(0.2);
          }
        }
      }

      sectionTitle(
        'Document statement',
      );

      document
        .font(
          'Helvetica',
        )
        .fontSize(8)
        .fillColor(muted)
        .text(
          'This document records a simulated review performed inside VISION-OS. It is intended for demonstration and workflow testing only. It is not an approval, certificate, licence or decision issued by a real regulator, authority or independent assurance provider.',
          {
            lineGap: 2,
          },
        );

      document
        .moveDown(1)
        .moveTo(
          document.page
            .margins.left,
          document.y,
        )
        .lineTo(
          pageWidth -
            document.page
              .margins.right,
          document.y,
        )
        .lineWidth(0.8)
        .strokeColor(tan)
        .stroke();

      document
        .moveDown(0.6)
        .font(
          'Helvetica',
        )
        .fontSize(7)
        .fillColor(muted)
        .text(
          `Generated by VISION-OS · Review record ${data.reviewId} · ${data.submissionReference} · Version ${data.submissionVersion}`,
          {
            align: 'center',
          },
        );

      document.end();
    },
  );
}

async function storeDecisionLetter(
  data: DecisionLetterData,
  pdf: Buffer,
): Promise<VerificationDecisionLetterArtifact> {
  const outputName =
    fileName(
      data.submissionReference,
      data.submissionVersion,
    );

  const outputPath =
    storagePath(
      data.businessId,
      data.submissionId,
      data.submissionVersion,
    );

  const hash =
    createHash('sha256')
      .update(pdf)
      .digest('hex');

  const {
    error: uploadError,
  } = await database
    .storage
    .from(PACKAGE_BUCKET)
    .upload(
      outputPath,
      pdf,
      {
        contentType:
          PDF_TYPE,
        cacheControl: '0',
        upsert: false,
      },
    );

  if (uploadError) {
    const existing =
      await existingArtifact(
        data.submissionId,
        data.submissionVersion,
      );

    if (existing) {
      return existing;
    }

    throw new VerificationDecisionLetterError(
      502,
      'The reviewer decision PDF could not be stored.',
    );
  }

  const {
    data: packageRecord,
    error: packageError,
  } = await database
    .from(
      'verification_package_document',
    )
    .insert({
      business_id:
        data.businessId,
      verification_submission_id:
        data.submissionId,
      submission_version:
        data.submissionVersion,
      package_document_type:
        DECISION_LETTER_TYPE,
      file_name:
        outputName,
      file_type:
        PDF_TYPE,
      storage_path:
        outputPath,
      content_sha256:
        hash,
      document_metadata: {
        source:
          'vision-os-reviewer-decision-compiler',
        verification_review_id:
          data.reviewId,
        reviewer_name:
          data.reviewerName,
        authority_name:
          data.authorityName,
        decision:
          data.decision,
        simulation_notice:
          'VISION-OS SIMULATION — NOT A REAL AUTHORITY CERTIFICATE',
      },
    })
    .select(
      [
        'verification_package_document_id',
        'file_name',
        'generated_at',
        'submission_version',
      ].join(','),
    )
    .single();

  if (
    packageError ||
    !packageRecord
  ) {
    await database
      .storage
      .from(PACKAGE_BUCKET)
      .remove([
        outputPath,
      ]);

    const existing =
      await existingArtifact(
        data.submissionId,
        data.submissionVersion,
      );

    if (existing) {
      return existing;
    }

    throw new VerificationDecisionLetterError(
      502,
      'The reviewer decision document record could not be saved.',
    );
  }

  await database
    .from(
      'verification_submission_event',
    )
    .insert({
      verification_submission_id:
        data.submissionId,
      submission_version:
        data.submissionVersion,
      event_type:
        'decision_letter_generated',
      event_summary:
        `VISION-OS generated the simulated reviewer decision document for version ${data.submissionVersion}.`,
      actor_user_id: null,
    });

  return {
    verification_package_document_id:
      positiveInteger(
        packageRecord.verification_package_document_id,
        'The decision document ID is invalid.',
      ),
    file_name:
      requiredText(
        packageRecord.file_name,
        'The decision document file name is invalid.',
      ),
    generated_at:
      requiredText(
        packageRecord.generated_at,
        'The decision document date is invalid.',
      ),
    submission_version:
      positiveInteger(
        packageRecord.submission_version,
        'The decision document version is invalid.',
      ),
  };
}

export async function compileReviewerDecisionLetter(
  accessToken: string,
  submissionId: number,
): Promise<VerificationDecisionLetterArtifact> {
  const version =
    await authorize(
      accessToken,
      submissionId,
      'verification_reviewer_workspace',
    );

  const existing =
    await existingArtifact(
      submissionId,
      version,
    );

  if (existing) {
    return existing;
  }

  const data =
    await loadDecisionData(
      submissionId,
      version,
    );

  const pdf =
    await renderDecisionLetter(
      data,
    );

  return storeDecisionLetter(
    data,
    pdf,
  );
}

export async function downloadOwnerDecisionLetter(
  accessToken: string,
  submissionId: number,
): Promise<{
  artifact: VerificationDecisionLetterArtifact;
  bytes: Buffer;
}> {
  const version =
    await authorize(
      accessToken,
      submissionId,
      'verification_hub_workspace',
    );

  const artifact =
    await existingArtifact(
      submissionId,
      version,
    );

  if (!artifact) {
    throw new VerificationDecisionLetterError(
      404,
      'The reviewer decision document is not available yet.',
    );
  }

  const {
    data: packageRecord,
    error: packageError,
  } = await database
    .from(
      'verification_package_document',
    )
    .select(
      'storage_path',
    )
    .eq(
      'verification_package_document_id',
      artifact.verification_package_document_id,
    )
    .single();

  if (
    packageError ||
    !packageRecord
  ) {
    throw new VerificationDecisionLetterError(
      502,
      'The reviewer decision document record could not be read.',
    );
  }

  const {
    data,
    error,
  } = await database
    .storage
    .from(PACKAGE_BUCKET)
    .download(
      requiredText(
        packageRecord.storage_path,
        'The reviewer decision storage path is invalid.',
      ),
    );

  if (
    error ||
    !data
  ) {
    throw new VerificationDecisionLetterError(
      502,
      'The reviewer decision document could not be downloaded.',
    );
  }

  return {
    artifact,
    bytes:
      Buffer.from(
        await data.arrayBuffer(),
      ),
  };
}