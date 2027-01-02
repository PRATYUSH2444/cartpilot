import { logger } from '../../common/logging/logger.js';
import { escapeHtml } from '../../integrations/email/email-adapter.js';
import { env } from '../../config/env.config.js';
import { dispatchViaHttpsCarriers } from '../../integrations/email/email-adapter.js';

export interface SendSupportEmailParams {
  ticketId: string;
  name: string;
  email: string;
  phone?: string;
  topic: string;
  message: string;
  createdAt: Date;
}

export interface EmailDispatchResult {
  success: boolean;
  provider: 'brevo' | 'resend' | 'webhook' | 'unconfigured' | 'failed';
  messageId?: string;
  error?: string;
}

const escHtml = (val?: string): string =>
  String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export class HttpsEmailService {
  /**
   * Dispatches support notification email to the configured admin email strictly via HTTPS carriers.
   * Never redirects to a different address and never uses blocked SMTP ports.
   */
  async sendSupportNotification(params: SendSupportEmailParams): Promise<EmailDispatchResult> {
    const sanitizeStr = (s?: string) => (s ? s.replace(/^['"]|['"]$/g, '').trim() : '');
    const adminToEmail = sanitizeStr(env.SUPPORT_TO_EMAIL) || 'support@cartpilot.in';
    const fromEmail =
      sanitizeStr(env.SUPPORT_FROM_EMAIL) ||
      sanitizeStr(env.RESEND_FROM_EMAIL) ||
      'SMARTCART Support <onboarding@resend.dev>';
    const subject = `[SMARTCART Support: ${params.topic}] Ticket #${params.ticketId} from ${params.name}`;
    const html = this.buildSupportEmailHtml(params);

    const res = await dispatchViaHttpsCarriers({
      to: adminToEmail,
      replyTo: params.email,
      subject,
      html,
      senderName: 'SMARTCART Support Desk',
      fromEmailOverride: fromEmail,
    });

    if (!res.success) {
      logger.warn(
        {
          ticketId: params.ticketId,
          intendedTo: adminToEmail,
          provider: res.provider,
          error: res.error,
        },
        'Support notification could not be delivered to exact admin email'
      );
    }

    return {
      success: res.success,
      provider: res.provider,
      messageId: res.messageId,
      error: res.error,
    };
  }

  private buildSupportEmailHtml(params: SendSupportEmailParams): string {
    const replyMailto = `mailto:${escHtml(params.email)}?subject=${encodeURIComponent(
      `Re: [SMARTCART Support: ${params.topic}] Ticket #${params.ticketId}`
    )}`;

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>New Support Ticket</title>
      </head>
      <body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
        <div style="max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          
          <!-- Header -->
          <div style="background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 28px 32px; color: #ffffff;">
            <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #a7f3d0; margin-bottom: 6px;">
              SMARTCART Customer Help Desk
            </div>
            <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: #ffffff;">
              New Support Inquiry: ${escHtml(params.topic)}
            </h1>
            <div style="margin-top: 10px; display: inline-block; background: rgba(255, 255, 255, 0.2); padding: 4px 12px; border-radius: 20px; font-size: 13px; font-weight: 600;">
              Ticket ID: #${escHtml(params.ticketId)}
            </div>
          </div>

          <!-- Body Container -->
          <div style="padding: 32px;">
            
            <!-- Customer Details Card -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 12px;">
                Customer Profile
              </div>
              <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
                <tr>
                  <td style="padding: 4px 0; color: #64748b; width: 100px;">Name:</td>
                  <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${escHtml(params.name)}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; color: #64748b;">Email:</td>
                  <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">
                    <a href="mailto:${escHtml(params.email)}" style="color: #059669; text-decoration: none;">${escHtml(params.email)}</a>
                  </td>
                </tr>
                ${
                  params.phone
                    ? `<tr>
                        <td style="padding: 4px 0; color: #64748b;">Phone:</td>
                        <td style="padding: 4px 0; font-weight: 600; color: #0f172a;">${escHtml(params.phone)}</td>
                      </tr>`
                    : ''
                }
                <tr>
                  <td style="padding: 4px 0; color: #64748b;">Submitted:</td>
                  <td style="padding: 4px 0; color: #0f172a;">${params.createdAt.toLocaleString()}</td>
                </tr>
              </table>
            </div>

            <!-- Inquiry Message -->
            <div style="margin-bottom: 28px;">
              <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 8px;">
                Customer Inquiry / Question
              </div>
              <div style="background: #ffffff; border: 1px solid #cbd5e1; border-left: 4px solid #059669; border-radius: 8px; padding: 16px 20px; font-size: 15px; line-height: 1.6; color: #1e293b; white-space: pre-wrap;">${params.message}</div>
            </div>

            <!-- Reply Button -->
            <div style="text-align: center; margin-top: 32px; padding-top: 24px; border-top: 1px solid #e2e8f0;">
              <a href="${replyMailto}" style="display: inline-block; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 28px; border-radius: 10px; box-shadow: 0 2px 4px rgba(5, 150, 105, 0.2);">
                ✉️ Reply Directly to Customer
              </a>
              <div style="margin-top: 10px; font-size: 12px; color: #64748b;">
                (Or hit "Reply" in your email client &mdash; Reply-To is configured to ${params.email})
              </div>
            </div>

          </div>

          <!-- Footer -->
          <div style="background: #f1f5f9; padding: 16px 32px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;">
            SMARTCART Agentic Commerce &bull; Pure Vegetarian Fresh Groceries &bull; Automated Support Router
          </div>

        </div>
      </body>
      </html>
    `;
  }

  /**
   * Dispatches receipt confirmation email to the customer who submitted the ticket.
   */
  async sendCustomerConfirmation(params: SendSupportEmailParams): Promise<EmailDispatchResult> {
    if (!params.email || !params.email.includes('@')) {
      return { success: false, provider: 'failed', error: 'Invalid recipient email' };
    }

    const fromEmail =
      env.SUPPORT_FROM_EMAIL ||
      env.RESEND_FROM_EMAIL ||
      'SMARTCART Support <onboarding@resend.dev>';
    const subject = `[SMARTCART] Ticket #${params.ticketId} Received: ${params.topic}`;
    const html = this.buildCustomerConfirmationHtml(params);

    const res = await dispatchViaHttpsCarriers({
      to: params.email,
      subject,
      html,
      senderName: 'SMARTCART Support Desk',
      fromEmailOverride: fromEmail,
    });

    return {
      success: res.success,
      provider: res.provider,
      messageId: res.messageId,
      error: res.error,
    };
  }

  private buildCustomerConfirmationHtml(params: SendSupportEmailParams): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Inquiry Received</title>
      </head>
      <body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <div style="background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 24px; color: #ffffff; text-align: center;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #a7f3d0; margin-bottom: 4px;">
              SMARTCART Support Desk
            </div>
            <h1 style="margin: 0; font-size: 20px; font-weight: 800; color: #ffffff;">
              Inquiry Received Successfully
            </h1>
            <div style="margin-top: 8px; font-size: 13px; font-weight: 600; background: rgba(255, 255, 255, 0.2); display: inline-block; padding: 4px 12px; border-radius: 20px;">
              Ticket #${escapeHtml(params.ticketId)}
            </div>
          </div>
          <div style="padding: 24px 28px;">
            <p style="font-size: 15px; color: #1e293b; margin-top: 0;">Hi <strong>${escapeHtml(params.name)}</strong>,</p>
            <p style="font-size: 14px; color: #475569; line-height: 1.6;">
              Thank you for contacting SMARTCART Support. We have received your inquiry regarding <strong>${escapeHtml(params.topic)}</strong> and our team is actively reviewing your request.
            </p>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #059669; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 14px; color: #334155;">
              <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 6px;">Your Inquiry:</div>
              ${escapeHtml(params.message)}
            </div>
            <p style="font-size: 14px; color: #475569; line-height: 1.6;">
              Our dedicated support team will review your ticket and reply directly to this email address shortly.
            </p>
          </div>
          <div style="background: #f8fafc; padding: 16px; border-radius: 0 0 16px 16px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;">
            SMARTCART Agentic Commerce &bull; Dedicated Support Desk: support@cartpilot.app
          </div>
        </div>
      </body>
      </html>
    `;
  }
  /**
   * Dispatches an official Admin Resolution / Reply email to the ticket sender.
   */
  async sendTicketResolutionEmail(params: {
    ticketId: string;
    name: string;
    email: string;
    topic: string;
    status: string;
    adminReply: string;
  }): Promise<EmailDispatchResult> {
    if (!params.email || !params.email.includes('@')) {
      return { success: false, provider: 'failed', error: 'Invalid recipient email' };
    }

    const sanitizeStr = (s?: string) => (s ? s.replace(/^['"]|['"]$/g, '').trim() : '');
    const fromEmail =
      sanitizeStr(env.SUPPORT_FROM_EMAIL) ||
      sanitizeStr(env.RESEND_FROM_EMAIL) ||
      'SMARTCART Support <onboarding@resend.dev>';
    const subject = `[SMARTCART Support] Update on Ticket #${params.ticketId} (${params.status})`;
    const html = `
      <!DOCTYPE html>
      <html>
      <body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 24px; color: #ffffff;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #a7f3d0;">SMARTCART Support Desk</div>
            <h1 style="margin: 6px 0 0 0; font-size: 20px; font-weight: 800;">Ticket #${escapeHtml(params.ticketId)} &bull; ${escapeHtml(params.status)}</h1>
          </div>
          <div style="padding: 24px 28px;">
            <p style="font-size: 15px; margin-top: 0;">Hi <strong>${escapeHtml(params.name)}</strong>,</p>
            <p style="font-size: 14px; color: #475569; line-height: 1.6;">
              Our support team has reviewed your inquiry regarding <strong>${escapeHtml(params.topic)}</strong>:
            </p>
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid #059669; border-radius: 8px; padding: 16px; margin: 20px 0; font-size: 14px; color: #064e3b; white-space: pre-wrap;">${escapeHtml(params.adminReply)}</div>
            <p style="font-size: 13px; color: #64748b;">You can also view this response directly inside your SMARTCART workspace.</p>
          </div>
          <div style="background: #f8fafc; padding: 14px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;">
            SMARTCART Agentic Commerce &bull; Dedicated Support Desk: support@cartpilot.app
          </div>
        </div>
      </body>
      </html>
    `;

    const res = await dispatchViaHttpsCarriers({
      to: params.email,
      subject,
      html,
      senderName: 'SMARTCART Support Desk',
      fromEmailOverride: fromEmail,
    });

    return {
      success: res.success,
      provider: res.provider,
      messageId: res.messageId,
      error: res.error,
    };
  }
}

export const httpsEmailService = new HttpsEmailService();
