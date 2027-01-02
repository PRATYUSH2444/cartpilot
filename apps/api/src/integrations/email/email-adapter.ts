import { logger } from '../../common/logging/logger.js';
import { env } from '../../config/env.config.js';
import { assertSafePublicUrl, httpRequest } from '../../common/http/http-client.js';
import {
  formatServerRupees,
  getInvoiceCopy,
  resolveServerLang,
} from '../../common/i18n/server-messages.js';

export interface OrderEmailDetails {
  orderNumber: string;
  invoiceNumber?: string;
  totalPaise: number;
  formattedTotal: string;
  itemsCount: number;
  deliveryStreet: string;
  deliveryCity: string;
  deliveryPincode: string;
  language?: string;
  paymentMode?: string;
  transactionId?: string;
  items?: Array<{
    name: string;
    quantity: number;
    packageSize?: number;
    packageUnit?: string;
    subtotalRupees: string;
  }>;
}

export interface SystemAlertDetails {
  title: string;
  message: string;
  level?: 'WARN' | 'ERROR' | 'CRITICAL';
  stack?: string;
  context?: Record<string, any>;
}

export interface InvoiceEmailDetails {
  orderNumber: string;
  invoiceNumber?: string;
  itemsCount: number;
  formattedTotal: string;
  deliveryStreet: string;
  deliveryCity: string;
  deliveryPincode: string;
  deliveredAt?: string;
  language?: string;
  paymentMode?: string;
  transactionId?: string;
}

export interface TaxInvoiceEmailPayload {
  invoiceNumber: string;
  orderNumber: string;
  placedAt: string | Date;
  language?: string;
  seller: {
    storeName: string;
    gstin: string;
    fssaiNumber: string;
    address: string;
  };
  customer: {
    name: string;
    address: string;
    phone?: string;
  };
  items: Array<{
    srNo: number;
    name: string;
    packageSize?: number;
    packageUnit?: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  pricing: {
    subtotal: number;
    deliveryFee: number;
    platformFee?: number;
    taxes: number;
    discount: number;
    total: number;
    totalInWords?: string;
  };
  payment: {
    mode: string;
    transactionId: string;
    status: string;
  };
}

export interface PaymentFailureDetails {
  orderNumber?: string;
  amountRupees: number;
  reason: string;
}

export interface SettlementEmailDetails {
  settlementId: string;
  period: string;
  ordersCount: number;
  grossRupees: number;
  netRupees: number;
  payoutAccountMasked: string;
}

export interface PickupSummaryDetails {
  batchId: string;
  readyOrdersCount: number;
  slotWindow: string;
}

export interface MerchantAlertDetails {
  merchantId: string;
  storeName: string;
  ownerEmail: string;
  phone: string;
  fssaiNumber: string;
  city: string;
}

export interface CarrierDispatchResult {
  success: boolean;
  provider: 'brevo' | 'resend' | 'webhook' | 'unconfigured' | 'failed';
  messageId?: string;
  recipient: string;
  error?: string;
  sandboxBlocked?: boolean;
}

export interface HttpsDispatchParams {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  senderName?: string;
  fromEmailOverride?: string;
  resendApiKeyOverride?: string;
}

const cleanEnvStr = (val?: string): string =>
  val
    ? val
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .trim()
    : '';

const extractEmailAddress = (raw?: string): string => {
  const cleaned = cleanEnvStr(raw);
  const match = cleaned.match(/<([^>]+)>/);
  return match && match[1] ? match[1].trim() : cleaned;
};

const extractSenderName = (raw?: string, fallback = 'SMARTCART'): string => {
  const cleaned = cleanEnvStr(raw);
  const match = cleaned.match(/^([^<]+)</);
  return match && match[1] ? match[1].trim() : fallback;
};

const isRealKey = (val?: string, placeholder?: string): boolean => {
  const cleaned = cleanEnvStr(val);
  return Boolean(cleaned && cleaned.length > 0 && cleaned !== placeholder);
};

export const hasVerifiedCustomDomain = (fromEmail?: string): boolean => {
  const addr = extractEmailAddress(fromEmail).toLowerCase();
  if (!addr || !addr.includes('@')) return false;
  return !addr.endsWith('@resend.dev');
};

/**
 * Dispatches an email strictly to `params.to` via HTTPS (Port 443) carriers.
 * NEVER rewrites `to` to a fallback owner email. Tries Brevo / Webhook / Resend cleanly.
 */
export async function dispatchViaHttpsCarriers(
  params: HttpsDispatchParams
): Promise<CarrierDispatchResult> {
  const recipient = cleanEnvStr(params.to);
  if (!recipient || !recipient.includes('@')) {
    return {
      success: false,
      provider: 'failed',
      recipient,
      error: 'Valid recipient email address is required.',
    };
  }

  const resendKey = cleanEnvStr(params.resendApiKeyOverride) || cleanEnvStr(env.RESEND_API_KEY);
  const brevoKey = cleanEnvStr(env.BREVO_API_KEY);
  const webhookUrl = cleanEnvStr(env.EMAIL_WEBHOOK_URL);
  const webhookSecret = cleanEnvStr(env.EMAIL_WEBHOOK_SECRET);

  const hasResend = isRealKey(resendKey, 'your_resend_api_key_here');
  const hasBrevo = isRealKey(brevoKey, 'your_brevo_api_key_here');
  const hasWebhook = Boolean(webhookUrl && /^https?:\/\//i.test(webhookUrl));

  if (!hasResend && !hasBrevo && !hasWebhook) {
    logger.info(
      { to: recipient, subject: params.subject },
      '📧 [Email Adapter - Unconfigured] No email carrier configured'
    );
    return {
      success: false,
      provider: 'unconfigured',
      recipient,
      error:
        'No live email provider configured (set BREVO_API_KEY, RESEND_API_KEY with verified domain, or EMAIL_WEBHOOK_URL).',
    };
  }

  const resendFrom =
    cleanEnvStr(params.fromEmailOverride) ||
    cleanEnvStr(env.RESEND_FROM_EMAIL) ||
    'SMARTCART <onboarding@resend.dev>';

  const senderName = params.senderName || extractSenderName(resendFrom, 'SMARTCART');
  const customResendDomain = hasResend && hasVerifiedCustomDomain(resendFrom);

  // Carrier order:
  // - If Resend has a verified custom domain (not @resend.dev), prefer Resend -> Brevo -> Webhook
  // - Otherwise (Resend sandbox onboarding@resend.dev), prefer Brevo -> Webhook -> Resend
  const carriers: Array<'brevo' | 'webhook' | 'resend'> = customResendDomain
    ? (['resend', 'brevo', 'webhook'] as const).filter((c) =>
        c === 'resend' ? hasResend : c === 'brevo' ? hasBrevo : hasWebhook
      )
    : (['brevo', 'webhook', 'resend'] as const).filter((c) =>
        c === 'brevo' ? hasBrevo : c === 'webhook' ? hasWebhook : hasResend
      );

  const errors: string[] = [];
  let lastProvider: CarrierDispatchResult['provider'] = 'failed';
  let sandboxBlocked = false;

  for (const carrier of carriers) {
    if (carrier === 'brevo') {
      try {
        const brevoSenderAddr =
          extractEmailAddress(env.BREVO_FROM_EMAIL) ||
          (hasVerifiedCustomDomain(resendFrom) ? extractEmailAddress(resendFrom) : '') ||
          extractEmailAddress(env.SUPPORT_TO_EMAIL) ||
          'support@cartpilot.app';

        const res = await httpRequest('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': brevoKey,
          },
          body: JSON.stringify({
            sender: { name: senderName, email: brevoSenderAddr },
            to: [{ email: recipient }],
            ...(params.replyTo ? { replyTo: { email: params.replyTo } } : {}),
            subject: params.subject,
            htmlContent: params.html,
          }),
          timeoutMs: 10000,
          serviceName: 'brevo-email',
        });

        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as any;
          logger.info(
            { messageId: data?.messageId, to: recipient, subject: params.subject },
            '✅ Brevo HTTPS email dispatched strictly to recipient'
          );
          return {
            success: true,
            provider: 'brevo',
            messageId: data?.messageId,
            recipient,
          };
        }

        const errText = await res.text();
        lastProvider = 'brevo';
        errors.push(`Brevo (${res.status}): ${errText}`);
        logger.warn({ status: res.status, errText, to: recipient }, 'Brevo email dispatch failed');
      } catch (err: any) {
        lastProvider = 'brevo';
        errors.push(`Brevo network error: ${err?.message || 'Unknown error'}`);
        logger.warn({ err: err?.message, to: recipient }, 'Error connecting to Brevo API');
      }
    }

    if (carrier === 'webhook') {
      try {
        const safeWebhookUrl = assertSafePublicUrl(webhookUrl).toString();
        const res = await httpRequest(safeWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: recipient,
            subject: params.subject,
            html: params.html,
            replyTo: params.replyTo,
            senderName,
            ...(webhookSecret ? { secret: webhookSecret } : {}),
          }),
          timeoutMs: 10000,
          serviceName: 'email-webhook-relay',
        });

        const rawText = await res.text();
        let parsed: any = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          // Response may be non-JSON plain text
        }

        if (res.ok && (!parsed || parsed.success !== false)) {
          logger.info(
            { to: recipient, subject: params.subject },
            '✅ HTTPS Mail Relay webhook dispatched strictly to recipient'
          );
          return {
            success: true,
            provider: 'webhook',
            messageId: parsed?.messageId || `relay_${Date.now()}`,
            recipient,
          };
        }

        lastProvider = 'webhook';
        errors.push(`Mail Relay (${res.status}): ${parsed?.error || rawText || 'Failed'}`);
        logger.warn({ status: res.status, rawText, to: recipient }, 'Mail Relay webhook failed');
      } catch (err: any) {
        lastProvider = 'webhook';
        errors.push(`Mail Relay network error: ${err?.message || 'Unknown error'}`);
        logger.warn({ err: err?.message, to: recipient }, 'Error calling Mail Relay webhook');
      }
    }

    if (carrier === 'resend') {
      try {
        let activeFrom = resendFrom;
        let res = await httpRequest('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: activeFrom,
            to: [recipient],
            ...(params.replyTo ? { reply_to: params.replyTo } : {}),
            subject: params.subject,
            html: params.html,
          }),
          timeoutMs: 10000,
          serviceName: 'resend-email',
        });

        if (!res.ok) {
          let errorText = await res.text();
          // Only retry sender switch if domain is unverified; NEVER rewrite `to` recipient
          if (
            !activeFrom.includes('@resend.dev') &&
            (errorText.includes('domain') || errorText.includes('verify') || res.status === 403)
          ) {
            activeFrom = `${senderName} <onboarding@resend.dev>`;
            res = await httpRequest('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${resendKey}`,
              },
              body: JSON.stringify({
                from: activeFrom,
                to: [recipient],
                ...(params.replyTo ? { reply_to: params.replyTo } : {}),
                subject: params.subject,
                html: params.html,
              }),
              timeoutMs: 10000,
              serviceName: 'resend-email-fallback-from',
            });
            if (!res.ok) {
              errorText = await res.text();
            }
          }

          if (!res.ok) {
            lastProvider = 'resend';
            const isSandboxRestriction =
              res.status === 403 &&
              (errorText.includes('your own email address') ||
                errorText.includes('verify a domain'));

            if (isSandboxRestriction) {
              sandboxBlocked = true;
              errors.push(
                `Resend sandbox (onboarding@resend.dev) cannot deliver to "${recipient}". Configure Brevo (free Gmail sender verification) or Gmail Relay in Admin Integrations, or verify a custom domain at resend.com/domains.`
              );
            } else {
              errors.push(`Resend (${res.status}): ${errorText}`);
            }

            logger.warn(
              { status: res.status, errorText, to: recipient },
              'Resend API rejected strict recipient delivery'
            );
            continue;
          }
        }

        const data = (await res.json()) as any;
        logger.info(
          { id: data?.id, to: recipient, subject: params.subject },
          '✅ Resend API email dispatched strictly to recipient'
        );
        return {
          success: true,
          provider: 'resend',
          messageId: data?.id,
          recipient,
        };
      } catch (err: any) {
        lastProvider = 'resend';
        errors.push(`Resend network error: ${err?.message || 'Unknown error'}`);
        logger.error({ err: err?.message, to: recipient }, 'Error connecting to Resend API');
      }
    }
  }

  return {
    success: false,
    provider: lastProvider,
    recipient,
    sandboxBlocked,
    error: errors.join(' | ') || 'Email delivery failed',
  };
}

export interface AreaLaunchEmailDetails {
  pincode: string;
  locality?: string;
  city?: string;
  state?: string;
}

export const escapeHtml = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export interface IEmailAdapter {
  sendAreaLaunchNotificationEmail(email: string, details: AreaLaunchEmailDetails): Promise<boolean>;
  sendPasswordResetEmail(email: string, resetToken: string): Promise<boolean>;
  sendStaffInvitationEmail(
    email: string,
    storeName: string,
    inviteToken: string,
    permissions: string[]
  ): Promise<boolean>;
  sendMerchantStatusEmail(
    email: string,
    storeName: string,
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'RESTORED',
    reason?: string
  ): Promise<boolean>;
  sendEmailVerification(email: string, token: string, lang?: string): Promise<boolean>;
  sendWelcomeEmail(email: string, name: string, lang?: string): Promise<boolean>;
  sendOrderConfirmationEmail(email: string, details: OrderEmailDetails): Promise<boolean>;
  sendOrderDeliveredInvoiceEmail(email: string, details: InvoiceEmailDetails): Promise<boolean>;
  sendTaxInvoiceEmail(email: string, invoice: TaxInvoiceEmailPayload): Promise<boolean>;
  sendTaxInvoiceEmailWithDetails(
    email: string,
    invoice: TaxInvoiceEmailPayload
  ): Promise<CarrierDispatchResult>;
  sendPaymentFailureEmail(email: string, details: PaymentFailureDetails): Promise<boolean>;
  sendLowBalanceAlertEmail(email: string, balanceRupees: number): Promise<boolean>;
  sendRefundConfirmationEmail(
    email: string,
    orderNumber: string,
    refundRupees: number,
    lang?: string
  ): Promise<boolean>;
  sendMerchantWelcomeEmail(email: string, storeName: string): Promise<boolean>;
  sendMerchantSettlementEmail(
    email: string,
    storeName: string,
    details: SettlementEmailDetails
  ): Promise<boolean>;
  sendMerchantPickupSummaryEmail(
    email: string,
    storeName: string,
    details: PickupSummaryDetails
  ): Promise<boolean>;
  sendAdminNewMerchantAlertEmail(details: MerchantAlertDetails): Promise<boolean>;
  sendSystemAlertEmail(details: SystemAlertDetails): Promise<boolean>;
}

export class ResendEmailAdapter implements IEmailAdapter {
  private readonly apiKey: string;
  private readonly fromEmail: string;

  constructor(apiKey?: string, fromEmail?: string) {
    this.apiKey = apiKey || env.RESEND_API_KEY || '';
    this.fromEmail = fromEmail || env.RESEND_FROM_EMAIL || 'SMARTCART <onboarding@resend.dev>';
  }

  private async dispatchEmailWithDetails(
    to: string,
    subject: string,
    html: string
  ): Promise<CarrierDispatchResult> {
    return dispatchViaHttpsCarriers({
      to,
      subject,
      html,
      fromEmailOverride: this.fromEmail,
      resendApiKeyOverride: this.apiKey,
    });
  }

  private async dispatchEmail(to: string, subject: string, html: string): Promise<boolean> {
    const result = await this.dispatchEmailWithDetails(to, subject, html);
    return result.success;
  }

  async sendPasswordResetEmail(email: string, resetToken: string): Promise<boolean> {
    const resetUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/reset-password?token=${resetToken}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #059669; margin-bottom: 16px;">SMARTCART Security</h2>
        <p style="font-size: 15px; color: #374151;">You requested a password reset for your SMARTCART account.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Reset Password</a>
        </p>
        <p style="font-size: 13px; color: #6b7280;">This link will expire in 1 hour. If you did not request this, you can safely ignore this email.</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">SMARTCART Agentic Commerce — Pure Vegetarian Quick Delivery</p>
      </div>
    `;
    return this.dispatchEmail(email, 'Reset your SMARTCART Password', html);
  }

  async sendStaffInvitationEmail(
    email: string,
    storeName: string,
    inviteToken: string,
    permissions: string[]
  ): Promise<boolean> {
    const safeStore = escapeHtml(storeName);
    const safePermissions = escapeHtml(permissions.join(', '));
    const inviteUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/accept-invite?token=${encodeURIComponent(inviteToken)}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #059669; margin-bottom: 16px;">Invitation to join ${safeStore} on SMARTCART</h2>
        <p style="font-size: 15px; color: #374151;">You have been invited to collaborate as staff for <strong>${safeStore}</strong>.</p>
        <p style="font-size: 13px; color: #6b7280;">Assigned permissions: ${safePermissions}</p>
        <p style="margin: 24px 0;">
          <a href="${inviteUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Accept Invitation</a>
        </p>
      </div>
    `;
    return this.dispatchEmail(email, `Join ${storeName} on SMARTCART`, html);
  }

  async sendMerchantStatusEmail(
    email: string,
    storeName: string,
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'RESTORED',
    reason?: string
  ): Promise<boolean> {
    const safeStore = escapeHtml(storeName);
    const safeReason = reason ? escapeHtml(reason) : '';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #059669; margin-bottom: 16px;">Store Status Update: ${status}</h2>
        <p style="font-size: 15px; color: #374151;">Your merchant account for <strong>${safeStore}</strong> status has been updated to <strong>${status}</strong>.</p>
        ${safeReason ? `<p style="font-size: 14px; color: #dc2626; background: #fef2f2; padding: 12px; border-radius: 6px;">Reason: ${safeReason}</p>` : ''}
      </div>
    `;
    return this.dispatchEmail(email, `SMARTCART Merchant Status: ${status}`, html);
  }

  async sendEmailVerification(email: string, token: string, lang?: string): Promise<boolean> {
    const resolved = resolveServerLang(lang);
    const subject =
      resolved === 'hi'
        ? `आपका SMARTCART सत्यापन कोड: ${token}`
        : resolved === 'gu'
          ? `તમારો SMARTCART ચકાસણી કોડ: ${token}`
          : `Your SMARTCART Verification Code: ${token}`;
    const heading =
      resolved === 'hi'
        ? 'अपना ईमेल पता सत्यापित करें'
        : resolved === 'gu'
          ? 'તમારું ઈમેઇલ સરનામું ચકાસો'
          : 'Verify Your Email Address';
    const verifyUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/verify-email?token=${token}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #059669; font-size: 26px; font-weight: 800; margin: 0; letter-spacing: -0.5px;">SMARTCART</h1>
          <p style="color: #6b7280; font-size: 13px; font-weight: 500; margin: 4px 0 0 0;">Agentic Commerce &amp; Fresh Produce</p>
        </div>

        <h2 style="color: #111827; font-size: 20px; font-weight: 700; margin-bottom: 12px; text-align: center;">${escapeHtml(heading)}</h2>
        <p style="font-size: 15px; color: #4b5563; line-height: 1.6; text-align: center; margin: 0 0 20px 0;">
          Welcome to SMARTCART! Use the 6-digit verification code below to confirm your account and enable seamless grocery ordering.
        </p>

        <div style="background-color: #f0fdf4; border: 2px dashed #059669; border-radius: 12px; padding: 24px 16px; text-align: center; margin: 24px 0;">
          <span style="font-size: 12px; color: #166534; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; display: block; margin-bottom: 8px;">
            Your 6-Digit Verification Code
          </span>
          <div style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, Courier, monospace; font-size: 38px; font-weight: 800; color: #047857; letter-spacing: 10px; margin: 12px 0;">
            ${token}
          </div>
          <p style="font-size: 13px; color: #4b5563; margin: 0;">
            Enter this code in SMARTCART to complete verification.
          </p>
        </div>

        <p style="font-size: 13px; color: #dc2626; font-weight: 600; text-align: center; margin: 12px 0;">
          ⏱️ This code will expire in 15 minutes. Never share this code with anyone.
        </p>

        <div style="text-align: center; margin: 24px 0 16px 0;">
          <p style="font-size: 13px; color: #6b7280; margin: 0 0 12px 0;">Or verify with a single tap:</p>
          <a href="${verifyUrl}" style="background-color: #059669; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">
            Verify Email Address
          </a>
        </div>

        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 28px 0 16px 0;" />
        <p style="font-size: 12px; color: #9ca3af; text-align: center; margin: 0;">
          SMARTCART Grocery Commerce
        </p>
        <p style="font-size: 11px; color: #9ca3af; text-align: center; margin: 4px 0 0 0;">
          If you did not initiate this request, you can safely ignore this email.
        </p>
      </div>
    `;
    return this.dispatchEmail(email, subject, html);
  }

  async sendSystemAlertEmail(details: SystemAlertDetails): Promise<boolean> {
    const adminToEmail = env.SUPPORT_TO_EMAIL || 'support@cartpilot.in';
    const level = escapeHtml(details.level || 'ERROR');
    const safeTitle = escapeHtml(details.title);
    const safeMessage = escapeHtml(details.message);
    const safeStack = details.stack ? escapeHtml(details.stack) : '';
    const safeContext = details.context ? escapeHtml(JSON.stringify(details.context, null, 2)) : '';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; border: 1px solid #fecaca; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; border-bottom: 1px solid #fee2e2; padding-bottom: 12px;">
          <h2 style="color: #dc2626; margin: 0; font-size: 18px;">⚠️ SMARTCART System Incident [${level}]</h2>
          <span style="font-family: monospace; font-size: 12px; background: #fef2f2; color: #991b1b; padding: 4px 8px; border-radius: 4px; font-weight: 700;">${new Date().toISOString()}</span>
        </div>
        <p style="font-size: 16px; font-weight: 700; color: #111827; margin: 0 0 10px 0;">${safeTitle}</p>
        <p style="font-size: 14px; color: #374151; line-height: 1.5; margin: 0 0 16px 0;">${safeMessage}</p>
        ${
          safeStack
            ? `
          <div style="background: #1e293b; color: #f8fafc; border-radius: 8px; padding: 12px; font-family: monospace; font-size: 12px; overflow-x: auto; white-space: pre-wrap; margin: 16px 0;">
            ${safeStack}
          </div>
        `
            : ''
        }
        ${
          safeContext
            ? `
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-family: monospace; font-size: 12px; overflow-x: auto; margin: 16px 0;">
            <pre style="margin: 0;">${safeContext}</pre>
          </div>
        `
            : ''
        }
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af; margin: 0;">Dispatched automatically by SMARTCART Reliability & Monitoring to Admin: ${escapeHtml(adminToEmail)}</p>
      </div>
    `;
    return this.dispatchEmail(adminToEmail, `[SMARTCART ${level}] ${details.title}`, html);
  }

  async sendOrderConfirmationEmail(email: string, details: OrderEmailDetails): Promise<boolean> {
    const resolved = resolveServerLang(details.language);
    const subject =
      resolved === 'hi'
        ? `ऑर्डर की पुष्टि हुई: #${details.orderNumber}`
        : resolved === 'gu'
          ? `ઓર્ડર કન્ફર્મ થયો: #${details.orderNumber}`
          : `Order Confirmed: #${details.orderNumber}`;
    const heading =
      resolved === 'hi'
        ? 'ऑर्डर की पुष्टि हो गई!'
        : resolved === 'gu'
          ? 'ઓર્ડર કન્ફર્મ થયો!'
          : 'Order Confirmed!';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #059669; margin: 0;">${escapeHtml(heading)}</h2>
          <span style="font-family: monospace; font-size: 14px; background: #ecfdf5; color: #059669; padding: 4px 8px; border-radius: 4px;">#${escapeHtml(details.orderNumber)}</span>
        </div>
        <p style="font-size: 15px; color: #374151;">Thank you for your order! Your groceries are being packed and prepared for next-day delivery.</p>
        
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Total Items:</span>
            <span style="font-weight: 600; font-size: 14px;">${details.itemsCount}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Total Paid:</span>
            <span style="font-weight: 700; font-size: 16px; color: #059669;">${escapeHtml(details.formattedTotal)}</span>
          </div>
          <div style="margin-top: 12px; pt: 12px; border-top: 1px solid #e5e7eb;">
            <span style="color: #6b7280; font-size: 13px;">Delivering To:</span>
            <p style="font-size: 13px; color: #374151; margin: 4px 0 0 0;">${escapeHtml(details.deliveryStreet)}, ${escapeHtml(details.deliveryCity)} - ${escapeHtml(details.deliveryPincode)}</p>
          </div>
        </div>
      </div>
    `;
    return this.dispatchEmail(email, subject, html);
  }

  async sendLowBalanceAlertEmail(email: string, balanceRupees: number): Promise<boolean> {
    const topUpUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/shopper`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #059669; margin: 0; font-size: 20px;">SMARTCART Wallet Notice</h2>
          <span style="font-family: monospace; font-size: 13px; background: #f0fdf4; color: #166534; padding: 4px 8px; border-radius: 6px; font-weight: 700;">₹${balanceRupees.toFixed(2)} Balance</span>
        </div>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">Your SMARTCART grocery wallet balance is currently running low.</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #475569; line-height: 1.5;">
            To ensure your upcoming morning grocery baskets and daily milk provisions execute seamlessly without manual intervention, please top up your balance when convenient.
          </p>
        </div>
        <p style="margin: 24px 0;">
          <a href="${topUpUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Top Up Wallet</a>
        </p>
        <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">Zero transaction fees on all SMARTCART 1-tap wallet top-ups.</p>
      </div>
    `;
    return this.dispatchEmail(
      email,
      `SMARTCART Balance Notice: ₹${balanceRupees.toFixed(0)} Remaining`,
      html
    );
  }

  async sendRefundConfirmationEmail(
    email: string,
    orderNumber: string,
    refundRupees: number,
    lang?: string
  ): Promise<boolean> {
    const resolved = resolveServerLang(lang);
    const formattedAmount = formatServerRupees(refundRupees, false, resolved);
    const heading =
      resolved === 'hi'
        ? 'रिफंड प्रोसेस हो गया'
        : resolved === 'gu'
          ? 'રિફંડ પ્રોસેસ થયું'
          : 'Refund Processed';
    const subject =
      resolved === 'hi'
        ? `रिफंड जमा: ऑर्डर #${orderNumber} के लिए ${formattedAmount}`
        : resolved === 'gu'
          ? `રિફંડ જમા: ઓર્ડર #${orderNumber} માટે ${formattedAmount}`
          : `Refund Credited: ${formattedAmount} for #${orderNumber}`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #059669; margin: 0; font-size: 20px;">${escapeHtml(heading)}</h2>
          <span style="font-family: monospace; font-size: 13px; background: #ecfdf5; color: #059669; padding: 4px 8px; border-radius: 6px; font-weight: 700;">#${escapeHtml(orderNumber)}</span>
        </div>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">We have processed a refund of <strong>${escapeHtml(formattedAmount)}</strong> for Order #${escapeHtml(orderNumber)}.</p>
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #166534; font-weight: 600;">
            ✓ Credited to your SMARTCART Wallet with 0 delay.
          </p>
        </div>
        <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">SMARTCART Grocery Commerce</p>
      </div>
    `;
    return this.dispatchEmail(email, subject, html);
  }

  async sendWelcomeEmail(email: string, name: string, lang?: string): Promise<boolean> {
    const resolved = resolveServerLang(lang);
    const subject =
      resolved === 'hi'
        ? 'SMARTCART में आपका स्वागत है!'
        : resolved === 'gu'
          ? 'SMARTCART માં તમારું સ્વાગત છે!'
          : 'Welcome to SMARTCART! Fresh groceries delivered tomorrow';
    const welcomeTitle =
      resolved === 'hi'
        ? `SMARTCART में आपका स्वागत है, ${escapeHtml(name)}!`
        : resolved === 'gu'
          ? `SMARTCART માં તમારું સ્વાગત છે, ${escapeHtml(name)}!`
          : `Welcome to SMARTCART, ${escapeHtml(name)}!`;
    const shopperUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/shopper`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #059669; font-size: 26px; font-weight: 800; margin: 0; letter-spacing: -0.5px;">SMARTCART</h1>
        </div>
        <h2 style="color: #111827; font-size: 20px; font-weight: 700; margin-bottom: 12px;">${welcomeTitle}</h2>
        <p style="font-size: 15px; color: #4b5563; line-height: 1.6; margin: 0 0 16px 0;">
          Your account is active. Plan meals in seconds and get fresh groceries delivered next day (6–10 AM &amp; 5–9 PM).
        </p>
        <div style="text-align: center; margin: 24px 0 16px 0;">
          <a href="${shopperUrl}" style="background-color: #059669; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">
            Explore Fresh Harvest
          </a>
        </div>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af; text-align: center; margin: 0;">Need assistance? support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(email, subject, html);
  }

  async sendOrderDeliveredInvoiceEmail(
    email: string,
    details: InvoiceEmailDetails
  ): Promise<boolean> {
    const ordersUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/shopper`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #059669; margin: 0; font-size: 20px;">Order Delivered! ✨</h2>
          <span style="font-family: monospace; font-size: 13px; background: #ecfdf5; color: #059669; padding: 4px 8px; border-radius: 6px; font-weight: 700;">#${escapeHtml(details.orderNumber)}</span>
        </div>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">
          Your order #${escapeHtml(details.orderNumber)} has been safely delivered to your doorstep. We hope you enjoy the harvest!
        </p>
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Items Delivered:</span>
            <span style="font-weight: 600; font-size: 14px;">${details.itemsCount}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Total Paid:</span>
            <span style="font-weight: 700; font-size: 16px; color: #059669;">${escapeHtml(details.formattedTotal)}</span>
          </div>
          <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #e5e7eb;">
            <span style="color: #6b7280; font-size: 13px;">Delivered To:</span>
            <p style="font-size: 13px; color: #374151; margin: 4px 0 0 0;">${escapeHtml(details.deliveryStreet)}, ${escapeHtml(details.deliveryCity)} - ${escapeHtml(details.deliveryPincode)}</p>
          </div>
        </div>
        <p style="margin: 20px 0;">
          <a href="${ordersUrl}" style="background-color: #059669; color: white; padding: 10px 20px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 13px; display: inline-block;">View Order in SMARTCART</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">Official Delivery Confirmation &amp; Tax Invoice Summary (${details.invoiceNumber || `INV-${details.orderNumber.replace(/^CP-/, '')}`}). Questions? support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(
      email,
      `Delivered: Your SMARTCART Order #${details.orderNumber} Bill`,
      html
    );
  }

  async sendTaxInvoiceEmailWithDetails(
    email: string,
    invoice: TaxInvoiceEmailPayload
  ): Promise<CarrierDispatchResult> {
    const { lang, labels } = getInvoiceCopy(invoice.language);
    const html = this.buildTaxInvoiceHtml(invoice);
    const subject =
      lang === 'hi'
        ? `${labels.taxInvoiceBadge} ${invoice.invoiceNumber} — ऑर्डर #${invoice.orderNumber}`
        : lang === 'gu'
          ? `${labels.taxInvoiceBadge} ${invoice.invoiceNumber} — ઓર્ડર #${invoice.orderNumber}`
          : `Tax Invoice ${invoice.invoiceNumber} — Order #${invoice.orderNumber}`;
    return this.dispatchEmailWithDetails(email, subject, html);
  }

  async sendTaxInvoiceEmail(email: string, invoice: TaxInvoiceEmailPayload): Promise<boolean> {
    const result = await this.sendTaxInvoiceEmailWithDetails(email, invoice);
    return result.success;
  }

  private buildTaxInvoiceHtml(invoice: TaxInvoiceEmailPayload): string {
    const { lang, intlLocale, labels } = getInvoiceCopy(invoice.language);
    const placedStr = new Date(invoice.placedAt).toLocaleString(intlLocale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const rowsHtml = invoice.items
      .map(
        (it) => `
          <tr>
            <td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12px; color: #64748b;">${it.srNo}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #0f172a; font-weight: 600;">
              ${escapeHtml(it.name)}${it.packageSize && it.packageUnit ? ` <span style="color:#64748b;font-weight:400;font-size:11px;">(${escapeHtml(it.packageSize)} ${escapeHtml(it.packageUnit)})</span>` : ''}
            </td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12px; text-align: center; color: #0f172a;">${it.quantity}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12px; text-align: right; font-family: monospace; color: #475569;">${escapeHtml(formatServerRupees(it.unitPrice, false, lang))}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12px; text-align: right; font-family: monospace; font-weight: 700; color: #0f172a;">${escapeHtml(formatServerRupees(it.subtotal, false, lang))}</td>
          </tr>`
      )
      .join('');

    return `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 14px; background-color: #ffffff; color: #0f172a;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 18px;">
          <div>
            <h1 style="margin: 0; font-size: 20px; font-weight: 800; color: #047857;">${escapeHtml(invoice.seller.storeName)}</h1>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: #64748b;">${escapeHtml(invoice.seller.address)}</p>
            <p style="margin: 4px 0 0 0; font-size: 11px; color: #475569; font-family: monospace;">
              GSTIN: <strong>${escapeHtml(invoice.seller.gstin)}</strong> &bull; FSSAI: <strong>${escapeHtml(invoice.seller.fssaiNumber)}</strong>
            </p>
          </div>
          <div style="text-align: right;">
            <span style="display: inline-block; padding: 4px 10px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11px; font-weight: 700; font-family: monospace;">${escapeHtml(labels.taxInvoiceBadge)}</span>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 18px;">
          <tr>
            <td style="padding: 10px 12px; font-size: 11px; color: #64748b;">${escapeHtml(labels.invoiceNo)}<br/><strong style="color:#0f172a;font-family:monospace;">${escapeHtml(invoice.invoiceNumber)}</strong></td>
            <td style="padding: 10px 12px; font-size: 11px; color: #64748b;">${escapeHtml(labels.orderId)}<br/><strong style="color:#0f172a;font-family:monospace;">${escapeHtml(invoice.orderNumber)}</strong></td>
            <td style="padding: 10px 12px; font-size: 11px; color: #64748b;">${escapeHtml(labels.date)}<br/><strong style="color:#0f172a;">${escapeHtml(placedStr)}</strong></td>
            <td style="padding: 10px 12px; font-size: 11px; color: #64748b;">${escapeHtml(labels.payment)}<br/><strong style="color:#047857;">${escapeHtml(invoice.payment.status)}</strong></td>
          </tr>
        </table>

        <div style="margin-bottom: 18px; font-size: 12px; color: #475569;">
          <strong style="text-transform: uppercase; font-size: 10px; color: #94a3b8; letter-spacing: 0.5px;">${escapeHtml(labels.billedTo)}</strong>
          <div style="font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px;">${escapeHtml(invoice.customer.name)}</div>
          <div>${escapeHtml(invoice.customer.address)}</div>
          ${invoice.customer.phone ? `<div style="font-family: monospace; font-size: 11px; color: #64748b;">${escapeHtml(invoice.customer.phone)}</div>` : ''}
        </div>

        <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; margin-bottom: 18px;">
          <thead>
            <tr style="background: #f1f5f9; text-align: left; font-size: 10px; text-transform: uppercase; color: #475569; font-family: monospace;">
              <th style="padding: 8px 10px;">#</th>
              <th style="padding: 8px 10px;">${escapeHtml(labels.colItem)}</th>
              <th style="padding: 8px 10px; text-align: center;">${escapeHtml(labels.colQty)}</th>
              <th style="padding: 8px 10px; text-align: right;">${escapeHtml(labels.colRate)}</th>
              <th style="padding: 8px 10px; text-align: right;">${escapeHtml(labels.colAmount)}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 12px; font-size: 12px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span style="color: #64748b;">${escapeHtml(labels.subtotal)}</span>
            <span style="font-family: monospace;">${escapeHtml(formatServerRupees(invoice.pricing.subtotal, false, lang))}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span style="color: #64748b;">${escapeHtml(labels.deliveryFee)}</span>
            <span style="font-family: monospace;">${invoice.pricing.deliveryFee === 0 ? escapeHtml(labels.free) : escapeHtml(formatServerRupees(invoice.pricing.deliveryFee, false, lang))}</span>
          </div>
          ${invoice.pricing.platformFee ? `<div style="display: flex; justify-content: space-between; margin-bottom: 4px;"><span style="color: #64748b;">${escapeHtml(labels.platformFee)}</span><span style="font-family: monospace;">${escapeHtml(formatServerRupees(invoice.pricing.platformFee, false, lang))}</span></div>` : ''}
          ${invoice.pricing.taxes > 0 ? `<div style="display: flex; justify-content: space-between; margin-bottom: 4px;"><span style="color: #64748b;">${escapeHtml(labels.gstTaxes)}</span><span style="font-family: monospace;">${escapeHtml(formatServerRupees(invoice.pricing.taxes, false, lang))}</span></div>` : ''}
          ${invoice.pricing.discount > 0 ? `<div style="display: flex; justify-content: space-between; margin-bottom: 4px; color: #047857;"><span>${escapeHtml(labels.discount)}</span><span style="font-family: monospace;">-${escapeHtml(formatServerRupees(invoice.pricing.discount, false, lang))}</span></div>` : ''}
          <div style="display: flex; justify-content: space-between; border-top: 1px solid #cbd5e1; margin-top: 8px; padding-top: 8px; font-size: 15px; font-weight: 800;">
            <span>${escapeHtml(labels.totalPaid)}</span>
            <span style="font-family: monospace; color: #047857;">${escapeHtml(formatServerRupees(invoice.pricing.total, false, lang))}</span>
          </div>
        </div>

        <p style="margin-top: 14px; font-size: 11px; color: #64748b;">
          ${escapeHtml(labels.paymentMode)}: <strong>${escapeHtml(invoice.payment.mode)}</strong> &bull; Ref: <span style="font-family: monospace;">${escapeHtml(invoice.payment.transactionId)}</span>
        </p>
        ${invoice.pricing.totalInWords ? `<p style="font-size: 11px; color: #64748b; font-style: italic;">${escapeHtml(labels.amountInWords)}: ${escapeHtml(invoice.pricing.totalInWords)}</p>` : ''}
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 18px 0 10px 0;" />
        <p style="font-size: 10px; color: #94a3b8; text-align: center; margin: 0;">${escapeHtml(labels.footerNote)}</p>
      </div>
    `;
  }

  async sendPaymentFailureEmail(email: string, details: PaymentFailureDetails): Promise<boolean> {
    const cartUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/shopper`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #fed7aa; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #c2410c; margin: 0; font-size: 20px;">Payment Processing Notice</h2>
          ${details.orderNumber ? `<span style="font-family: monospace; font-size: 13px; background: #fff7ed; color: #c2410c; padding: 4px 8px; border-radius: 6px; font-weight: 700;">#${details.orderNumber}</span>` : ''}
        </div>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">
          We were unable to complete the payment of <strong>₹${details.amountRupees.toFixed(2)}</strong> for your cart items.
        </p>
        <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #9a3412;">${details.reason}</p>
          <p style="margin: 8px 0 0 0; font-size: 13px; color: #7c2d12;">
            Your cart items have been preserved. No amount was debited from your account.
          </p>
        </div>
        <p style="margin: 24px 0;">
          <a href="${cartUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Retry Payment / Open Cart</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">SMARTCART Agentic Commerce — Need help? Contact support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(email, `Payment Notice: Action required for SMARTCART Order`, html);
  }

  async sendMerchantWelcomeEmail(email: string, storeName: string): Promise<boolean> {
    const merchantPortalUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/merchant`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #059669; margin: 0 0 16px 0; font-size: 20px;">Welcome to SMARTCART Partner Network!</h2>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">
          Thank you for registering <strong>${escapeHtml(storeName)}</strong> as a merchant partner on SMARTCART.
        </p>
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; color: #166534; font-weight: 600;">Application Status: Pending Quality Review</p>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #15803d; line-height: 1.5;">
            Our catalog & compliance team reviews all partner applications within 24 hours to ensure 100% pure vegetarian dark-store standards. You will receive an email notice as soon as your store is approved.
          </p>
        </div>
        <p style="margin: 20px 0;">
          <a href="${merchantPortalUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Open Merchant Workspace</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">SMARTCART Merchant Network Desk — support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(email, `Application Received: ${storeName} on SMARTCART`, html);
  }

  async sendMerchantSettlementEmail(
    email: string,
    storeName: string,
    details: SettlementEmailDetails
  ): Promise<boolean> {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
          <h2 style="color: #059669; margin: 0; font-size: 20px;">Merchant Settlement Initiated</h2>
          <span style="font-family: monospace; font-size: 13px; background: #ecfdf5; color: #059669; padding: 4px 8px; border-radius: 6px; font-weight: 700;">#${details.settlementId}</span>
        </div>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">
          A payout of <strong>₹${details.netRupees.toFixed(2)}</strong> has been initiated for <strong>${storeName}</strong>.
        </p>
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Payout Period:</span>
            <span style="font-weight: 600; font-size: 14px;">${details.period}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Orders Fulfilled:</span>
            <span style="font-weight: 600; font-size: 14px;">${details.ordersCount}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6b7280; font-size: 14px;">Gross Revenue:</span>
            <span style="font-weight: 600; font-size: 14px;">₹${details.grossRupees.toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 1px solid #e5e7eb;">
            <span style="color: #111827; font-weight: 700; font-size: 15px;">Net Transferred:</span>
            <span style="font-weight: 800; font-size: 16px; color: #059669;">₹${details.netRupees.toFixed(2)}</span>
          </div>
          <p style="margin: 12px 0 0 0; font-size: 12px; color: #6b7280;">Transferred to account ending in ${details.payoutAccountMasked}</p>
        </div>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">SMARTCART Financial Operations — support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(
      email,
      `Settlement Initiated: ₹${details.netRupees.toFixed(2)} for ${storeName}`,
      html
    );
  }

  async sendMerchantPickupSummaryEmail(
    email: string,
    storeName: string,
    details: PickupSummaryDetails
  ): Promise<boolean> {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #059669; margin: 0 0 16px 0; font-size: 20px;">Batch Pickup Manifest Ready</h2>
        <p style="font-size: 15px; color: #374151; line-height: 1.5;">
          Hello ${storeName}, our fleet has scheduled a batch collection for <strong>${details.readyOrdersCount} orders</strong> during window <strong>${details.slotWindow}</strong>.
        </p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 14px; font-weight: 600; color: #334155;">Batch ID: #${details.batchId}</p>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #64748b;">Please keep the sealed bags staged in the pickup bay with SMARTCART order labels attached.</p>
        </div>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">SMARTCART Dispatch & Logistics — support@cartpilot.app</p>
      </div>
    `;
    return this.dispatchEmail(
      email,
      `Pickup Manifest: ${details.readyOrdersCount} orders scheduled for ${details.slotWindow}`,
      html
    );
  }

  async sendAdminNewMerchantAlertEmail(details: MerchantAlertDetails): Promise<boolean> {
    const adminToEmail = env.SUPPORT_TO_EMAIL || 'support@cartpilot.in';
    const adminUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/admin`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #cbd5e1; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #059669; margin: 0 0 16px 0; font-size: 18px;">🏪 New Merchant Application Submitted</h2>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <div style="margin-bottom: 8px;"><strong>Store Name:</strong> ${escapeHtml(details.storeName)}</div>
          <div style="margin-bottom: 8px;"><strong>Owner Email:</strong> ${escapeHtml(details.ownerEmail)}</div>
          <div style="margin-bottom: 8px;"><strong>Phone:</strong> ${escapeHtml(details.phone)}</div>
          <div style="margin-bottom: 8px;"><strong>City:</strong> ${escapeHtml(details.city)}</div>
          <div><strong>FSSAI Number:</strong> ${escapeHtml(details.fssaiNumber || 'Pending')}</div>
        </div>
        <p style="margin: 20px 0;">
          <a href="${adminUrl}" style="background-color: #059669; color: white; padding: 10px 20px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 13px; display: inline-block;">Review in Admin Panel</a>
        </p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0 12px 0;" />
        <p style="font-size: 11px; color: #9ca3af;">Sent to Admin: ${escapeHtml(adminToEmail)}</p>
      </div>
    `;
    return this.dispatchEmail(
      adminToEmail,
      `[SMARTCART Admin] New Merchant Application: ${details.storeName}`,
      html
    );
  }

  async sendAreaLaunchNotificationEmail(
    email: string,
    details: AreaLaunchEmailDetails
  ): Promise<boolean> {
    const areaLabel = escapeHtml(details.locality || details.city || `PIN ${details.pincode}`);
    const cityState = escapeHtml([details.city, details.state].filter(Boolean).join(', '));
    const safePin = escapeHtml(details.pincode);
    const shopUrl = `${env.isProduction ? 'https://cartpilot-nine.vercel.app' : 'http://localhost:5173'}/shopper`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #059669; margin-bottom: 12px;">SMARTCART is now live in ${areaLabel}!</h2>
        <p style="font-size: 15px; color: #374151;">Good news! Fresh groceries and Dark Store scheduled delivery are now available for <strong>PIN ${safePin}</strong>${cityState ? ` (${cityState})` : ''}.</p>
        <p style="margin: 24px 0;">
          <a href="${shopUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">Start Shopping</a>
        </p>
      </div>
    `;
    return this.dispatchEmail(
      email,
      `SMARTCART is now delivering to ${areaLabel} (${safePin})!`,
      html
    );
  }
}

export class ConsoleEmailAdapter implements IEmailAdapter {
  async sendPasswordResetEmail(email: string, resetToken: string): Promise<boolean> {
    const resetUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/reset-password?token=${resetToken}`;
    logger.info(
      {
        to: email,
        type: 'PASSWORD_RESET',
        ...(env.isProduction ? { redacted: true } : { resetUrl }),
      },
      '📧 [Console Email] Password reset dispatch'
    );
    return true;
  }

  async sendStaffInvitationEmail(
    email: string,
    storeName: string,
    inviteToken: string,
    permissions: string[]
  ): Promise<boolean> {
    const inviteUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/accept-invite?token=${inviteToken}`;
    logger.info(
      {
        to: email,
        storeName,
        permissions,
        ...(env.isProduction ? { redacted: true } : { inviteUrl }),
      },
      '📧 [Console Email] Staff invitation dispatch'
    );
    return true;
  }

  async sendMerchantStatusEmail(
    email: string,
    storeName: string,
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'RESTORED',
    reason?: string
  ): Promise<boolean> {
    logger.info(
      { to: email, storeName, status, reason },
      '📧 [Console Email] Merchant status dispatch'
    );
    return true;
  }

  async sendEmailVerification(email: string, token: string, lang?: string): Promise<boolean> {
    const verifyUrl = `${env.isProduction ? 'https://cartpilot.app' : 'http://localhost:5173'}/verify-email?token=${token}`;
    logger.info(
      { to: email, lang, ...(env.isProduction ? { redacted: true } : { code: token, verifyUrl }) },
      '📧 [Console Email] Verification code dispatch'
    );
    return true;
  }

  async sendSystemAlertEmail(details: SystemAlertDetails): Promise<boolean> {
    const adminToEmail = env.SUPPORT_TO_EMAIL || 'support@cartpilot.in';
    logger.warn({ to: adminToEmail, details }, '📧 [Console Email] System incident alert dispatch');
    return true;
  }

  async sendWelcomeEmail(email: string, name: string, lang?: string): Promise<boolean> {
    logger.info({ to: email, name, lang }, '📧 [Console Email] Welcome email dispatch');
    return true;
  }

  async sendOrderConfirmationEmail(email: string, details: OrderEmailDetails): Promise<boolean> {
    logger.info({ to: email, details }, '📧 [Console Email] Order confirmation dispatch');
    return true;
  }

  async sendOrderDeliveredInvoiceEmail(
    email: string,
    details: InvoiceEmailDetails
  ): Promise<boolean> {
    logger.info({ to: email, details }, '📧 [Console Email] Order delivered invoice dispatch');
    return true;
  }

  async sendTaxInvoiceEmailWithDetails(
    email: string,
    invoice: TaxInvoiceEmailPayload
  ): Promise<CarrierDispatchResult> {
    logger.info(
      {
        to: email,
        invoiceNumber: invoice.invoiceNumber,
        orderNumber: invoice.orderNumber,
        total: invoice.pricing.total,
      },
      '📧 [Console Email] Official Tax Invoice dispatch'
    );
    return {
      success: true,
      provider: 'unconfigured',
      recipient: email,
      messageId: `console_${Date.now()}`,
    };
  }

  async sendTaxInvoiceEmail(email: string, invoice: TaxInvoiceEmailPayload): Promise<boolean> {
    const res = await this.sendTaxInvoiceEmailWithDetails(email, invoice);
    return res.success;
  }

  async sendPaymentFailureEmail(email: string, details: PaymentFailureDetails): Promise<boolean> {
    logger.info({ to: email, details }, '📧 [Console Email] Payment failure alert dispatch');
    return true;
  }

  async sendLowBalanceAlertEmail(email: string, balanceRupees: number): Promise<boolean> {
    logger.info({ to: email, balanceRupees }, '📧 [Console Email] Low balance alert dispatch');
    return true;
  }

  async sendRefundConfirmationEmail(
    email: string,
    orderNumber: string,
    refundRupees: number,
    lang?: string
  ): Promise<boolean> {
    logger.info(
      { to: email, orderNumber, refundRupees, lang },
      '📧 [Console Email] Refund confirmation dispatch'
    );
    return true;
  }

  async sendMerchantWelcomeEmail(email: string, storeName: string): Promise<boolean> {
    logger.info({ to: email, storeName }, '📧 [Console Email] Merchant welcome dispatch');
    return true;
  }

  async sendMerchantSettlementEmail(
    email: string,
    storeName: string,
    details: SettlementEmailDetails
  ): Promise<boolean> {
    logger.info(
      { to: email, storeName, details },
      '📧 [Console Email] Merchant settlement dispatch'
    );
    return true;
  }

  async sendMerchantPickupSummaryEmail(
    email: string,
    storeName: string,
    details: PickupSummaryDetails
  ): Promise<boolean> {
    logger.info(
      { to: email, storeName, details },
      '📧 [Console Email] Merchant pickup summary dispatch'
    );
    return true;
  }

  async sendAdminNewMerchantAlertEmail(details: MerchantAlertDetails): Promise<boolean> {
    const adminToEmail = env.SUPPORT_TO_EMAIL || 'support@cartpilot.in';
    logger.info(
      { to: adminToEmail, details },
      '📧 [Console Email] Admin new merchant alert dispatch'
    );
    return true;
  }

  async sendAreaLaunchNotificationEmail(
    email: string,
    details: AreaLaunchEmailDetails
  ): Promise<boolean> {
    logger.info({ to: email, details }, '📧 [Console Email] Area launch notification dispatch');
    return true;
  }
}

export class EmailService {
  private static instance: IEmailAdapter | null = null;

  public static getAdapter(): IEmailAdapter {
    if (!this.instance) {
      const hasResend = isRealKey(env.RESEND_API_KEY, 'your_resend_api_key_here');
      const hasBrevo = isRealKey(env.BREVO_API_KEY, 'your_brevo_api_key_here');
      const hasWebhook = Boolean(
        cleanEnvStr(env.EMAIL_WEBHOOK_URL) &&
        /^https?:\/\//i.test(cleanEnvStr(env.EMAIL_WEBHOOK_URL))
      );

      if (hasResend || hasBrevo || hasWebhook) {
        logger.info(
          { hasResend, hasBrevo, hasWebhook },
          'Initializing Real Multi-Carrier HTTPS Email Service'
        );
        this.instance = new ResendEmailAdapter(env.RESEND_API_KEY, env.RESEND_FROM_EMAIL);
      } else {
        logger.info('Initializing Console Email Service (No live email carrier key configured)');
        this.instance = new ConsoleEmailAdapter();
      }
    }
    return this.instance;
  }

  public static setAdapter(adapter: IEmailAdapter): void {
    this.instance = adapter;
  }

  public static resetAdapter(): void {
    this.instance = null;
  }
}

export const emailAdapter: IEmailAdapter = {
  sendPasswordResetEmail: (email, token) =>
    EmailService.getAdapter().sendPasswordResetEmail(email, token),
  sendStaffInvitationEmail: (email, storeName, inviteToken, permissions) =>
    EmailService.getAdapter().sendStaffInvitationEmail(email, storeName, inviteToken, permissions),
  sendMerchantStatusEmail: (email, storeName, status, reason) =>
    EmailService.getAdapter().sendMerchantStatusEmail(email, storeName, status, reason),
  sendEmailVerification: (email, token) =>
    EmailService.getAdapter().sendEmailVerification(email, token),
  sendWelcomeEmail: (email, name) => EmailService.getAdapter().sendWelcomeEmail(email, name),
  sendOrderConfirmationEmail: (email, details) =>
    EmailService.getAdapter().sendOrderConfirmationEmail(email, details),
  sendOrderDeliveredInvoiceEmail: (email, details) =>
    EmailService.getAdapter().sendOrderDeliveredInvoiceEmail(email, details),
  sendTaxInvoiceEmail: (email, invoice) =>
    EmailService.getAdapter().sendTaxInvoiceEmail(email, invoice),
  sendTaxInvoiceEmailWithDetails: (email, invoice) =>
    EmailService.getAdapter().sendTaxInvoiceEmailWithDetails(email, invoice),
  sendPaymentFailureEmail: (email, details) =>
    EmailService.getAdapter().sendPaymentFailureEmail(email, details),
  sendLowBalanceAlertEmail: (email, balanceRupees) =>
    EmailService.getAdapter().sendLowBalanceAlertEmail(email, balanceRupees),
  sendRefundConfirmationEmail: (email, orderNumber, refundRupees) =>
    EmailService.getAdapter().sendRefundConfirmationEmail(email, orderNumber, refundRupees),
  sendMerchantWelcomeEmail: (email, storeName) =>
    EmailService.getAdapter().sendMerchantWelcomeEmail(email, storeName),
  sendMerchantSettlementEmail: (email, storeName, details) =>
    EmailService.getAdapter().sendMerchantSettlementEmail(email, storeName, details),
  sendMerchantPickupSummaryEmail: (email, storeName, details) =>
    EmailService.getAdapter().sendMerchantPickupSummaryEmail(email, storeName, details),
  sendAreaLaunchNotificationEmail: (email, details) =>
    EmailService.getAdapter().sendAreaLaunchNotificationEmail(email, details),
  sendAdminNewMerchantAlertEmail: (details) =>
    EmailService.getAdapter().sendAdminNewMerchantAlertEmail(details),
  sendSystemAlertEmail: (details) => EmailService.getAdapter().sendSystemAlertEmail(details),
};
