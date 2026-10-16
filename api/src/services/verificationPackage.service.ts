import {
  createHash,
} from 'node:crypto';

import PDFDocument from 'pdfkit';

import {
  supabaseAdmin,
} from '../lib/supabaseAdmin.js';

import {
  supabaseForUser,
} from '../lib/supabaseForUser.js';

const PACKAGE_BUCKET =
  'vision-verification-packages';

const EVIDENCE_BUCKET =
  'vision-compliance-evidence';

const OWNER_PACKAGE_TYPE =
  'owner_submission_package';

const PDF_TYPE =
  'application/pdf';

const COMPILER_VERSION =
  3;

const database =
  supabaseAdmin as any;

type DatabaseRow =
  Record<
    string,
    unknown
  >;

type EvidenceItem = {
  documentId:
    number;
  requirementId:
    number;
  requirementTitle:
    string;
  fileName:
    string;
  fileType:
    string;
  storagePath:
    string;
  documentVersion:
    number;
  uploadedAt:
    string;
  previewBytes:
    Buffer | null;
};

type CorrectiveEvidenceItem = {
  correctiveEvidenceId:
    number;
  sourceSubmissionVersion:
    number;
  frozenSubmissionVersion:
    number;
  fileName:
    string;
  fileType:
    string;
  storagePath:
    string;
  byteSize:
    number;
  correctionNote:
    string;
  nerveSummary:
    string;
  uploadedAt:
    string;
  previewBytes:
    Buffer | null;
};

type OwnerPackageData = {
  businessId:
    number;
  businessName:
    string;
  registrationNumber:
    string | null;
  submissionId:
    number;
  submissionReference:
    string;
  submissionVersion:
    number;
  submittedAt:
    string;
  declaration:
    string;
  schemeName:
    string;
  authorityName:
    string;
  verificationMode:
    string;
  evidence:
    EvidenceItem[];
  correctiveEvidence:
    CorrectiveEvidenceItem[];
};

type StoredArtifact = {
  artifact:
    VerificationPackageArtifact;
  storagePath:
    string;
  compilerVersion:
    number;
};

export type VerificationPackageArtifact = {
  verification_package_document_id:
    number;
  file_name:
    string;
  generated_at:
    string;
  submission_version:
    number;
};

export class VerificationPackageError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'VerificationPackageError';
  }
}

function record(
  value: unknown,
  message =
    'Verification package data is unavailable.',
): DatabaseRow {
  if (
    typeof value !==
      'object' ||
    value === null ||
    Array.isArray(
      value,
    )
  ) {
    throw new VerificationPackageError(
      502,
      message,
    );
  }

  return value as DatabaseRow;
}

function positiveInteger(
  value: unknown,
  message: string,
): number {
  if (
    typeof value !==
      'number' ||
    !Number.isInteger(
      value,
    ) ||
    value < 1
  ) {
    throw new VerificationPackageError(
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
    typeof value !==
      'string' ||
    value.length === 0
  ) {
    throw new VerificationPackageError(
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
    typeof value ===
      'string' &&
    value.length > 0
  )
    ? value
    : null;
}

function readableMode(
  value: string,
): string {
  if (
    value ===
    'external_review'
  ) {
    return 'External review';
  }

  if (
    value ===
    'attestation'
  ) {
    return 'Attestation';
  }

  if (
    value ===
    'acknowledgement'
  ) {
    return 'Acknowledgement';
  }

  return value.replaceAll(
    '_',
    ' ',
  );
}

function formatDate(
  value: string,
): string {
  const date =
    new Date(
      value,
    );

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day:
        '2-digit',
      month:
        'long',
      year:
        'numeric',
      hour:
        '2-digit',
      minute:
        '2-digit',
      timeZone:
        'Africa/Johannesburg',
    },
  ).format(
    date,
  );
}

function formatBytes(
  value: number,
): string {
  if (
    value < 1024
  ) {
    return `${value} B`;
  }

  if (
    value <
    1024 * 1024
  ) {
    return `${(
      value / 1024
    ).toFixed(1)} KB`;
  }

  return `${(
    value /
    (1024 * 1024)
  ).toFixed(1)} MB`;
}

function packageFileName(
  reference: string,
  version: number,
): string {
  return `${reference}-owner-submission-package-v${version}.pdf`;
}

function packageStoragePath(
  businessId: number,
  submissionId: number,
  version: number,
): string {
  return [
    `business-${businessId}`,
    `submission-${submissionId}`,
    `version-${version}`,
    'owner-submission-package.pdf',
  ].join('/');
}

async function authorizeOwner(
  accessToken: string,
  submissionId: number,
): Promise<{
  submissionReference:
    string;
  submissionVersion:
    number;
}> {
  const client =
    supabaseForUser(
      accessToken,
    );

  const {
    data,
    error,
  } =
    await client.rpc(
      'verification_hub_workspace',
      {
        p_operation:
          'submission.get',
        p_input: {
          id:
            submissionId,
        },
      },
    );

  if (error) {
    const status =
      error.code ===
      'PT401'
        ? 401
        : error.code ===
              'PT403' ||
            error.code ===
              '42501'
          ? 403
          : error.code ===
              'PT404'
            ? 404
            : 502;

    throw new VerificationPackageError(
      status,
      error.code?.startsWith(
        'PT',
      )
        ? error.message
        : 'The verification package is temporarily unavailable.',
    );
  }

  const detail =
    record(
      data,
    );

  const submission =
    record(
      detail.submission,
    );

  const submissionVersion =
    positiveInteger(
      submission.current_version,
      'Verification package version is unavailable.',
    );

  const submissionStatus =
    requiredText(
      submission.status,
      'Verification package status is unavailable.',
    );

  if (
    submissionStatus ===
    'draft'
  ) {
    throw new VerificationPackageError(
      409,
      'Submit this verification request before compiling its package.',
    );
  }

  return {
    submissionReference:
      requiredText(
        submission.submission_reference,
        'Verification reference is unavailable.',
      ),

    submissionVersion,
  };
}

async function existingArtifact(
  submissionId: number,
  version: number,
): Promise<
  StoredArtifact | null
> {
  const {
    data,
    error,
  } =
    await database
      .from(
        'verification_package_document',
      )
      .select(
        [
          'verification_package_document_id',
          'file_name',
          'generated_at',
          'submission_version',
          'storage_path',
          'document_metadata',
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
        OWNER_PACKAGE_TYPE,
      )
      .maybeSingle();

  if (error) {
    throw new VerificationPackageError(
      502,
      'The verification package record could not be read.',
    );
  }

  if (!data) {
    return null;
  }

  const metadata =
    data.document_metadata &&
    typeof data.document_metadata ===
      'object' &&
    !Array.isArray(
      data.document_metadata,
    )
      ? data.document_metadata as
          DatabaseRow
      : {};

  const compilerVersion =
    typeof metadata.compiler_version ===
      'number' &&
    Number.isInteger(
      metadata.compiler_version,
    )
      ? metadata.compiler_version
      : 1;

  return {
    artifact: {
      verification_package_document_id:
        positiveInteger(
          data.verification_package_document_id,
          'Verification package record is invalid.',
        ),

      file_name:
        requiredText(
          data.file_name,
          'Verification package file name is invalid.',
        ),

      generated_at:
        requiredText(
          data.generated_at,
          'Verification package timestamp is invalid.',
        ),

      submission_version:
        positiveInteger(
          data.submission_version,
          'Verification package version is invalid.',
        ),
    },

    storagePath:
      requiredText(
        data.storage_path,
        'Verification package storage path is invalid.',
      ),

    compilerVersion,
  };
}

async function requirementTitles(
  requirementIds:
    number[],
): Promise<
  Map<number, string>
> {
  const titles =
    new Map<
      number,
      string
    >();

  if (
    requirementIds.length ===
    0
  ) {
    return titles;
  }

  const {
    data,
    error,
  } =
    await database
      .from(
        'compliance_requirement',
      )
      .select(
        'requirement_id, requirement_title',
      )
      .in(
        'requirement_id',
        requirementIds,
      );

  if (error) {
    throw new VerificationPackageError(
      502,
      'Evidence requirement details are unavailable.',
    );
  }

  const rows:
    DatabaseRow[] =
    (data ?? []) as
      DatabaseRow[];

  for (
    const item of rows
  ) {
    titles.set(
      positiveInteger(
        item.requirement_id,
        'Evidence requirement is invalid.',
      ),
      requiredText(
        item.requirement_title,
        'Evidence requirement title is invalid.',
      ),
    );
  }

  return titles;
}

async function loadPackageData(
  submissionId: number,
  version: number,
): Promise<
  OwnerPackageData
> {
  const {
    data: submission,
    error:
      submissionError,
  } =
    await database
      .from(
        'verification_submission',
      )
      .select(
        [
          'business_id',
          'verification_scheme_id',
          'submission_reference',
          'submitted_at',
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
    throw new VerificationPackageError(
      404,
      'Verification submission not found.',
    );
  }

  const businessId =
    positiveInteger(
      submission.business_id,
      'Verification business is unavailable.',
    );

  const schemeId =
    positiveInteger(
      submission.verification_scheme_id,
      'Verification route is unavailable.',
    );

  const {
    data: business,
    error:
      businessError,
  } =
    await database
      .from(
        'business',
      )
      .select(
        'business_name, registration_number',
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
    throw new VerificationPackageError(
      502,
      'Business details are unavailable for this package.',
    );
  }

  const {
    data: scheme,
    error:
      schemeError,
  } =
    await database
      .from(
        'verification_scheme',
      )
      .select(
        [
          'scheme_name',
          'authority_name',
          'verification_mode',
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
    throw new VerificationPackageError(
      502,
      'Verification route details are unavailable.',
    );
  }

  const {
    data:
      versionRecord,
    error:
      versionError,
  } =
    await database
      .from(
        'verification_submission_version',
      )
      .select(
        'declaration, created_at',
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .eq(
        'version_number',
        version,
      )
      .single();

  if (
    versionError ||
    !versionRecord
  ) {
    throw new VerificationPackageError(
      404,
      'The submitted verification version was not found.',
    );
  }

  const {
    data:
      evidenceData,
    error:
      evidenceError,
  } =
    await database
      .from(
        'verification_submission_evidence',
      )
      .select(
        [
          'document_id',
          'requirement_id',
          'file_name',
          'file_type',
          'storage_path',
          'document_version_number',
          'uploaded_at',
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
      .order(
        'requirement_id',
        {
          ascending:
            true,
        },
      )
      .order(
        'file_name',
        {
          ascending:
            true,
        },
      );

  if (evidenceError) {
    throw new VerificationPackageError(
      502,
      'The frozen original evidence manifest could not be read.',
    );
  }

  const evidenceRows:
    DatabaseRow[] =
    (evidenceData ??
      []) as
      DatabaseRow[];

  const requirementIds:
    number[] = [
      ...new Set<number>(
        evidenceRows.map(
          (
            item,
          ) =>
            positiveInteger(
              item.requirement_id,
              'Evidence requirement is invalid.',
            ),
        ),
      ),
    ];

  const titles =
    await requirementTitles(
      requirementIds,
    );

  const {
    data:
      correctiveData,
    error:
      correctiveError,
  } =
    await database
      .from(
        'verification_corrective_evidence',
      )
      .select(
        [
          'verification_corrective_evidence_id',
          'source_submission_version',
          'frozen_submission_version',
          'file_name',
          'file_type',
          'storage_path',
          'byte_size',
          'correction_note',
          'nerve_summary',
          'uploaded_at',
        ].join(','),
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .not(
        'frozen_submission_version',
        'is',
        null,
      )
      .lte(
        'frozen_submission_version',
        version,
      )
      .order(
        'frozen_submission_version',
        {
          ascending:
            true,
        },
      )
      .order(
        'uploaded_at',
        {
          ascending:
            true,
        },
      );

  if (correctiveError) {
    throw new VerificationPackageError(
      502,
      'The frozen corrective evidence manifest could not be read.',
    );
  }

  const correctiveRows:
    DatabaseRow[] =
    (correctiveData ??
      []) as
      DatabaseRow[];

  return {
    businessId,

    businessName:
      requiredText(
        business.business_name,
        'Business name is unavailable.',
      ),

    registrationNumber:
      optionalText(
        business.registration_number,
      ),

    submissionId,

    submissionReference:
      requiredText(
        submission.submission_reference,
        'Verification reference is unavailable.',
      ),

    submissionVersion:
      version,

    submittedAt:
      requiredText(
        versionRecord.created_at ??
        submission.submitted_at,
        'Submission timestamp is unavailable.',
      ),

    declaration:
      requiredText(
        versionRecord.declaration,
        'Owner declaration is unavailable.',
      ),

    schemeName:
      requiredText(
        scheme.scheme_name,
        'Verification route name is unavailable.',
      ),

    authorityName:
      requiredText(
        scheme.authority_name,
        'Authority name is unavailable.',
      ),

    verificationMode:
      requiredText(
        scheme.verification_mode,
        'Verification route mode is unavailable.',
      ),

    evidence:
      evidenceRows.map(
        (
          item,
        ): EvidenceItem => {
          const requirementId =
            positiveInteger(
              item.requirement_id,
              'Evidence requirement is invalid.',
            );

          return {
            documentId:
              positiveInteger(
                item.document_id,
                'Evidence document is invalid.',
              ),

            requirementId,

            requirementTitle:
              titles.get(
                requirementId,
              ) ??
              `Requirement #${requirementId}`,

            fileName:
              requiredText(
                item.file_name,
                'Evidence file name is invalid.',
              ),

            fileType:
              requiredText(
                item.file_type,
                'Evidence file type is invalid.',
              ),

            storagePath:
              requiredText(
                item.storage_path,
                'Evidence storage path is invalid.',
              ),

            documentVersion:
              positiveInteger(
                item.document_version_number,
                'Evidence document version is invalid.',
              ),

            uploadedAt:
              requiredText(
                item.uploaded_at,
                'Evidence upload timestamp is invalid.',
              ),

            previewBytes:
              null,
          };
        },
      ),

    correctiveEvidence:
      correctiveRows.map(
        (
          item,
        ): CorrectiveEvidenceItem => ({
          correctiveEvidenceId:
            positiveInteger(
              item.verification_corrective_evidence_id,
              'Corrective evidence ID is invalid.',
            ),

          sourceSubmissionVersion:
            positiveInteger(
              item.source_submission_version,
              'Corrective evidence source version is invalid.',
            ),

          frozenSubmissionVersion:
            positiveInteger(
              item.frozen_submission_version,
              'Corrective evidence frozen version is invalid.',
            ),

          fileName:
            requiredText(
              item.file_name,
              'Corrective evidence file name is invalid.',
            ),

          fileType:
            requiredText(
              item.file_type,
              'Corrective evidence file type is invalid.',
            ),

          storagePath:
            requiredText(
              item.storage_path,
              'Corrective evidence storage path is invalid.',
            ),

          byteSize:
            positiveInteger(
              item.byte_size,
              'Corrective evidence file size is invalid.',
            ),

          correctionNote:
            requiredText(
              item.correction_note,
              'Correction explanation is unavailable.',
            ),

          nerveSummary:
            requiredText(
              item.nerve_summary,
              'NERVE correction summary is unavailable.',
            ),

          uploadedAt:
            requiredText(
              item.uploaded_at,
              'Corrective evidence upload date is invalid.',
            ),

          previewBytes:
            null,
        }),
      ),
  };
}

async function loadEvidenceImagePreviews(
  data:
    OwnerPackageData,
): Promise<void> {
  const items = [
    ...data.evidence,
    ...data.correctiveEvidence,
  ];

  await Promise.all(
    items.map(
      async (
        item,
      ) => {
        if (
          item.fileType !==
            'image/png' &&
          item.fileType !==
            'image/jpeg'
        ) {
          return;
        }

        const {
          data:
            storedFile,
          error,
        } =
          await database
            .storage
            .from(
              EVIDENCE_BUCKET,
            )
            .download(
              item.storagePath,
            );

        if (
          error ||
          !storedFile
        ) {
          item.previewBytes =
            null;
          return;
        }

        item.previewBytes =
          Buffer.from(
            await storedFile
              .arrayBuffer(),
          );
      },
    ),
  );
}

function renderOwnerPackage(
  data:
    OwnerPackageData,
): Promise<Buffer> {
  return new Promise(
    (
      resolve,
      reject,
    ) => {
      const document =
        new PDFDocument({
          size:
            'A4',
          margin:
            52,
          bufferPages:
            true,
          info: {
            Title:
              `${data.submissionReference} owner submission package`,
            Author:
              'VISION-OS',
            Subject:
              'Simulated verification package',
          },
        });

      const chunks:
        Buffer[] = [];

      document.on(
        'data',
        (
          chunk:
            Buffer,
        ) => {
          chunks.push(
            chunk,
          );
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

      const bottom =
        () =>
          document.page.height -
          document.page.margins.bottom -
          20;

      function watermark() {
        document.save();
        document.opacity(
          0.045,
        );
        document.fillColor(
          '#5e6651',
        );
        document.font(
          'Helvetica-Bold',
        );
        document.fontSize(
          25,
        );
        document.rotate(
          -32,
          {
            origin: [
              document.page.width /
                2,
              document.page.height /
                2,
            ],
          },
        );
        document.text(
          'VISION-OS SIMULATION',
          95,
          document.page.height /
            2 -
            8,
          {
            width:
              document.page.width -
              190,
            align:
              'center',
          },
        );
        document.restore();
      }

      function nextPage() {
        document.addPage();
        watermark();
      }

      function ensureSpace(
        height: number,
      ) {
        if (
          document.y +
            height >
          bottom()
        ) {
          nextPage();
        }
      }

      function label(
        value: string,
      ) {
        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(8)
          .fillColor(
            '#69705f',
          )
          .text(
            value.toUpperCase(),
            {
              characterSpacing:
                0.7,
            },
          );
      }

      function value(
        content: string,
      ) {
        document
          .moveDown(
            0.12,
          )
          .font(
            'Helvetica',
          )
          .fontSize(10)
          .fillColor(
            '#20231f',
          )
          .text(
            content,
          );
      }

      function section(
        heading:
          string,
        description?:
          string,
      ) {
        ensureSpace(
          65,
        );

        document
          .moveDown(
            0.8,
          )
          .font(
            'Helvetica-Bold',
          )
          .fontSize(15)
          .fillColor(
            '#2f352b',
          )
          .text(
            heading,
          );

        if (
          description
        ) {
          document
            .moveDown(
              0.25,
            )
            .font(
              'Helvetica',
            )
            .fontSize(
              9.5,
            )
            .fillColor(
              '#566052',
            )
            .text(
              description,
              {
                lineGap:
                  2,
              },
            );
        }

        document.moveDown(
          0.55,
        );
      }

      watermark();

      document
        .rect(
          0,
          0,
          document.page.width,
          18,
        )
        .fill(
          '#5e6651',
        );

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(18)
        .fillColor(
          '#263028',
        )
        .text(
          'VISION-OS',
          52,
          48,
        );

      document
        .font(
          'Helvetica',
        )
        .fontSize(9)
        .fillColor(
          '#69705f',
        )
        .text(
          'OWNER SUBMISSION PACKAGE',
          52,
          72,
          {
            characterSpacing:
              1.2,
          },
        );

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(19)
        .fillColor(
          '#20231f',
        )
        .text(
          'Verification submission record',
          52,
          101,
        );

      document
        .font(
          'Helvetica',
        )
        .fontSize(10)
        .fillColor(
          '#566052',
        )
        .text(
          'A frozen record of the owner declaration, original evidence and corrective responses submitted for this simulated review.',
          52,
          134,
          {
            width:
              360,
          },
        );

      document
        .rect(
          52,
          213,
          491,
          29,
        )
        .fill(
          '#eef0e9',
        );

      document
        .font(
          'Helvetica-Bold',
        )
        .fontSize(8)
        .fillColor(
          '#4d5741',
        )
        .text(
          'VISION-OS SIMULATION — NOT A REAL AUTHORITY CERTIFICATE',
          64,
          223,
          {
            width:
              465,
            align:
              'center',
          },
        );

      document.y =
        255;

      section(
        'Package details',
      );

      const details = [
        [
          'Submission reference',
          data.submissionReference,
        ],
        [
          'Submission version',
          `Version ${data.submissionVersion}`,
        ],
        [
          'Compiled from submission',
          formatDate(
            data.submittedAt,
          ),
        ],
        [
          'Verification route',
          data.schemeName,
        ],
        [
          'Review organisation',
          data.authorityName,
        ],
        [
          'Review method',
          readableMode(
            data.verificationMode,
          ),
        ],
      ];

      for (
        const [
          detailLabel,
          detailValue,
        ] of details
      ) {
        ensureSpace(
          34,
        );
        label(
          detailLabel,
        );
        value(
          detailValue,
        );
        document.moveDown(
          0.36,
        );
      }

      section(
        'Business record',
      );

      label(
        'Business name',
      );
      value(
        data.businessName,
      );
      document.moveDown(
        0.45,
      );

      label(
        'Registration number',
      );
      value(
        data.registrationNumber ??
        'Not recorded',
      );

      section(
        'Owner declaration',
        'This declaration was frozen with this submission version.',
      );

      document
        .font(
          'Helvetica-Oblique',
        )
        .fontSize(10)
        .fillColor(
          '#2f352b',
        )
        .text(
          data.declaration,
          {
            width:
              491,
            lineGap:
              3,
          },
        );

      section(
        'Original evidence manifest',
        data.evidence.length >
          0
          ? `${data.evidence.length} original compliance evidence file${data.evidence.length === 1 ? '' : 's'} frozen for version ${data.submissionVersion}.`
          : 'No original compliance evidence files were frozen for this version.',
      );

      if (
        data.evidence.length ===
        0
      ) {
        document
          .font(
            'Helvetica',
          )
          .fontSize(10)
          .fillColor(
            '#566052',
          )
          .text(
            'Corrective evidence supplied after a reviewer return is recorded separately below.',
          );
      }

      for (
        let index = 0;
        index <
        data.evidence.length;
        index += 1
      ) {
        const item =
          data.evidence[
            index
          ];

        ensureSpace(
          90,
        );

        const top =
          document.y;

        document
          .rect(
            52,
            top,
            491,
            74,
          )
          .fill(
            '#f7f7f2',
          );

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(
            9.5,
          )
          .fillColor(
            '#273129',
          )
          .text(
            `${index + 1}. ${item.fileName}`,
            64,
            top + 11,
            {
              width:
                460,
            },
          );

        document
          .font(
            'Helvetica',
          )
          .fontSize(
            8.5,
          )
          .fillColor(
            '#566052',
          )
          .text(
            `${item.requirementTitle} · ${item.fileType} · File version ${item.documentVersion}`,
            64,
            top + 32,
            {
              width:
                460,
            },
          );

        document.text(
          `Uploaded ${formatDate(item.uploadedAt)} · Evidence record #${item.documentId}`,
          64,
          top + 50,
          {
            width:
              460,
          },
        );

        document.y =
          top + 78;
      }

      section(
        'Corrective evidence',
        data.correctiveEvidence.length >
          0
          ? `${data.correctiveEvidence.length} corrective evidence file${data.correctiveEvidence.length === 1 ? '' : 's'} recorded up to version ${data.submissionVersion}.`
          : 'No corrective evidence had been frozen by this version.',
      );

      if (
        data.correctiveEvidence.length ===
        0
      ) {
        document
          .font(
            'Helvetica',
          )
          .fontSize(10)
          .fillColor(
            '#566052',
          )
          .text(
            'No owner correction response is recorded in this package.',
          );
      }

      for (
        let index = 0;
        index <
        data.correctiveEvidence
          .length;
        index += 1
      ) {
        const item =
          data.correctiveEvidence[
            index
          ];

        ensureSpace(
          180,
        );

        const top =
          document.y;

        document
          .rect(
            52,
            top,
            491,
            156,
          )
          .fill(
            '#f3f4ed',
          );

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(10)
          .fillColor(
            '#273129',
          )
          .text(
            `${index + 1}. ${item.fileName}`,
            64,
            top + 12,
            {
              width:
                460,
            },
          );

        document
          .font(
            'Helvetica',
          )
          .fontSize(
            8.5,
          )
          .fillColor(
            '#566052',
          )
          .text(
            `${item.fileType} · ${formatBytes(item.byteSize)} · Responds to version ${item.sourceSubmissionVersion} · Frozen in version ${item.frozenSubmissionVersion}`,
            64,
            top + 32,
            {
              width:
                460,
            },
          );

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(8)
          .fillColor(
            '#69705f',
          )
          .text(
            'OWNER CORRECTION',
            64,
            top + 55,
          );

        document
          .font(
            'Helvetica',
          )
          .fontSize(9)
          .fillColor(
            '#2f352b',
          )
          .text(
            item.correctionNote,
            64,
            top + 68,
            {
              width:
                460,
              height:
                31,
              ellipsis:
                true,
            },
          );

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(8)
          .fillColor(
            '#69705f',
          )
          .text(
            'NERVE SUMMARY',
            64,
            top + 105,
          );

        document
          .font(
            'Helvetica',
          )
          .fontSize(8.5)
          .fillColor(
            '#566052',
          )
          .text(
            item.nerveSummary,
            64,
            top + 118,
            {
              width:
                460,
              height:
                28,
              ellipsis:
                true,
            },
          );

        document.y =
          top + 162;
      }

      section(
        'Record limitation',
      );

      document
        .font(
          'Helvetica',
        )
        .fontSize(
          9.5,
        )
        .fillColor(
          '#566052',
        )
        .text(
          'VISION-OS records the files and explanations attached to this simulated submission. It does not inspect, certify or independently verify their contents. The external reviewer must still decide whether the evidence is sufficient.',
          {
            width:
              491,
            lineGap:
              3,
          },
        );

      const imageEvidence = [
        ...data.evidence.map(
          (
            item,
          ) => ({
            fileName:
              item.fileName,
            fileType:
              item.fileType,
            source:
              item.requirementTitle,
            record:
              `Original evidence record #${item.documentId}`,
            previewBytes:
              item.previewBytes,
          }),
        ),
        ...data.correctiveEvidence.map(
          (
            item,
          ) => ({
            fileName:
              item.fileName,
            fileType:
              item.fileType,
            source:
              `Corrective response to version ${item.sourceSubmissionVersion}`,
            record:
              `Frozen in version ${item.frozenSubmissionVersion}`,
            previewBytes:
              item.previewBytes,
          }),
        ),
      ];

      for (
        const item of
        imageEvidence
      ) {
        const previewBytes =
          item.previewBytes;

        if (
          !previewBytes
        ) {
          continue;
        }

        nextPage();

        document.y =
          52;

        document
          .font(
            'Helvetica-Bold',
          )
          .fontSize(15)
          .fillColor(
            '#2f352b',
          )
          .text(
            'Evidence image preview',
          );

        document
          .moveDown(
            0.3,
          )
          .font(
            'Helvetica-Bold',
          )
          .fontSize(10)
          .fillColor(
            '#273129',
          )
          .text(
            item.fileName,
          );

        document
          .moveDown(
            0.2,
          )
          .font(
            'Helvetica',
          )
          .fontSize(8.5)
          .fillColor(
            '#566052',
          )
          .text(
            `${item.source} · ${item.record} · ${item.fileType}`,
          );

        const imageTop =
          document.y + 18;

        const imageHeight =
          bottom() -
          imageTop -
          18;

        try {
          document.image(
            previewBytes,
            52,
            imageTop,
            {
              fit: [
                491,
                imageHeight,
              ],
              align:
                'center',
              valign:
                'center',
            },
          );
        } catch {
          document
            .font(
              'Helvetica',
            )
            .fontSize(10)
            .fillColor(
              '#8a3f35',
            )
            .text(
              'The stored image could not be rendered in this package. The original evidence file remains available for download.',
              52,
              imageTop,
              {
                width:
                  491,
              },
            );
        }
      }

      const pages =
        document.bufferedPageRange();

      for (
        let page = 0;
        page <
        pages.count;
        page += 1
      ) {
        document.switchToPage(
          page,
        );

        document
          .font(
            'Helvetica',
          )
          .fontSize(
            7.5,
          )
          .fillColor(
            '#69705f',
          )
          .text(
            `VISION-OS simulated package · ${data.submissionReference} · Version ${data.submissionVersion}`,
            52,
            document.page.height -
              document.page.margins.bottom -
              10,
            {
              width:
                375,
              lineBreak:
                false,
            },
          );

        document.text(
          `Page ${page + 1} of ${pages.count}`,
          427,
          document.page.height -
            document.page.margins.bottom -
            10,
          {
            width:
              116,
            align:
              'right',
            lineBreak:
              false,
          },
        );
      }

      document.end();
    },
  );
}

function metadataFor(
  data:
    OwnerPackageData,
): DatabaseRow {
  return {
    compiler_version:
      COMPILER_VERSION,
    original_evidence_count:
      data.evidence.length,
    corrective_evidence_count:
      data.correctiveEvidence
        .length,
    embedded_image_count:
      [
        ...data.evidence,
        ...data.correctiveEvidence,
      ].filter(
        (
          item,
        ) =>
          item.previewBytes !==
          null,
      ).length,
    source:
      'vision-os-owner-package-compiler',
    simulation_notice:
      'VISION-OS SIMULATION — NOT A REAL AUTHORITY CERTIFICATE',
  };
}

async function refreshArtifact(
  existing:
    StoredArtifact,
  data:
    OwnerPackageData,
  pdf:
    Buffer,
): Promise<
  VerificationPackageArtifact
> {
  const hash =
    createHash(
      'sha256',
    )
      .update(
        pdf,
      )
      .digest(
        'hex',
      );

  const {
    error:
      storageError,
  } =
    await database
      .storage
      .from(
        PACKAGE_BUCKET,
      )
      .update(
        existing.storagePath,
        pdf,
        {
          contentType:
            PDF_TYPE,
          cacheControl:
            '0',
          upsert:
            true,
        },
      );

  if (
    storageError
  ) {
    throw new VerificationPackageError(
      502,
      'The updated submission package PDF could not be stored.',
    );
  }

  const generatedAt =
    new Date()
      .toISOString();

  const {
    data:
      updatedRecord,
    error:
      updateError,
  } =
    await database
      .from(
        'verification_package_document',
      )
      .update({
        file_name:
          packageFileName(
            data.submissionReference,
            data.submissionVersion,
          ),
        content_sha256:
          hash,
        document_metadata:
          metadataFor(
            data,
          ),
        generated_at:
          generatedAt,
      })
      .eq(
        'verification_package_document_id',
        existing.artifact
          .verification_package_document_id,
      )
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
    updateError ||
    !updatedRecord
  ) {
    throw new VerificationPackageError(
      502,
      'The updated submission package record could not be saved.',
    );
  }

  return {
    verification_package_document_id:
      positiveInteger(
        updatedRecord.verification_package_document_id,
        'Verification package record is invalid.',
      ),

    file_name:
      requiredText(
        updatedRecord.file_name,
        'Verification package file name is invalid.',
      ),

    generated_at:
      requiredText(
        updatedRecord.generated_at,
        'Verification package timestamp is invalid.',
      ),

    submission_version:
      positiveInteger(
        updatedRecord.submission_version,
        'Verification package version is invalid.',
      ),
  };
}

async function createArtifact(
  data:
    OwnerPackageData,
  pdf:
    Buffer,
): Promise<
  VerificationPackageArtifact
> {
  const fileName =
    packageFileName(
      data.submissionReference,
      data.submissionVersion,
    );

  const storagePath =
    packageStoragePath(
      data.businessId,
      data.submissionId,
      data.submissionVersion,
    );

  const hash =
    createHash(
      'sha256',
    )
      .update(
        pdf,
      )
      .digest(
        'hex',
      );

  const {
    error:
      uploadError,
  } =
    await database
      .storage
      .from(
        PACKAGE_BUCKET,
      )
      .upload(
        storagePath,
        pdf,
        {
          contentType:
            PDF_TYPE,
          cacheControl:
            '0',
          upsert:
            false,
        },
      );

  if (
    uploadError
  ) {
    const existing =
      await existingArtifact(
        data.submissionId,
        data.submissionVersion,
      );

    if (existing) {
      return refreshArtifact(
        existing,
        data,
        pdf,
      );
    }

    throw new VerificationPackageError(
      502,
      'The submission package PDF could not be stored.',
    );
  }

  const {
    data:
      packageRecord,
    error:
      packageError,
  } =
    await database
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
          OWNER_PACKAGE_TYPE,
        file_name:
          fileName,
        file_type:
          PDF_TYPE,
        storage_path:
          storagePath,
        content_sha256:
          hash,
        document_metadata:
          metadataFor(
            data,
          ),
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
      .from(
        PACKAGE_BUCKET,
      )
      .remove([
        storagePath,
      ]);

    throw new VerificationPackageError(
      502,
      'The submission package record could not be saved.',
    );
  }

  return {
    verification_package_document_id:
      positiveInteger(
        packageRecord.verification_package_document_id,
        'Verification package record is invalid.',
      ),

    file_name:
      requiredText(
        packageRecord.file_name,
        'Verification package file name is invalid.',
      ),

    generated_at:
      requiredText(
        packageRecord.generated_at,
        'Verification package timestamp is invalid.',
      ),

    submission_version:
      positiveInteger(
        packageRecord.submission_version,
        'Verification package version is invalid.',
      ),
  };
}

async function recordCompilationEvent(
  submissionId: number,
  version: number,
): Promise<void> {
  await database
    .from(
      'verification_submission_event',
    )
    .insert({
      verification_submission_id:
        submissionId,
      submission_version:
        version,
      event_type:
        'package_compiled',
      event_summary:
        `VISION-OS compiled the owner submission package for version ${version}.`,
      actor_user_id:
        null,
    });
}

export async function compileOwnerSubmissionPackage(
  accessToken: string,
  submissionId: number,
): Promise<
  VerificationPackageArtifact
> {
  const authorised =
    await authorizeOwner(
      accessToken,
      submissionId,
    );

  const existing =
    await existingArtifact(
      submissionId,
      authorised
        .submissionVersion,
    );

  if (
    existing &&
    existing.compilerVersion >=
      COMPILER_VERSION
  ) {
    return existing.artifact;
  }

  const data =
    await loadPackageData(
      submissionId,
      authorised
        .submissionVersion,
    );

  await loadEvidenceImagePreviews(
    data,
  );

  const pdf =
    await renderOwnerPackage(
      data,
    );

  const artifact =
    existing
      ? await refreshArtifact(
          existing,
          data,
          pdf,
        )
      : await createArtifact(
          data,
          pdf,
        );

  await recordCompilationEvent(
    submissionId,
    authorised
      .submissionVersion,
  );

  return artifact;
}

export async function downloadOwnerSubmissionPackage(
  accessToken: string,
  submissionId: number,
): Promise<{
  artifact:
    VerificationPackageArtifact;
  bytes:
    Buffer;
}> {
  const artifact =
    await compileOwnerSubmissionPackage(
      accessToken,
      submissionId,
    );

  const {
    data:
      packageRecord,
    error:
      packageError,
  } =
    await database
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
    throw new VerificationPackageError(
      502,
      'The submission package record could not be read.',
    );
  }

  const {
    data,
    error,
  } =
    await database
      .storage
      .from(
        PACKAGE_BUCKET,
      )
      .download(
        requiredText(
          packageRecord.storage_path,
          'The submission package storage path is invalid.',
        ),
      );

  if (
    error ||
    !data
  ) {
    throw new VerificationPackageError(
      502,
      'The submission package download failed. Please try again.',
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