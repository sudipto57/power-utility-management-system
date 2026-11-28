// /api/support  - the Support form on the first page
//   POST /           -> public (anybody, no login, no email code), at most 5 an hour per visitor
//   everything else  -> admin only (the admin "Support" page)
import { Router } from 'express';
import {
  createTicket,
  getTicket,
  getTicketAttachment,
  listTickets,
  updateTicket,
} from '../controllers/support.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { rateLimit } from '../middleware/security.js';

const router = Router();

router.post('/', rateLimit({ max: 5, minutes: 60 }), createTicket); // at most 5 problems an hour per visitor

router.get('/', requireAuth, requireRole('admin'), listTickets);
router.get('/:id', requireAuth, requireRole('admin'), getTicket);
router.get('/:id/attachment', requireAuth, requireRole('admin'), getTicketAttachment);
router.put('/:id', requireAuth, requireRole('admin'), updateTicket);

export default router;
