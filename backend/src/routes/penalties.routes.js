// /api/penalties  (admin only) - the Penalty page
import { Router } from 'express';
import { checkPenalties, getPenalties, updatePenaltySettings } from '../controllers/penalties.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get('/', getPenalties);
router.put('/settings', updatePenaltySettings);
router.post('/check', checkPenalties); // add the penalties that are due + send the emails
export default router;
