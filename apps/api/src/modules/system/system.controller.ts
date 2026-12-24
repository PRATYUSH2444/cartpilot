import { Request, Response, NextFunction } from 'express';
import { SystemService } from './system.service.js';

export async function getIntegrations(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const integrations = await SystemService.getIntegrationsStatus();
    res.status(200).json({
      success: true,
      data: {
        integrations,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function testIntegration(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { provider, apiKey } = req.body;
    if (!provider || !apiKey) {
      res.status(400).json({
        success: false,
        error: 'Both provider and apiKey are required in the request body',
      });
      return;
    }

    if (provider !== 'gemini' && provider !== 'openai') {
      res.status(400).json({
        success: false,
        error: 'Provider must be either "gemini" or "openai"',
      });
      return;
    }

    const result = await SystemService.testLLMConnection(provider, apiKey);
    res.status(result.success ? 200 : 400).json({
      success: result.success,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function testSmsIntegration(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { phone } = req.body;
    const { TwilioSmsService } = await import('../sms/twilio-sms.service.js');
    const result = await TwilioSmsService.testConnection(phone || '+919999999999');

    res.status(result.success ? 200 : 400).json({
      success: result.success,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function testEmailIntegration(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { to } = req.body || {};
    const { env } = await import('../../config/env.config.js');
    const recipient =
      (typeof to === 'string' && to.trim()) || env.SUPPORT_TO_EMAIL || 'prakash.extra20@gmail.com';
    const escapedRecipient = recipient
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const { dispatchViaHttpsCarriers } = await import('../../integrations/email/email-adapter.js');
    const result = await dispatchViaHttpsCarriers({
      to: recipient,
      subject: `[CartPilot Diagnostics] Live Email Test (${new Date().toLocaleTimeString('en-IN')})`,
      senderName: 'CartPilot Support Desk',
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #059669; margin: 0 0 12px 0;">CartPilot Live Email Verified</h2>
          <p style="font-size: 14px; color: #334155; line-height: 1.5;">
            This diagnostic message confirms that real-time email delivery to <strong>${escapedRecipient}</strong> is working directly without sandbox forwarding.
          </p>
          <p style="font-size: 11px; color: #64748b; margin-top: 16px;">Timestamp: ${new Date().toISOString()}</p>
        </div>
      `,
    });

    res.status(result.success ? 200 : 422).json({
      success: result.success,
      data: {
        provider: result.provider,
        messageId: result.messageId,
        recipient: result.recipient,
        sandboxBlocked: result.sandboxBlocked,
        error: result.error,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { provider, apiKey, fromEmail, supportToEmail, webhookUrl, webhookSecret } =
      req.body || {};
    if (!provider) {
      res.status(400).json({
        success: false,
        error: 'provider is required in the request body',
      });
      return;
    }

    if (provider === 'gemini' || provider === 'openai') {
      if (!apiKey) {
        res.status(400).json({
          success: false,
          error: 'Both provider and apiKey are required in the request body',
        });
        return;
      }

      SystemService.setRuntimeKey(provider, apiKey);

      res.status(200).json({
        success: true,
        data: {
          message: `Successfully updated runtime key for provider: ${provider}`,
          provider,
        },
      });
      return;
    }

    if (
      provider === 'brevo' ||
      provider === 'resend' ||
      provider === 'webhook' ||
      provider === 'support'
    ) {
      if (provider === 'brevo' && !apiKey && !fromEmail && !supportToEmail) {
        res
          .status(400)
          .json({ success: false, error: 'Brevo API key or sender email is required' });
        return;
      }
      if (provider === 'webhook' && !webhookUrl && !supportToEmail) {
        res.status(400).json({ success: false, error: 'Webhook URL is required' });
        return;
      }

      const result = await SystemService.setEmailConfig({
        provider,
        apiKey,
        fromEmail,
        supportToEmail,
        webhookUrl,
        webhookSecret,
      });

      res.status(200).json({
        success: true,
        data: {
          message: result.message,
          provider,
        },
      });
      return;
    }

    res.status(400).json({
      success: false,
      error: 'Provider must be "gemini", "openai", "brevo", "resend", "webhook", or "support"',
    });
  } catch (error) {
    next(error);
  }
}

export async function getHomeContent(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const homeContent = {
      hero: {
        headline: 'Fresh Groceries, Delivered Every Morning',
        deliverySlot: '6 AM – 9 AM',
        orderCutoff: 'Order till Midnight',
        subtitle:
          'Fresh groceries and pantry essentials handpicked and delivered to your doorstep.',
        ctaText: 'Shop Now',
      },
      offers: [
        {
          id: 'offer-wallet-topup',
          title: 'Add ₹999 & Get ₹100 Bonus',
          description: 'Bonus will be credited directly to your CartPilot Wallet balance.',
          code: 'WALLET100',
          topUpAmountPaise: 99900,
          bonusAmountPaise: 10000,
        },
      ],
      valueProps: [
        {
          id: 'prop-morning',
          title: 'Scheduled Delivery',
          subtitle: 'Morning & evening fresh slots',
        },
        {
          id: 'prop-veg',
          title: 'Diet-Aware Store',
          subtitle: 'Filter Veg, Vegan & Jain anytime',
        },
        {
          id: 'prop-guardrails',
          title: 'Spend Guardrails',
          subtitle: 'Zero unapproved checkout',
        },
        {
          id: 'prop-prices',
          title: 'Best Daily Prices',
          subtitle: 'Direct mandi partnerships',
        },
      ],
    };

    res.status(200).json({
      success: true,
      data: homeContent,
    });
  } catch (error) {
    next(error);
  }
}
