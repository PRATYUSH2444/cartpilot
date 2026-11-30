import { Router } from 'express';
import { authenticate, authorize } from '../../common/middleware/auth.js';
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

supportRouter.post('/', authenticate, supportRateLimiter, createSupportTicket);
supportRouter.get('/my-tickets', authenticate, getMySupportTickets);

// Master Admin Full CRUD Ticket & Query Management
supportRouter.get('/admin/tickets', authenticate, authorize('ADMIN'), adminListSupportTickets);
supportRouter.post('/admin/tickets', authenticate, authorize('ADMIN'), adminCreateSupportTicket);
supportRouter.patch('/admin/tickets/:id', authenticate, authorize('ADMIN'), adminUpdateSupportTicket);
supportRouter.delete('/admin/tickets/:id', authenticate, authorize('ADMIN'), adminDeleteSupportTicket);
