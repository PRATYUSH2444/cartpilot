import { Router } from 'express';
import { getLiveness, getReadiness } from './health.controller.js';
import { authenticate, requireRole } from '../../common/middleware/auth.js';
import { env } from '../../config/env.config.js';
import { httpRequest } from '../../common/http/http-client.js';

export const healthRouter = Router();

// Root Gateway Diagnostic Endpoint for Render / Platform Health Probes
healthRouter.get('/', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'CartPilot API Gateway',
    version: '2.5.0',
    health: '/api/v1/health',
    ready: '/api/v1/ready',
    timestamp: new Date().toISOString(),
  });
});

healthRouter.head('/', (_req, res) => {
  res.status(200).end();
});

healthRouter.get('/health', getLiveness);
healthRouter.get('/ready', getReadiness);
healthRouter.get('/health/ai-models', authenticate, requireRole('ADMIN'), async (_req, res) => {
  try {
    if (!env.GEMINI_API_KEY) {
      return res.status(400).json({ error: 'GEMINI_API_KEY not set' });
    }
    const r = await httpRequest(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${env.GEMINI_API_KEY}`,
      {
        timeoutMs: 8000,
        retries: 1,
        serviceName: 'gemini-health-models',
      }
    );
    const data = (await r.json()) as any;
    const modelNames = data.models
      ? data.models.map((m: any) => m.name.replace('models/', ''))
      : data;
    return res.json({ success: true, count: modelNames.length, models: modelNames });
  } catch (err: any) {
    return res
      .status(502)
      .json({ error: env.isProduction ? 'Upstream AI check failed' : err.message });
  }
});

healthRouter.get('/health/ai-test', authenticate, requireRole('ADMIN'), async (_req, res) => {
  const models = [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite-preview',
    'gemini-3-flash-preview',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
  ];
  const results: Record<string, any> = {};
  for (const m of models) {
    try {
      const resp = await httpRequest(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Plan mushroom chilly' }] }],
            tools: [
              {
                functionDeclarations: [
                  {
                    name: 'matchIngredientsToCatalog',
                    description: 'Match ingredients',
                    parameters: {
                      type: 'OBJECT',
                      properties: {
                        dishName: { type: 'STRING' },
                      },
                      required: ['dishName'],
                    },
                  },
                ],
              },
            ],
          }),
          timeoutMs: 8000,
          serviceName: 'gemini-health-test',
        }
      );
      const text = await resp.text();
      results[m] = { status: resp.status, ok: resp.ok, text: text.substring(0, 200) };
    } catch (e: any) {
      results[m] = { error: e.message };
    }
  }
  return res.json(results);
});
