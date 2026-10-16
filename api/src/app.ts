import express from 'express';

import { authRouter } from './routes/auth.routes.js';
import { auditRouter } from './routes/audit.routes.js';
import { businessRouter } from './routes/business.routes.js';
import { calendarRouter } from './routes/calendar.routes.js';
import { complianceRouter } from './routes/compliance.routes.js';
import { complianceChecksRouter } from './routes/complianceChecks.routes.js';
import { complianceCompletionRouter } from './routes/complianceCompletion.routes.js';
import { complianceIntelligenceRouter } from './routes/complianceIntelligence.routes.js';
import { correctiveActionsRouter } from './routes/correctiveActions.routes.js';
import { crmRouter } from './routes/crm.routes.js';
import { crmDocumentsRouter } from './routes/crmDocuments.routes.js';
import { employeesRouter } from './routes/employees.routes.js';
import { employeePayslipsRouter } from './routes/employeePayslips.routes.js';
import { financeRouter } from './routes/finance.routes.js';
import { invitationsRouter } from './routes/invitations.routes.js';
import { nerveRouter } from './routes/nerve.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { projectsRouter } from './routes/projects.routes.js';
import { reportsRouter } from './routes/reports.routes.js';
import { settingsRouter } from './routes/settings.routes.js';
import { teamWorkRouter } from './routes/teamWork.routes.js';

import {
  verificationCorrectiveEvidenceRouter,
} from './routes/verificationCorrectiveEvidence.routes.js';

import {
  verificationCorrectiveRouter,
} from './routes/verificationCorrective.routes.js';

import {
  verificationHubRouter,
} from './routes/verificationHub.routes.js';

import {
  verificationPackagesRouter,
} from './routes/verificationPackages.routes.js';

import {
  verificationReviewerRouter,
} from './routes/verificationReviewer.routes.js';

const app = express();

app.disable('x-powered-by');

app.use(
  express.json({
    limit: '1mb',
  }),
);

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'VISION-OS API',
  });
});

app.use('/api/auth', authRouter);
app.use('/api/businesses', businessRouter);
app.use('/api/compliance', complianceChecksRouter);
app.use('/api/compliance', complianceRouter);
app.use('/api/corrective-actions', correctiveActionsRouter);
app.use('/api/audit', auditRouter);
app.use('/api/compliance-workspace', complianceCompletionRouter);
app.use('/api/verification-hub', verificationHubRouter);
app.use('/api/verification-hub', verificationCorrectiveRouter);
app.use('/api/verification-hub', verificationCorrectiveEvidenceRouter);
app.use('/api/verification-packages', verificationPackagesRouter);
app.use('/api/verification-reviewer', verificationReviewerRouter);
app.use('/api/project-workspace', projectsRouter);
app.use('/api/team-work', teamWorkRouter);
app.use('/api/crm', crmRouter);
app.use('/api/crm', crmDocumentsRouter);
app.use('/api/employees', employeesRouter);
app.use('/api/employee-payslips', employeePayslipsRouter);
app.use('/api/finance', financeRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/nerve', nerveRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/compliance-intelligence', complianceIntelligenceRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/invitations', invitationsRouter);

export default app;