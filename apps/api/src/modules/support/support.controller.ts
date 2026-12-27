import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { supportService } from './support.service.js';

export async function createPublicSupportTicket(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, contact, orderNumber, message, website } = req.body as {
      name: string;
      contact: string;
      orderNumber?: string;
      message: string;
      website?: string;
    };

    // Silent honeypot drop for bots without saving or leaking info
    if (website && website.trim().length > 0) {
      res.status(200).json({
        success: true,
        data: {
          accepted: true,
          ticketId: 'TICK-RECEIVED',
          emailSentToCustomer: false,
          copy: {
            name: name.trim(),
            contact: contact.trim(),
            orderNumber: (orderNumber || '').trim(),
            message: message.trim(),
            createdAt: new Date().toISOString(),
          },
        },
      });
      return;
    }

    const cleanContact = contact.trim();
    const isEmail = cleanContact.includes('@');
    const cleanPhone = !isEmail ? cleanContact.replace(/[\s-]/g, '') : '';
    const normalizedPhone = !isEmail
      ? cleanPhone.startsWith('+')
        ? cleanPhone
        : cleanPhone.startsWith('91') && cleanPhone.length === 12
          ? `+${cleanPhone}`
          : `+91${cleanPhone}`
      : '';

    const result = await supportService.createTicket({
      senderRole: 'GUEST',
      name,
      email: isEmail ? cleanContact.toLowerCase() : undefined,
      phone: normalizedPhone || undefined,
      orderNumber: orderNumber?.trim() || undefined,
      allowPhoneOnly: true,
      topic: 'General Question',
      message,
    });

    res.status(201).json({
      success: true,
      data: {
        ticketId: result.ticketId,
        emailSentToCustomer: Boolean(isEmail && result.emailDelivered),
        copy: {
          name: name.trim(),
          contact: cleanContact,
          orderNumber: (orderNumber || '').trim(),
          message: message.trim(),
          createdAt: result.ticket.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createSupportTicket(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { topic, message, name, email, phone, priority } = req.body;
    const userId = req.user?.userId || req.user?.id;
    const userEmail = req.user?.email || email;
    const senderRole =
      req.user?.role === 'MERCHANT'
        ? 'MERCHANT'
        : req.user?.role === 'ADMIN'
          ? 'ADMIN'
          : 'CUSTOMER';

    const result = await supportService.createTicket({
      userId,
      senderRole,
      name: name || (req.user as any)?.name,
      email: userEmail,
      phone,
      topic,
      priority,
      message,
    });

    res.status(201).json({
      success: true,
      data: {
        ticketId: result.ticketId,
        emailDelivered: result.emailDelivered,
        message: result.message,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMySupportTickets(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user?.userId || req.user?.id;
    if (!userId) {
      res.json({ success: true, data: [] });
      return;
    }
    const tickets = await supportService.getTicketsByUserId(userId);
    res.json({ success: true, data: tickets });
  } catch (error) {
    next(error);
  }
}

export async function adminListSupportTickets(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { status, topic, senderRole, priority, search, limit } = req.query;
    const result = await supportService.listAllTickets({
      status: status as string | undefined,
      topic: topic as string | undefined,
      senderRole: senderRole as string | undefined,
      priority: priority as string | undefined,
      search: search as string | undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function adminCreateSupportTicket(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { topic, message, name, email, phone, senderRole, priority } = req.body;
    const result = await supportService.createTicket({
      senderRole: senderRole || 'CUSTOMER',
      name,
      email,
      phone,
      topic,
      priority,
      message,
    });
    res.status(201).json({ success: true, data: result.ticket });
  } catch (error) {
    next(error);
  }
}

export async function adminUpdateSupportTicket(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    const { status, priority, topic, adminReply, sendEmail } = req.body;
    const result = await supportService.updateTicketByAdmin(id, {
      status,
      priority,
      topic,
      adminReply,
      sendEmail: Boolean(sendEmail),
      adminEmail: req.user?.email,
      adminId: req.user?.userId || req.user?.id,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function adminDeleteSupportTicket(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    const result = await supportService.deleteTicketByAdmin(id, req.user?.userId || req.user?.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
