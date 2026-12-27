import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../common/middleware/auth.js';
import { validateBody } from '../../common/middleware/validate.js';
import { createRateLimiter, supportRateLimiter } from '../../common/middleware/rate-limiter.js';
import {
  createPublicSupportTicket,
  createSupportTicket,
  getMySupportTickets,
  adminListSupportTickets,
  adminCreateSupportTicket,
  adminUpdateSupportTicket,
  adminDeleteSupportTicket,
} from './support.controller.js';

export const supportRouter = Router();

const PUBLIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PUBLIC_PHONE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{9}$/;

const publicSupportRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `public-support:${req.ip || 'anon'}`,
  message: 'Too many support requests from this network. Please wait a few minutes.',
  errorCode: 'PUBLIC_SUPPORT_RATE_LIMITED',
});

const PublicSupportTicketSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  contact: z
    .string()
    .trim()
    .refine(
      (val) => PUBLIC_EMAIL_RE.test(val) || PUBLIC_PHONE_RE.test(val.replace(/[\s-]/g, '')),
      'Enter a valid 10-digit Indian mobile number or email address'
    ),
  orderNumber: z.string().trim().max(40).optional(),
  message: z.string().trim().min(5, 'Please describe how we can help').max(1000),
  website: z.string().max(200).optional(),
});

const CreateSupportTicketSchema = z.object({
  topic: z.string().trim().min(2).max(120),
  message: z.string().trim().min(1).max(1000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().max(25).optional(),
});

supportRouter.post(
  '/public',
  publicSupportRateLimiter,
  validateBody(PublicSupportTicketSchema),
  createPublicSupportTicket
);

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
