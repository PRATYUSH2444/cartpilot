import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { runSeed } from '../database/seed.js';
import { backfillCatalogTranslations } from '../database/migrations/backfill-product-translations.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { CategoryModel } from '../modules/catalog/category.model.js';
import { CatalogTranslationService } from '../modules/catalog/catalog-translation.service.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { buildOtpSmsBody } from '../common/i18n/server-messages.js';

describe('Phase 3: Catalog Data Translation & Server Localization', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
    await runSeed(false);
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  beforeEach(async () => {
    await resetRateLimits();
    CatalogTranslationService.setRunnerForTests(null);
  });

  it('seeds complete en/hi/gu translations + searchAliases across all 73 products & categories without overwriting human edits on re-run', async () => {
    const activeCount = await ProductModel.countDocuments({ isActive: true });
    expect(activeCount).toBeGreaterThanOrEqual(73);

    const missingHiOrGu = await ProductModel.countDocuments({
      isActive: true,
      $or: [
        { 'translations.hi.name': { $exists: false } },
        { 'translations.gu.name': { $exists: false } },
      ],
    });
    expect(missingHiOrGu).toBe(0);

    const catCount = await CategoryModel.countDocuments();
    expect(catCount).toBeGreaterThanOrEqual(19);

    // Edit one product translation manually as HUMAN and verify idempotent backfill preserves it
    const paneer = await ProductModel.findOne({ slug: 'fresh-malai-paneer-200g' });
    expect(paneer).toBeTruthy();
    await ProductModel.updateOne(
      { _id: paneer!._id },
      {
        $set: {
          'translations.hi': {
            name: 'घर जैसा मलाई पनीर (कस्टम)',
            description: 'मानव द्वारा संपादित विवरण',
            unit: 'ग्राम',
            needsApproval: false,
            source: 'HUMAN',
          },
        },
      }
    );

    await backfillCatalogTranslations();
    const after = await ProductModel.findById(paneer!._id).lean();
    expect((after?.translations as any)?.hi?.name).toBe('घर जैसा मलाई पनीर (कस्टम)');

    // Restore canonical seed translation for subsequent tests
    await ProductModel.updateOne({ _id: paneer!._id }, { $unset: { 'translations.hi': 1 } });
    await backfillCatalogTranslations();
  });

  it('searches products in Hindi, Gujarati, and Hinglish and returns localized fields + categories', async () => {
    const hiSearch = await request(app).get('/api/v1/catalog').query({ query: 'दूध', lang: 'hi' });
    expect(hiSearch.status).toBe(200);
    expect(hiSearch.body.data.length).toBeGreaterThan(0);
    const milkHi = hiSearch.body.data.find((p: any) => p.slug === 'farm-fresh-cow-milk-1l');
    expect(milkHi).toBeTruthy();
    expect(milkHi.localizedName).toContain('गाय का दूध');

    const guSearch = await request(app).get('/api/v1/catalog').query({ query: 'દૂધ', lang: 'gu' });
    expect(guSearch.status).toBe(200);
    const milkGu = guSearch.body.data.find((p: any) => p.slug === 'farm-fresh-cow-milk-1l');
    expect(milkGu).toBeTruthy();
    expect(milkGu.localizedName).toContain('દૂધ');

    const hinglishSearch = await request(app)
      .get('/api/v1/catalog')
      .query({ query: 'doodh', lang: 'en' });
    expect(hinglishSearch.status).toBe(200);
    expect(hinglishSearch.body.data.length).toBeGreaterThan(0);

    const catHi = await request(app).get('/api/v1/catalog/categories').query({ lang: 'hi' });
    expect(catHi.status).toBe(200);
    const dairyCat = catHi.body.data.find((c: any) => c.category === 'DAIRY_BREAKFAST');
    expect(dairyCat?.displayName).toBe('डेयरी और नाश्ता');
  });

  it('hides unapproved AI translation drafts from storefront until Admin approves them', async () => {
    const adminUser = await UserModel.findOne({ role: 'ADMIN' });
    expect(adminUser).toBeTruthy();
    const adminToken = AuthService.generateAccessToken(adminUser!, undefined, false, [], true);

    const merchant = await MerchantModel.findOne({ slug: 'fresh-greens-organics' });
    expect(merchant).toBeTruthy();

    // Draft translations via mocked AI runner
    CatalogTranslationService.setRunnerForTests(async () =>
      JSON.stringify({
        hi: { name: 'ताज़ा कस्तूरी आम', description: 'रसीले आम', unit: 'किग्रा' },
        gu: { name: 'તાજી કેસર કેરી', description: 'મીઠી કેરી', unit: 'કિગ્રા' },
        searchAliases: ['आम', 'કેરી', 'kesar mango'],
      })
    );

    const draftRes = await request(app)
      .post('/api/v1/supply/products/draft-translations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Kesar Mango Fresh',
        description: 'Sweet Kesar Mangoes',
        packageUnit: 'KG',
      });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data.translations.hi.needsApproval).toBe(true);
    expect(draftRes.body.data.translations.hi.name).toBe('ताज़ा कस्तूरी आम');

    // Create approved SKU holding an unapproved AI draft for Hindi/Gujarati
    const customSku = await ProductModel.create({
      merchantId: merchant!._id,
      name: 'Kesar Mango Fresh',
      slug: `kesar-mango-${Date.now()}`,
      description: 'Sweet Kesar Mangoes',
      category: 'FRUITS_VEGETABLES',
      pricePaise: 12000,
      supplyPricePaise: 9000,
      packageSize: 1,
      packageUnit: 'KG',
      availableStock: 25,
      approvalStatus: 'APPROVED',
      isActive: true,
      isVegetarian: true,
      aliases: ['mango'],
      searchAliases: draftRes.body.data.searchAliases,
      translations: draftRes.body.data.translations,
    });

    // Before approval: Hindi catalog request falls back to English
    const beforeApprove = await request(app)
      .get(`/api/v1/catalog/${customSku._id}`)
      .query({ lang: 'hi' });
    expect(beforeApprove.status).toBe(200);
    expect(beforeApprove.body.data.localizedName).toBe('Kesar Mango Fresh');

    // Admin approves translations
    const approveRes = await request(app)
      .patch(`/api/v1/supply/admin/catalog/${customSku._id}/translations`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approveDrafts: true });
    expect(approveRes.status).toBe(200);

    // After approval: Storefront returns Hindi & Gujarati translations cleanly
    const afterApproveHi = await request(app)
      .get(`/api/v1/catalog/${customSku._id}`)
      .query({ lang: 'hi' });
    expect(afterApproveHi.status).toBe(200);
    expect(afterApproveHi.body.data.localizedName).toBe('ताज़ा कस्तूरी आम');

    const afterApproveGu = await request(app)
      .get(`/api/v1/catalog/${customSku._id}`)
      .query({ lang: 'gu' });
    expect(afterApproveGu.status).toBe(200);
    expect(afterApproveGu.body.data.localizedName).toBe('તાજી કેસર કેરી');
  });

  it('localizes OTP dispatch copy + respects DLT carrier guard, persists localized notifications & GST invoice', async () => {
    // 1. DLT guard check for live carrier vs dev/test SMS
    const smsHiCarrierDefault = buildOtpSmsBody({
      otp: '123456',
      webOtpDomain: 'smartcart.in',
      lang: 'hi',
      forCarrierDispatch: true,
    });
    expect(smsHiCarrierDefault.effectiveLanguage).toBe('en');
    expect(smsHiCarrierDefault.dltPendingApproval).toBe(true);

    const smsGuLocal = buildOtpSmsBody({
      otp: '123456',
      webOtpDomain: 'smartcart.in',
      lang: 'gu',
      forCarrierDispatch: false,
    });
    expect(smsGuLocal.effectiveLanguage).toBe('gu');
    expect(smsGuLocal.body).toContain('તમારો SMARTCART OTP 123456');

    // 2. Notification & GST Invoice localization for a Gujarati shopper
    const guShopper = await UserModel.create({
      name: 'Riya Patel',
      phone: `+9198765${Math.floor(10000 + Math.random() * 89999)}`,
      role: 'CUSTOMER',
      preferredLanguage: 'gu',
      isActive: true,
      tokenVersion: 0,
    });
    const guToken = AuthService.generateAccessToken(guShopper);

    const paneer = await ProductModel.findOne({ slug: 'fresh-malai-paneer-200g' }).lean();
    const orderNumber = `CP-I18N-${Date.now().toString().slice(-6)}`;

    await notificationService.dispatchOrderConfirmed({
      orderNumber,
      userId: guShopper._id.toString(),
      itemsCount: 1,
      totalPaise: 9500,
      formattedTotal: '₹95',
      deliveryStreet: 'Navrangpura',
      deliveryCity: 'Ahmedabad',
      deliveryPincode: '800001',
    });

    await new Promise((r) => setTimeout(r, 80));
    const savedNotif = await NotificationModel.findOne({
      userId: guShopper._id,
      notificationId: `order_${orderNumber}_confirmed`,
    }).lean();
    expect(savedNotif?.code).toBe('ORDER_CONFIRMED');
    expect(savedNotif?.title).toContain(`#${orderNumber}`);
    expect(savedNotif?.title).toContain('કન્ફર્મ');

    const order = await OrderModel.create({
      orderNumber,
      userId: guShopper._id,
      merchantId: paneer!.merchantId,
      storeId: 'store_patna_01',
      status: 'CONFIRMED',
      deliverySlot: 'MORNING',
      deliverySlotLabel: 'Morning Slot (6:00 AM – 10:00 AM)',
      targetDeliveryDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      items: [
        {
          productId: paneer!._id,
          name: paneer!.name,
          category: paneer!.category,
          packageSize: paneer!.packageSize,
          packageUnit: paneer!.packageUnit,
          unitPricePaise: paneer!.pricePaise,
          quantity: 1,
          subtotalPaise: paneer!.pricePaise,
        },
      ],
      pricingSnapshot: {
        subtotalPaise: paneer!.pricePaise,
        deliveryFeePaise: 0,
        platformFeePaise: 500,
        taxPaise: 450,
        discountPaise: 0,
        totalPaise: paneer!.pricePaise + 950,
      },
      shippingAddressSnapshot: {
        name: 'Riya Patel',
        phone: guShopper.phone!,
        street: 'Street 4',
        city: 'Patna',
        state: 'Bihar',
        postalCode: '800001',
      },
    });

    const invRes = await request(app)
      .get(`/api/v1/orders/${order._id.toString()}/invoice`)
      .set('Authorization', `Bearer ${guToken}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.language).toBe('gu');
    expect(invRes.body.data.intlLocale).toBe('gu-IN');
    expect(invRes.body.data.items[0].name).toBe('તાજું મલાઈ પનીર');
  });
});
