import express from 'express';
import { authRouter } from './routes/auth.routes.js';
import { businessRouter } from './routes/business.routes.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'VISION-OS API',
  });
});

app.use('/api/auth', authRouter);
app.use('/api/businesses', businessRouter);

export default app;