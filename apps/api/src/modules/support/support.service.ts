import mongoose from 'mongoose';
import {
  SupportTicketModel,
  SupportTopic,
  SupportStatus,
  SupportPriority,
  SupportSenderRole,
  ISupportTicket,
} from './support-ticket.model.js';
import { httpsEmailService } from './https-email.service.js';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error.js';
import { logger } from '../../common/logging/logger.js';
import { UserModel } from '../users/user.model.js';
import { auditService } from '../audit/audit.service.js';

export interface CreateTicketDTO {
  userId?: string;
  senderRole?: SupportSenderRole;
  name?: string;
  email?: string;
  phone?: string;
  orderNumber?: string;
  allowPhoneOnly?: boolean;
  topic: string;
  priority?: SupportPriority;
  message: string;
}

const VALID_TOPICS: SupportTopic[] = [
  'Order & Delivery',
  'Payment & Wallet',
  'Item Quality',
  'General Question',
  'Rating & Feedback',
];

export class SupportService {
  /**
   * Cleans and normalizes incoming topic (e.g., strips emojis like '📦 Order & Delivery')
   */
  normalizeTopic(rawTopic: string): SupportTopic {
    if (!rawTopic || typeof rawTopic !== 'string') {
      throw new BadRequestError('Topic is required');
    }
    const cleanTopic = rawTopic.replace(/[^\w\s&]/gi, '').trim();
    const matched = VALID_TOPICS.find(
      (vt) => vt.toLowerCase() === cleanTopic.toLowerCase() || rawTopic.includes(vt)
    );
    if (!matched) {
      throw new BadRequestError(`Invalid topic. Supported topics: ${VALID_TOPICS.join(', ')}`);
    }
    return matched;
  }

  /**
   * Basic HTML sanitization to prevent XSS in email and ticket bodies
   */
  sanitizeMessage(msg: string): string {
    if (!msg || typeof msg !== 'string') return '';
    return msg
      .trim()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Generates a clean human-readable support ticket ID (e.g. TICK-M1A2B-7F49)
   */
  private generateTicketId(): string {
    const timeSegment = Date.now().toString(36).toUpperCase();
    const randomSegment = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `TICK-${timeSegment}-${randomSegment}`;
  }

  async createTicket(dto: CreateTicketDTO): Promise<{
    ticket: ISupportTicket;
    ticketId: string;
    emailDelivered: boolean;
    message: string;
  }> {
    // 1. Validate & normalize inputs
    const topic = this.normalizeTopic(dto.topic);
    const rawMessage = (dto.message || '').trim();

    if (!rawMessage || rawMessage.length < 1) {
      throw new BadRequestError('Inquiry message is required');
    }
    if (rawMessage.length > 1000) {
      throw new BadRequestError('Inquiry message cannot exceed 1000 characters');
    }

    const sanitizedMessage = this.sanitizeMessage(rawMessage);

    // 2. Resolve user contact details & senderRole
    let resolvedName = (dto.name || '').trim();
    let resolvedEmail = (dto.email || '').trim().toLowerCase();
    let resolvedPhone = (dto.phone || '').trim();
    let resolvedUserId: mongoose.Types.ObjectId | undefined;
    let resolvedRole: SupportSenderRole = dto.senderRole || 'CUSTOMER';

    if (dto.userId) {
      try {
        if (mongoose.Types.ObjectId.isValid(dto.userId)) {
          resolvedUserId = new mongoose.Types.ObjectId(dto.userId);
          const dbUser = await UserModel.findById(resolvedUserId);
          if (dbUser) {
            resolvedName = resolvedName || dbUser.name || 'Shopper';
            resolvedEmail = resolvedEmail || dbUser.email || '';
            resolvedPhone = resolvedPhone || dbUser.phone || '';
            if (!dto.senderRole && (dbUser.role === 'MERCHANT' || dbUser.role === 'ADMIN')) {
              resolvedRole = dbUser.role;
            }
          }
        }
      } catch (err) {
        logger.warn({ err }, 'Could not resolve user details for support ticket');
      }
    }

    const sanitizedOrderNumber = dto.orderNumber
      ? this.sanitizeMessage(dto.orderNumber).slice(0, 40)
      : '';
    const messageWithOrder = sanitizedOrderNumber
      ? `[Order: ${sanitizedOrderNumber}] ${sanitizedMessage}`
      : sanitizedMessage;

    if (rawMessage.startsWith('[Merchant:')) {
      resolvedRole = 'MERCHANT';
    }

    if (dto.allowPhoneOnly || resolvedRole === 'GUEST') {
      if (!resolvedEmail && !resolvedPhone) {
        throw new BadRequestError('Mobile number or email address is required');
      }
    } else if (!resolvedEmail) {
      throw new BadRequestError('Customer email address is required');
    }
    if (!resolvedName) {
      resolvedName = 'Valued Customer';
    }

    // 3. SAVE FIRST in MongoDB (never lose a customer/merchant inquiry)
    const ticketId = this.generateTicketId();
    const ticket = await SupportTicketModel.create({
      ticketId,
      userId: resolvedUserId,
      senderRole: resolvedRole,
      name: resolvedName,
      ...(resolvedEmail ? { email: resolvedEmail } : {}),
      phone: resolvedPhone,
      ...(sanitizedOrderNumber ? { orderNumber: sanitizedOrderNumber } : {}),
      topic,
      priority: dto.priority || 'MEDIUM',
      message: messageWithOrder,
      status: 'OPEN',
      emailDelivered: false,
    });

    logger.info(
      { ticketId, topic, hasEmail: Boolean(resolvedEmail) },
      'Support ticket created and saved to database'
    );

    // 4. Dispatch Email to Admin via HTTPS API (Render free-tier safe, no SMTP)
    let emailDelivered = false;
    try {
      const emailResult = await httpsEmailService.sendSupportNotification({
        ticketId,
        name: resolvedName,
        email: resolvedEmail || 'noreply-mobile@cartpilot.in',
        phone: resolvedPhone,
        topic,
        message: messageWithOrder,
        createdAt: ticket.createdAt,
      });

      if (emailResult.success) {
        ticket.status = 'EMAIL_SENT';
        ticket.emailDelivered = true;
        ticket.emailProvider = emailResult.provider;
        ticket.emailMessageId = emailResult.messageId;
        await ticket.save();
        emailDelivered = true;
      } else {
        ticket.status = 'EMAIL_FAILED';
        ticket.emailDelivered = false;
        ticket.emailProvider = emailResult.provider;
        ticket.emailError = emailResult.error;
        await ticket.save();
        logger.warn(
          { ticketId, provider: emailResult.provider, error: emailResult.error },
          'Support ticket email notification was not delivered; ticket preserved in database'
        );
      }

      // Only send confirmation email if the visitor actually provided a valid email address
      if (resolvedEmail && resolvedEmail.includes('@')) {
        httpsEmailService
          .sendCustomerConfirmation({
            ticketId,
            name: resolvedName,
            email: resolvedEmail,
            phone: resolvedPhone,
            topic,
            message: messageWithOrder,
            createdAt: ticket.createdAt,
          })
          .catch((cErr) => {
            logger.warn({ cErr, ticketId }, 'Could not dispatch customer ticket confirmation');
          });
      }
    } catch (sendErr: any) {
      ticket.status = 'EMAIL_FAILED';
      ticket.emailDelivered = false;
      ticket.emailError = sendErr?.message || 'Unexpected email delivery exception';
      await ticket.save();
      logger.error({ sendErr, ticketId }, 'Unhandled exception sending support notification email');
    }

    return {
      ticket,
      ticketId,
      emailDelivered,
      message:
        'Your inquiry has been received. Our support team will get back to your email shortly.',
    };
  }

  async getTicketsByUserId(userId: string): Promise<ISupportTicket[]> {
    if (!mongoose.Types.ObjectId.isValid(userId)) return [];
    return SupportTicketModel.find({ userId: new mongoose.Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(20);
  }

  /**
   * Admin: List all support tickets with filtering and live category/status breakdown.
   */
  async listAllTickets(
    filters: {
      status?: string;
      topic?: string;
      senderRole?: string;
      priority?: string;
      search?: string;
      limit?: number;
    } = {}
  ): Promise<{
    tickets: ISupportTicket[];
    stats: {
      total: number;
      open: number;
      inProgress: number;
      resolved: number;
      closed: number;
      merchantCount: number;
      customerCount: number;
      byTopic: Record<string, number>;
    };
  }> {
    const query: Record<string, any> = {};
    if (filters.status && filters.status !== 'ALL') {
      if (filters.status === 'OPEN_ANY') {
        query.status = { $in: ['OPEN', 'EMAIL_SENT', 'EMAIL_FAILED'] };
      } else {
        query.status = filters.status;
      }
    }
    if (filters.topic && filters.topic !== 'ALL') {
      query.topic = filters.topic;
    }
    if (filters.senderRole && filters.senderRole !== 'ALL') {
      query.senderRole = filters.senderRole;
    }
    if (filters.priority && filters.priority !== 'ALL') {
      query.priority = filters.priority;
    }
    if (filters.search && filters.search.trim().length > 0) {
      const regex = new RegExp(filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ ticketId: regex }, { name: regex }, { email: regex }, { message: regex }];
    }

    const [tickets, allForStats] = await Promise.all([
      SupportTicketModel.find(query)
        .sort({ createdAt: -1 })
        .limit(Math.min(filters.limit || 100, 250)),
      SupportTicketModel.find({}).select('status topic senderRole').lean(),
    ]);

    const byTopic: Record<string, number> = {};
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    let closed = 0;
    let merchantCount = 0;
    let customerCount = 0;

    for (const t of allForStats) {
      if (t.status === 'OPEN' || t.status === 'EMAIL_SENT' || t.status === 'EMAIL_FAILED') open++;
      else if (t.status === 'IN_PROGRESS') inProgress++;
      else if (t.status === 'RESOLVED') resolved++;
      else if (t.status === 'CLOSED') closed++;

      if (t.senderRole === 'MERCHANT') merchantCount++;
      else customerCount++;

      byTopic[t.topic] = (byTopic[t.topic] || 0) + 1;
    }

    return {
      tickets,
      stats: {
        total: allForStats.length,
        open,
        inProgress,
        resolved,
        closed,
        merchantCount,
        customerCount,
        byTopic,
      },
    };
  }

  /**
   * Admin: Update ticket status, priority, category, or dispatch official reply email.
   */
  async updateTicketByAdmin(
    idOrTicketId: string,
    updates: {
      status?: SupportStatus;
      priority?: SupportPriority;
      topic?: SupportTopic;
      adminReply?: string;
      sendEmail?: boolean;
      adminEmail?: string;
      adminId?: string;
    }
  ): Promise<{ ticket: ISupportTicket; replyEmailSent: boolean; replyEmailError?: string }> {
    const filter = mongoose.Types.ObjectId.isValid(idOrTicketId)
      ? { _id: new mongoose.Types.ObjectId(idOrTicketId) }
      : { ticketId: idOrTicketId };

    const ticket = await SupportTicketModel.findOne(filter);
    if (!ticket) {
      throw new NotFoundError('Support ticket not found');
    }

    if (updates.status) {
      ticket.status = updates.status;
      if (updates.status === 'RESOLVED' || updates.status === 'CLOSED') {
        ticket.resolvedAt = new Date();
        ticket.resolvedBy = updates.adminEmail || 'admin@cartpilot.com';
      }
    }
    if (updates.priority) {
      ticket.priority = updates.priority;
    }
    if (updates.topic) {
      ticket.topic = this.normalizeTopic(updates.topic);
    }
    if (typeof updates.adminReply === 'string') {
      ticket.adminReply = this.sanitizeMessage(updates.adminReply);
    }

    await ticket.save();

    let replyEmailSent = false;
    let replyEmailError: string | undefined;

    if (
      updates.sendEmail &&
      ticket.email &&
      ticket.adminReply &&
      ticket.adminReply.trim().length > 0
    ) {
      const emailRes = await httpsEmailService.sendTicketResolutionEmail({
        ticketId: ticket.ticketId,
        name: ticket.name,
        email: ticket.email,
        topic: ticket.topic,
        status: ticket.status,
        adminReply: ticket.adminReply,
      });
      replyEmailSent = emailRes.success;
      replyEmailError = emailRes.error;
    }

    try {
      await auditService.recordEvent({
        eventType: 'SUPPORT_TICKET_UPDATED',
        actorId: updates.adminId || 'ADMIN',
        actorRole: 'ADMIN',
        resourceType: 'SUPPORT_TICKET',
        resourceId: ticket.ticketId,
        payload: {
          status: ticket.status,
          priority: ticket.priority,
          replyEmailSent,
        },
      });
    } catch {
      // Non-blocking audit log
    }

    return { ticket, replyEmailSent, replyEmailError };
  }

  /**
   * Admin: Delete a support ticket permanently.
   */
  async deleteTicketByAdmin(
    idOrTicketId: string,
    adminId?: string
  ): Promise<{ deleted: boolean; ticketId: string }> {
    const filter = mongoose.Types.ObjectId.isValid(idOrTicketId)
      ? { _id: new mongoose.Types.ObjectId(idOrTicketId) }
      : { ticketId: idOrTicketId };

    const deleted = await SupportTicketModel.findOneAndDelete(filter);
    if (!deleted) {
      throw new NotFoundError('Support ticket not found');
    }

    try {
      await auditService.recordEvent({
        eventType: 'SUPPORT_TICKET_DELETED',
        actorId: adminId || 'ADMIN',
        actorRole: 'ADMIN',
        resourceType: 'SUPPORT_TICKET',
        resourceId: deleted.ticketId,
        payload: { email: deleted.email, topic: deleted.topic },
      });
    } catch {
      // Non-blocking audit log
    }

    return { deleted: true, ticketId: deleted.ticketId };
  }
}

export const supportService = new SupportService();
