import { createHash } from 'node:crypto';

import PDFDocument from 'pdfkit';

import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

const PACKAGE_BUCKET = 'vision-verification-packages';

const OWNER_PACKAGE_TYPE = 'owner_submission_package';

const PDF_TYPE = 'application/pdf';
// The API project does not yet generate Supabase database types.
// Runtime validation below still validates every value before use.
const database = supabaseAdmin as any;
type EvidenceItem = {
  documentId: number;
  requirementId: number;
  requirementTitle: string;
  fileName: string;
  fileType: string;
  documentVersion: number;
  uploadedAt: string;
};

type OwnerPackageData = {
  businessId: number;
  businessName: string;
  registrationNumber: string | null;
  submissionId: number;
  submissionReference: string;
  submissionVersion: number;
  submittedAt: string;
  declaration: string;
  schemeName: string;
  authorityName: string;
  verificationMode: string;
  evidence: EvidenceItem[];
};

export type VerificationPackageArtifact = {
  verification_package_document_id: number;
  file_name: string;
  generated_at: string;
  submission_version: number;
};

export class VerificationPackageError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'VerificationPackageError';
  }
}

function record(value: unknown): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new VerificationPackageError(
      502,
      'Verification package data is unavailable.',
    );
  }

  return value as Record<string, unknown>;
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
    throw new VerificationPackageError(502, message);
  }

  return value;
}

function text(
  value: unknown,
  message: string,
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new VerificationPackageError(502, message);
  }

  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0
    ? value
    : null;
}

function readableMode(value: string): string {
  if (value === 'external_review') {
    return 'External review';
  }

  if (value === 'attestation') {
    return 'Attestation';
  }

  if (value === 'acknowledgement') {
    return 'Acknowledgement';
  }

  return value.replaceAll('_', ' ');
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Johannesburg',
  }).format(date);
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
  submissionReference: string;
  submissionVersion: number;
  submissionStatus: string;
}> {
  const client = supabaseForUser(accessToken);

  const { data, error } = await client.rpc(
    'verification_hub_workspace',
    {
      p_operation: 'submission.get',
      p_input: {
        id: submissionId,
      },
    },
  );

  if (error) {
    const status =
      error.code === 'PT401'
        ? 401
        : error.code === 'PT403' || error.code === '42501'
          ? 403
          : error.code === 'PT404'
            ? 404
            : 502;

    throw new VerificationPackageError(
      status,
      error.code?.startsWith('PT')
        ? error.message
        : 'The verification package is temporarily unavailable.',
    );
  }

  const detail = record(data);
  const submission = record(detail.submission);

  const submissionVersion = positiveInteger(
    submission.current_version,
    'Verification package version is unavailable.',
  );

  const submissionStatus = text(
    submission.status,
    'Verification package status is unavailable.',
  );

  if (submissionStatus === 'draft') {
    throw new VerificationPackageError(
      409,
      'Submit this verification request before compiling its package.',
    );
  }

  return {
    submissionReference: text(
      submission.submission_reference,
      'Verification reference is unavailable.',
    ),
    submissionVersion,
    submissionStatus,
  };
}

async function existingArtifact(
  submissionId: number,
  version: number,
): Promise<VerificationPackageArtifact | null> {
  const { data, error } = await database
    .from('verification_package_document')
    .select(
      [
        'verification_package_document_id',
        'file_name',
        'generated_at',
        'submission_version',
      ].join(','),
    )
    .eq('verification_submission_id', submissionId)
    .eq('submission_version', version)
    .eq('package_document_type', OWNER_PACKAGE_TYPE)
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

  return {
    verification_package_document_id: positiveInteger(
      data.verification_package_document_id,
      'Verification package record is invalid.',
    ),
    file_name: text(
      data.file_name,
      'Verification package file name is invalid.',
    ),
    generated_at: text(
      data.generated_at,
      'Verification package timestamp is invalid.',
    ),
    submission_version: positiveInteger(
      data.submission_version,
      'Verification package version is invalid.',
    ),
  };
}

async function loadPackageData(
  submissionId: number,
  version: number,
): Promise<OwnerPackageData> {
  const { data: submission, error: submissionError } =
    await database
      .from('verification_submission')
      .select(
        [
          'business_id',
          'verification_scheme_id',
          'submission_reference',
          'submitted_at',
        ].join(','),
      )
      .eq('verification_submission_id', submissionId)
      .single();

  if (submissionError || !submission) {
    throw new VerificationPackageError(
      404,
      'Verification submission not found.',
    );
  }

  const businessId = positiveInteger(
    submission.business_id,
    'Verification business is unavailable.',
  );

  const schemeId = positiveInteger(
    submission.verification_scheme_id,
    'Verification route is unavailable.',
  );

  const { data: business, error: businessError } =
    await database
      .from('business')
      .select('business_name, registration_number')
      .eq('business_id', businessId)
      .single();

  if (businessError || !business) {
    throw new VerificationPackageError(
      502,
      'Business details are unavailable for this package.',
    );
  }

  const { data: scheme, error: schemeError } =
    await database
      .from('verification_scheme')
      .select(
        [
          'scheme_name',
          'authority_name',
          'verification_mode',
        ].join(','),
      )
      .eq('verification_scheme_id', schemeId)
      .single();

  if (schemeError || !scheme) {
    throw new VerificationPackageError(
      502,
      'Verification route details are unavailable.',
    );
  }

  const { data: versionRecord, error: versionError } =
    await database
      .from('verification_submission_version')
      .select('declaration, created_at')
      .eq('verification_submission_id', submissionId)
      .eq('version_number', version)
      .single();

  if (versionError || !versionRecord) {
    throw new VerificationPackageError(
      404,
      'The submitted verification version was not found.',
    );
  }

  const { data: evidence, error: evidenceError } =
    await database
      .from('verification_submission_evidence')
      .select(
        [
          'document_id',
          'requirement_id',
          'file_name',
          'file_type',
          'document_version_number',
          'uploaded_at',
        ].join(','),
      )
      .eq('verification_submission_id', submissionId)
      .eq('submission_version', version)
      .order('requirement_id', { ascending: true })
      .order('file_name', { ascending: true });

  if (evidenceError) {
    throw new VerificationPackageError(
      502,
      'The frozen evidence manifest could not be read.',
    );
  }

  const evidenceRows = evidence ?? [];

  const requirementIds = [
    ...new Set(
      evidenceRows.map((item: any) =>
        positiveInteger(
          item.requirement_id,
          'Evidence requirement is invalid.',
        ),
      ),
    ),
  ];

  const titlesByRequirement = new Map<number, string>();

  if (requirementIds.length > 0) {
    const { data: requirements, error: requirementsError } =
      await database
        .from('compliance_requirement')
        .select('requirement_id, requirement_title')
        .in('requirement_id', requirementIds);

    if (requirementsError) {
      throw new VerificationPackageError(
        502,
        'Evidence requirement details are unavailable.',
      );
    }

    for (const requirement of requirements ?? []) {
      titlesByRequirement.set(
        positiveInteger(
          requirement.requirement_id,
          'Evidence requirement is invalid.',
        ),
        text(
          requirement.requirement_title,
          'Evidence requirement title is invalid.',
        ),
      );
    }
  }

  return {
    businessId,
    businessName: text(
      business.business_name,
      'Business name is unavailable.',
    ),
    registrationNumber: optionalText(
      business.registration_number,
    ),
    submissionId,
    submissionReference: text(
      submission.submission_reference,
      'Verification reference is unavailable.',
    ),
    submissionVersion: version,
    submittedAt: text(
      versionRecord.created_at ?? submission.submitted_at,
      'Submission timestamp is unavailable.',
    ),
    declaration: text(
      versionRecord.declaration,
      'Owner declaration is unavailable.',
    ),
    schemeName: text(
      scheme.scheme_name,
      'Verification route name is unavailable.',
    ),
    authorityName: text(
      scheme.authority_name,
      'Authority name is unavailable.',
    ),
    verificationMode: text(
      scheme.verification_mode,
      'Verification route mode is unavailable.',
    ),
    evidence: evidenceRows.map((item: any) => {
      const requirementId = positiveInteger(
        item.requirement_id,
        'Evidence requirement is invalid.',
      );

      return {
        documentId: positiveInteger(
          item.document_id,
          'Evidence document is invalid.',
        ),
        requirementId,
        requirementTitle:
          titlesByRequirement.get(requirementId) ??
          `Requirement #${requirementId}`,
        fileName: text(
          item.file_name,
          'Evidence file name is invalid.',
        ),
        fileType: text(
          item.file_type,
          'Evidence file type is invalid.',
        ),
        documentVersion: positiveInteger(
          item.document_version_number,
          'Evidence document version is invalid.',
        ),
        uploadedAt: text(
          item.uploaded_at,
          'Evidence upload timestamp is invalid.',
        ),
      };
    }),
  };
}

function renderOwnerPackage(
  data: OwnerPackageData,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margin: 52,
      bufferPages: true,
      info: {
        Title: `${data.submissionReference} owner submission package`,
        Author: 'VISION-OS',
        Subject: 'Simulated verification package',
      },
    });

    const chunks: Buffer[] = [];

    document.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    document.on('error', reject);

    document.on('end', () => {
      resolve(Buffer.concat(chunks));
    });

    const bottom = () =>
      document.page.height - document.page.margins.bottom;

    function watermark() {
      document.save();
      document.opacity(0.055);
      document.fillColor('#5e6651');
      document.font('Helvetica-Bold');
      document.fontSize(25);
      document.rotate(-32, {
        origin: [
          document.page.width / 2,
          document.page.height / 2,
        ],
      });
      document.text(
        'VISION-OS SIMULATION',
        95,
        document.page.height / 2 - 8,
        {
          width: document.page.width - 190,
          align: 'center',
        },
      );
      document.restore();
    }

    function nextPage() {
      document.addPage();
      watermark();
    }

    function space(height: number) {
      if (document.y + height > bottom()) {
        nextPage();
      }
    }

    function label(value: string) {
      document
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#69705f')
        .text(value.toUpperCase(), {
          characterSpacing: 0.75,
        });
    }

    function value(valueText: string) {
      document
        .moveDown(0.12)
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#20231f')
        .text(valueText);
    }

    function section(
      heading: string,
      description?: string,
    ) {
      space(58);

      document
        .moveDown(0.8)
        .font('Helvetica-Bold')
        .fontSize(15)
        .fillColor('#2f352b')
        .text(heading);

      if (description) {
        document
          .moveDown(0.25)
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#566052')
          .text(description);
      }

      document.moveDown(0.55);
    }

    watermark();

    document
      .rect(0, 0, document.page.width, 18)
      .fill('#5e6651');

    document
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#263028')
      .text('VISION-OS', 52, 48);

    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#69705f')
      .text('OWNER SUBMISSION PACKAGE', 52, 72, {
        characterSpacing: 1.2,
      });

    document
  .font('Helvetica-Bold')
  .fontSize(19)
  .fillColor('#20231f')
  .text('Verification submission record', 52, 101);

document
  .font('Helvetica')
  .fontSize(10)
  .fillColor('#566052')
  .text(
    'A frozen record of the owner declaration and evidence attached to this VISION-OS simulated review submission.',
    52,
    134,
    {
      width: 330,
    },
  );

const sealX = 479;
const sealY = 110;

document
  .lineWidth(2)
  .strokeColor('#768063')
  .circle(sealX, sealY, 42)
  .stroke();

document
  .lineWidth(0.75)
  .strokeColor('#b8bcae')
  .circle(sealX, sealY, 34)
  .stroke();

document
  .font('Helvetica-Bold')
  .fontSize(7)
  .fillColor('#4d5741')
  .text('VISION-OS', sealX - 25, sealY - 13, {
    width: 50,
    align: 'center',
  });

document
  .font('Helvetica-Bold')
  .fontSize(6)
  .fillColor('#4d5741')
  .text('SIMULATED', sealX - 25, sealY - 2, {
    width: 50,
    align: 'center',
  });

document
  .font('Helvetica')
  .fontSize(5.5)
  .fillColor('#4d5741')
  .text('REVIEW RECORD', sealX - 25, sealY + 8, {
    width: 50,
    align: 'center',
  });

document
  .rect(52, 238, 491, 29)
  .fill('#eef0e9');

document
  .font('Helvetica-Bold')
  .fontSize(8)
  .fillColor('#4d5741')
  .text(
    'VISION-OS SIMULATION — NOT A REAL AUTHORITY CERTIFICATE',
    64,
    248,
    {
      width: 465,
      align: 'center',
      characterSpacing: 0.35,
    },
  );

document.y = 280;

    section('Package details');

    const details = [
      ['Submission reference', data.submissionReference],
      ['Submission version', `Version ${data.submissionVersion}`],
      ['Compiled on', formatDate(data.submittedAt)],
      ['Verification route', data.schemeName],
      ['Review organisation', data.authorityName],
      ['Review method', readableMode(data.verificationMode)],
    ];

    for (const [detailLabel, detailValue] of details) {
      space(33);
      label(detailLabel);
      value(detailValue);
      document.moveDown(0.36);
    }

    section(
      'Business record',
      'Details recorded for the owner who requested the simulated verification.',
    );

    space(72);
    label('Business name');
    value(data.businessName);
    document.moveDown(0.45);

    label('Registration number');
    value(data.registrationNumber ?? 'Not recorded');
    document.moveDown(0.35);

    section(
      'Owner declaration',
      'This declaration was frozen with this submission version.',
    );

    space(80);
    document
      .rect(52, document.y, 491, 1)
      .fill('#d5d8cc');

    document.moveDown(0.7);

    document
      .font('Helvetica-Oblique')
      .fontSize(10)
      .fillColor('#2f352b')
      .text(`“${data.declaration}”`, {
        width: 491,
        lineGap: 3,
      });

    document.moveDown(0.8);

    section(
      'Evidence manifest',
      data.evidence.length > 0
        ? `${data.evidence.length} frozen evidence item${data.evidence.length === 1 ? '' : 's'} attached to this package.`
        : 'No ready evidence files were available when this version was submitted.',
    );

    if (data.evidence.length === 0) {
      document
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#566052')
        .text(
          'The reviewer will see that this package was submitted without attached evidence.',
        );
    } else {
      for (
        let index = 0;
        index < data.evidence.length;
        index += 1
      ) {
        const evidence = data.evidence[index];

        space(91);

        document
          .rect(52, document.y, 491, 74)
          .fill('#f7f7f2');

        document
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#273129')
          .text(
            `${index + 1}. ${evidence.fileName}`,
            64,
            document.y + 11,
            {
              width: 460,
            },
          );

        document
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#566052')
          .text(
            `${evidence.requirementTitle} · ${evidence.fileType} · File version ${evidence.documentVersion}`,
            64,
            document.y + 7,
            {
              width: 460,
            },
          );

        document
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#566052')
          .text(
            `Uploaded ${formatDate(evidence.uploadedAt)} · Evidence record #${evidence.documentId}`,
            64,
            document.y + 7,
            {
              width: 460,
            },
          );

        document.y += 14;
      }
    }

    section(
      'Record limitation',
      'This explains exactly what this simulation record does and does not mean.',
    );

    document
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#566052')
      .text(
        'VISION-OS records the files attached to this simulated submission. It does not inspect, validate, approve, certify or independently verify the contents of those files. A reviewer decision, if one is later recorded, remains a VISION-OS simulation.',
        {
          width: 491,
          lineGap: 3,
        },
      );

    const pages = document.bufferedPageRange();

    for (let page = 0; page < pages.count; page += 1) {
      document.switchToPage(page);

      document
  .font('Helvetica')
  .fontSize(7.5)
  .fillColor('#69705f')
  .text(
    `VISION-OS simulated package · ${data.submissionReference} · Version ${data.submissionVersion}`,
    52,
    document.page.height -
      document.page.margins.bottom -
      10,
    {
      width: 375,
      lineBreak: false,
    },
  );

document
  .font('Helvetica')
  .fontSize(7.5)
  .fillColor('#69705f')
  .text(
    `Page ${page + 1} of ${pages.count}`,
    427,
    document.page.height -
      document.page.margins.bottom -
      10,
    {
      width: 116,
      align: 'right',
      lineBreak: false,
    },
  );
    }

    document.end();
  });
}

async function storePackage(
  data: OwnerPackageData,
  pdf: Buffer,
): Promise<VerificationPackageArtifact> {
  const fileName = packageFileName(
    data.submissionReference,
    data.submissionVersion,
  );

  const storagePath = packageStoragePath(
    data.businessId,
    data.submissionId,
    data.submissionVersion,
  );

  const hash = createHash('sha256')
    .update(pdf)
    .digest('hex');

  const { error: uploadError } = await database
    .storage
    .from(PACKAGE_BUCKET)
    .upload(storagePath, pdf, {
      contentType: PDF_TYPE,
      cacheControl: '0',
      upsert: false,
    });

  if (uploadError) {
    throw new VerificationPackageError(
      502,
      'The submission package PDF could not be stored.',
    );
  }

  const { data: packageRecord, error: packageError } =
    await database
      .from('verification_package_document')
      .insert({
        business_id: data.businessId,
        verification_submission_id: data.submissionId,
        submission_version: data.submissionVersion,
        package_document_type: OWNER_PACKAGE_TYPE,
        file_name: fileName,
        file_type: PDF_TYPE,
        storage_path: storagePath,
        content_sha256: hash,
        document_metadata: {
          evidence_count: data.evidence.length,
          source: 'vision-os-owner-package-compiler',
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

  if (packageError || !packageRecord) {
    await database
      .storage
      .from(PACKAGE_BUCKET)
      .remove([storagePath]);

    const existing = await existingArtifact(
      data.submissionId,
      data.submissionVersion,
    );

    if (existing) {
      return existing;
    }

    throw new VerificationPackageError(
      502,
      'The submission package record could not be saved.',
    );
  }

  await database
    .from('verification_submission_event')
    .insert({
      verification_submission_id: data.submissionId,
      submission_version: data.submissionVersion,
      event_type: 'package_compiled',
      event_summary:
        `VISION-OS compiled the owner submission package for version ${data.submissionVersion}.`,
      actor_user_id: null,
    });

  return {
    verification_package_document_id: positiveInteger(
      packageRecord.verification_package_document_id,
      'Verification package record is invalid.',
    ),
    file_name: text(
      packageRecord.file_name,
      'Verification package file name is invalid.',
    ),
    generated_at: text(
      packageRecord.generated_at,
      'Verification package timestamp is invalid.',
    ),
    submission_version: positiveInteger(
      packageRecord.submission_version,
      'Verification package version is invalid.',
    ),
  };
}

export async function compileOwnerSubmissionPackage(
  accessToken: string,
  submissionId: number,
): Promise<VerificationPackageArtifact> {
  const authorised = await authorizeOwner(
    accessToken,
    submissionId,
  );

  const existing = await existingArtifact(
    submissionId,
    authorised.submissionVersion,
  );

  if (existing) {
    return existing;
  }

  const data = await loadPackageData(
    submissionId,
    authorised.submissionVersion,
  );

  const pdf = await renderOwnerPackage(data);

  return storePackage(data, pdf);
}

export async function downloadOwnerSubmissionPackage(
  accessToken: string,
  submissionId: number,
): Promise<{
  artifact: VerificationPackageArtifact;
  bytes: Buffer;
}> {
  const authorised = await authorizeOwner(
    accessToken,
    submissionId,
  );

  const artifact = await existingArtifact(
    submissionId,
    authorised.submissionVersion,
  );

  if (!artifact) {
    throw new VerificationPackageError(
      404,
      'The submission package is still being prepared.',
    );
  }

  const { data: documentRecord, error: documentError } =
    await database
      .from('verification_package_document')
      .select('storage_path')
      .eq(
        'verification_package_document_id',
        artifact.verification_package_document_id,
      )
      .single();

  if (documentError || !documentRecord) {
    throw new VerificationPackageError(
      502,
      'The submission package record could not be read.',
    );
  }

  const { data, error } = await database
    .storage
    .from(PACKAGE_BUCKET)
    .download(text(
      documentRecord.storage_path,
      'The submission package storage path is invalid.',
    ));

  if (error || !data) {
    throw new VerificationPackageError(
      502,
      'The submission package download failed. Please try again.',
    );
  }

  return {
    artifact,
    bytes: Buffer.from(await data.arrayBuffer()),
  };
}