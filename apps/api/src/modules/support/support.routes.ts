import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../common/middleware/auth.js';
import { validateBody } from '../../common/middleware/validate.js';
import { supportRateLimiter } from '../../common/middleware/rate-limiter.js';
import {
  createSupportTicket,
  getMySupportTickets,
  adminListSupportTickets,
  adminCreateSupportTicket,
  adminUpdateSupportTicket,
  adminDeleteSupportTicket,
} from './support.controller.js';

export const supportRouter = Router();

const CreateSupportTicketSchema = z.object({
  topic: z.string().trim().min(2).max(120),
  message: z.string().trim().min(1).max(1000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().max(25).optional(),
});

supportRouter.post(
  '/',
  authenticate,
  supportRateLimiter,
  validateBody(CreateSupportTicketSchema),
  createSupportTicket
);
supportRouter.get('/my-tickets', authenticate, getMySupportTickets);

// Master Admin Full CRUD Ticket & Query Management
supportRouter.get('/admin/tickets', authenticate, authorize('ADMIN'), adminListSupportTickets);
supportRouter.post('/admin/tickets', authenticate, authorize('ADMIN'), adminCreateSupportTicket);
supportRouter.patch(
  '/admin/tickets/:id',
  authenticate,
  authorize('ADMIN'),
  adminUpdateSupportTicket
);
supportRouter.delete(
  '/admin/tickets/:id',
  authenticate,
  authorize('ADMIN'),
  adminDeleteSupportTicket
);
