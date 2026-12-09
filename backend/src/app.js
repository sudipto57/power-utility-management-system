// Creates the Express app and plugs in every route.
import express from 'express';
import cors from 'cors';
import env from './config/env.js';
import { query } from './config/db.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { securityHeaders } from './middleware/security.js';
import authRoutes from './routes/auth.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import customerRoutes from './routes/customers.routes.js';
import connectionRoutes from './routes/connections.routes.js';
import readingRoutes from './routes/readings.routes.js';
import billRoutes from './routes/bills.routes.js';
import requestRoutes from './routes/requests.routes.js';
import reportRoutes from './routes/reports.routes.js';
import myRoutes from './routes/my.routes.js';
import tariffRoutes from './routes/tariffs.routes.js';
import adminRoutes from './routes/adminRoutes.js';
import changeRequestRoutes from './routes/changeRequests.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import activityRoutes from './routes/activity.routes.js';
import outageRoutes from './routes/outages.routes.js';
import supportRoutes from './routes/support.routes.js';
import penaltyRoutes from './routes/penalties.routes.js';
import { saveAfterChanges } from './utils/saveCustomersToSql.js';

const app = express();

// Render (and most hosts) put one proxy in front of the server.
// This lets req.ip be the visitor's real address (used by the rate limits).
app.set('trust proxy', 1);
app.disable('x-powered-by'); // don't tell attackers we use Express
app.use(securityHeaders);

// Allow the React app (and tools like Postman, which send no Origin) to call the API
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.clientUrls.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
  })
);
// The Support form may carry one picture or PDF (up to 2 MB, sent as base64 text), so it gets a bigger limit
app.use('/api/support', express.json({ limit: '3mb' }));
// Profile pictures arrive as text (a small JPEG of about 30-80 KB), so they get a bigger limit too
app.use(['/api/my/photo', '/api/customers/:id/photo'], express.json({ limit: '600kb' }));
app.use(express.json({ limit: '100kb' }));

// Small request logger:  GET /api/customers 200 12ms
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});

// Health check: open http://localhost:5000/api/health in the browser
app.get('/api/health', async (req, res) => {
  const { rows } = await query('SELECT NOW() AS database_time');
  res.json({ data: { status: 'ok', app: 'Sparkility API', database_time: rows[0].database_time } });
});

// After a sign-up, or any change to customers, logins or meters, copy the new customers
// into database/private/website_customers.sql, private and never in GitHub (see utils/saveCustomersToSql.js)
app.use(
  [
    '/api/auth/signup',
    '/api/auth/confirm-email',
    '/api/auth/reset-password',
    '/api/customers',
    '/api/connections',
    '/api/change-requests',
    '/api/my/profile',
  ],
  saveAfterChanges
);

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/connections', connectionRoutes);
app.use('/api/readings', readingRoutes);
app.use('/api/bills', billRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/change-requests', changeRequestRoutes); // profile change requests (admin)
app.use('/api/reports', reportRoutes);
app.use('/api/my', myRoutes);
app.use('/api/tariffs', tariffRoutes); // public bill estimator
app.use('/api/feedback', feedbackRoutes); // public feedback form (emailed to the team)
app.use('/api/activity', activityRoutes); // activity log (admin)
app.use('/api/outages', outageRoutes); // planned power cuts (news strip + admin page)
app.use('/api/support', supportRoutes); // Support form (public) + the admin Support page
app.use('/api/penalties', penaltyRoutes); // penalty rate, penalised bills, red zone (admin)

app.use(notFound);
app.use(errorHandler);

export default app;
