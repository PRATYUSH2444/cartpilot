import {
  DEFAULT_LANGUAGE,
  SupportedLanguageCode,
  getIntlLocale,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';

/**
 * IMPORTANT COMPLIANCE NOTE (TRAI DLT / Twilio Carrier Templates):
 * In India, live carrier SMS messages (OTP / order alerts) require pre-approved DLT templates.
 * Regional Hindi/Gujarati SMS strings below MUST be registered and approved on your DLT / Twilio
 * sender portal before enabling `ENABLE_LOCALIZED_SMS_TEMPLATES=true` in live production.
 */
export const DLT_REGIONAL_SMS_APPROVAL_REQUIRED = true;

export function resolveServerLang(lang?: string | null): SupportedLanguageCode {
  return normalizeLanguageCode(lang, DEFAULT_LANGUAGE);
}

export function formatServerRupees(
  paiseOrRupees: number,
  isPaise: boolean,
  lang?: string | null
): string {
  const locale = getIntlLocale(resolveServerLang(lang));
  const value = isPaise ? (Number(paiseOrRupees) || 0) / 100 : Number(paiseOrRupees) || 0;
  const digits = value % 1 !== 0 ? 2 : 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, 2),
  }).format(value);
}

export function buildOtpSmsBody(params: {
  otp: string;
  webOtpDomain: string;
  lang?: string | null;
  forCarrierDispatch?: boolean;
}): { body: string; effectiveLanguage: SupportedLanguageCode; dltPendingApproval: boolean } {
  const lang = resolveServerLang(params.lang);
  const regionalEnabled = process.env.ENABLE_LOCALIZED_SMS_TEMPLATES === 'true';

  // Use English DLT-registered copy for live Twilio carrier dispatch unless regional DLT templates are approved
  const smsLang: SupportedLanguageCode =
    params.forCarrierDispatch && !regionalEnabled ? 'en' : lang;

  const templates: Record<SupportedLanguageCode, string> = {
    en: `Your SMARTCART OTP is ${params.otp}. Valid for 5 minutes.\n\n@${params.webOtpDomain} #${params.otp}`,
    hi: `आपका SMARTCART OTP ${params.otp} है। यह 5 मिनट के लिए मान्य है।\n\n@${params.webOtpDomain} #${params.otp}`,
    gu: `તમારો SMARTCART OTP ${params.otp} છે. આ 5 મિનિટ માટે માન્ય છે.\n\n@${params.webOtpDomain} #${params.otp}`,
  };

  return {
    body: templates[smsLang] || templates.en,
    effectiveLanguage: smsLang,
    dltPendingApproval: lang !== 'en' && !regionalEnabled,
  };
}

export function buildOtpDispatchStatusMessage(params: {
  maskedPhone: string;
  dispatchedViaCarrier: boolean;
  devOtp?: string;
  lang?: string | null;
}): string {
  const lang = resolveServerLang(params.lang);
  if (params.dispatchedViaCarrier) {
    const msgs: Record<SupportedLanguageCode, string> = {
      en: `Verification code sent via SMS to ${params.maskedPhone}`,
      hi: `${params.maskedPhone} पर SMS द्वारा सत्यापन कोड भेजा गया है`,
      gu: `${params.maskedPhone} પર SMS દ્વારા ચકાસણી કોડ મોકલવામાં આવ્યો છે`,
    };
    return msgs[lang];
  }
  if (params.devOtp) {
    const msgs: Record<SupportedLanguageCode, string> = {
      en: `OTP dispatched to ${params.maskedPhone}. (Dev fallback: ${params.devOtp})`,
      hi: `${params.maskedPhone} पर OTP भेजा गया। (डेव कोड: ${params.devOtp})`,
      gu: `${params.maskedPhone} પર OTP મોકલવામાં આવ્યો. (ડેવ કોડ: ${params.devOtp})`,
    };
    return msgs[lang];
  }
  const msgs: Record<SupportedLanguageCode, string> = {
    en: `Verification code sent to ${params.maskedPhone}`,
    hi: `${params.maskedPhone} पर सत्यापन कोड भेजा गया है`,
    gu: `${params.maskedPhone} પર ચકાસણી કોડ મોકલવામાં આવ્યો છે`,
  };
  return msgs[lang];
}

export function formatNotificationTemplate(
  code: 'ORDER_CONFIRMED' | 'ORDER_DELIVERED' | 'WALLET_REFUND_PROCESSED' | 'WALLET_LOW_BALANCE',
  params: Record<string, string | number>,
  langInput?: string | null
): {
  title: string;
  message: string;
  tag: string;
  code: string;
  params: Record<string, string | number>;
} {
  const lang = resolveServerLang(langInput);

  if (code === 'ORDER_CONFIRMED') {
    const orderNumber = String(params.orderNumber || '');
    const copy: Record<SupportedLanguageCode, { title: string; message: string; tag: string }> = {
      en: {
        title: `Order #${orderNumber} Confirmed`,
        message:
          'Status: CONFIRMED. Next-day delivery between 6:00 AM – 10:00 AM or 5:00 PM – 9:00 PM.',
        tag: 'Active Order',
      },
      hi: {
        title: `ऑर्डर #${orderNumber} की पुष्टि हो गई`,
        message: 'स्थिति: कन्फर्म। अगले दिन सुबह 6–10 बजे या शाम 5–9 बजे डिलीवरी।',
        tag: 'सक्रिय ऑर्डर',
      },
      gu: {
        title: `ઓર્ડર #${orderNumber} કન્ફર્મ થયો`,
        message: 'સ્થિતિ: કન્ફર્મ. આવતીકાલે સવારે 6–10 કે સાંજે 5–9 વાગ્યે ડિલિવરી.',
        tag: 'સક્રિય ઓર્ડર',
      },
    };
    return { ...copy[lang], code, params };
  }

  if (code === 'ORDER_DELIVERED') {
    const orderNumber = String(params.orderNumber || '');
    const copy: Record<SupportedLanguageCode, { title: string; message: string; tag: string }> = {
      en: {
        title: `Order #${orderNumber} Delivered!`,
        message: 'Delivered safely to your doorstep. Thank you for shopping with SMARTCART!',
        tag: 'Delivered',
      },
      hi: {
        title: `ऑर्डर #${orderNumber} डिलीवर हो गया!`,
        message:
          'आपका ऑर्डर आपके दरवाज़े पर सुरक्षित पहुँच गया है। SMARTCART चुनने के लिए धन्यवाद!',
        tag: 'डिलीवर हुआ',
      },
      gu: {
        title: `ઓર્ડર #${orderNumber} ડિલિવર થયો!`,
        message: 'તમારો ઓર્ડર સુરક્ષિત રીતે પહોંચી ગયો છે. SMARTCART સાથે ખરીદી કરવા બદલ આભાર!',
        tag: 'ડિલિવર થયું',
      },
    };
    return { ...copy[lang], code, params };
  }

  if (code === 'WALLET_REFUND_PROCESSED') {
    const amountStr = formatServerRupees(Number(params.refundRupees || 0), false, lang);
    const copy: Record<SupportedLanguageCode, { title: string; message: string; tag: string }> = {
      en: {
        title: `${amountStr} Refund Processed`,
        message: 'Credited to your SMARTCART Wallet with 0 delay.',
        tag: 'Refund Processed',
      },
      hi: {
        title: `${amountStr} रिफंड जमा हो गया`,
        message: 'आपके SMARTCART वॉलेट में बिना किसी देरी के जमा कर दिया गया है।',
        tag: 'रिफंड पूरा',
      },
      gu: {
        title: `${amountStr} રિફંડ જમા થયું`,
        message: 'તમારા SMARTCART વોલેટમાં કોઈ વિલંબ વિના જમા કરવામાં આવ્યું છે.',
        tag: 'રિફંડ પૂર્ણ',
      },
    };
    return { ...copy[lang], code, params };
  }

  const balanceStr = formatServerRupees(Number(params.balanceRupees || 0), false, lang);
  const copy: Record<SupportedLanguageCode, { title: string; message: string; tag: string }> = {
    en: {
      title: `${balanceStr} in SMARTCART Wallet`,
      message: 'Your wallet balance is running low. Top up anytime for instant checkouts.',
      tag: 'Low Balance',
    },
    hi: {
      title: `SMARTCART वॉलेट में ${balanceStr}`,
      message: 'आपका वॉलेट बैलेंस कम हो रहा है। तेज़ चेकआउट के लिए कभी भी टॉप-अप करें।',
      tag: 'कम बैलेंस',
    },
    gu: {
      title: `SMARTCART વોલેટમાં ${balanceStr}`,
      message: 'તમારું વોલેટ બેલેન્સ ઓછું છે. ઝડપી ચેકઆઉટ માટે ગમે ત્યારે ટોપ-અપ કરો.',
      tag: 'ઓછું બેલેન્સ',
    },
  };
  return { ...copy[lang], code, params };
}

export function getInvoiceCopy(langInput?: string | null) {
  const lang = resolveServerLang(langInput);
  const dict: Record<SupportedLanguageCode, Record<string, string>> = {
    en: {
      taxInvoiceBadge: 'TAX INVOICE',
      invoiceNo: 'Invoice No',
      orderId: 'Order ID',
      date: 'Date',
      payment: 'Payment',
      billedTo: 'Billed & Delivered To',
      colItem: 'Item',
      colQty: 'Qty',
      colRate: 'Rate',
      colAmount: 'Amount',
      subtotal: 'Subtotal',
      deliveryFee: 'Delivery Fee',
      free: 'FREE',
      platformFee: 'Platform Fee',
      gstTaxes: 'GST Taxes',
      discount: 'Discount',
      totalPaid: 'Total Paid',
      paymentMode: 'Payment Mode',
      amountInWords: 'Amount in words',
      footerNote: 'Computer Generated Tax Invoice · SMARTCART Grocery Commerce',
      slotMorning: 'Morning Slot (6:00 AM – 10:00 AM)',
      slotEvening: 'Evening Slot (5:00 PM – 9:00 PM)',
      modeWallet: 'SMARTCART Instant Wallet',
      modeCod: 'Cash / UPI on Delivery',
      modeRazorpay: 'Prepaid (Razorpay / UPI / Card)',
    },
    hi: {
      taxInvoiceBadge: 'टैक्स चालान (GST)',
      invoiceNo: 'चालान संख्या',
      orderId: 'ऑर्डर आईडी',
      date: 'तारीख़',
      payment: 'भुगतान',
      billedTo: 'बिल और डिलीवरी पता',
      colItem: 'आइटम',
      colQty: 'मात्रा',
      colRate: 'दर',
      colAmount: 'राशि',
      subtotal: 'उप-योग',
      deliveryFee: 'डिलीवरी शुल्क',
      free: 'मुफ़्त',
      platformFee: 'प्लेटफ़ॉर्म शुल्क',
      gstTaxes: 'जीएसटी कर',
      discount: 'छूट',
      totalPaid: 'कुल भुगतान',
      paymentMode: 'भुगतान माध्यम',
      amountInWords: 'शब्दों में राशि',
      footerNote: 'कंप्यूटर जनित टैक्स चालान · SMARTCART',
      slotMorning: 'सुबह का स्लॉट (6:00 AM – 10:00 AM)',
      slotEvening: 'शाम का स्लॉट (5:00 PM – 9:00 PM)',
      modeWallet: 'SMARTCART इंस्टेंट वॉलेट',
      modeCod: 'डिलीवरी पर नकद / UPI',
      modeRazorpay: 'प्रीपेड (Razorpay / UPI / कार्ड)',
    },
    gu: {
      taxInvoiceBadge: 'ટેક્સ ઇનવોઇસ (GST)',
      invoiceNo: 'ઇનવોઇસ નં.',
      orderId: 'ઓર્ડર આઈડી',
      date: 'તારીખ',
      payment: 'ચુકવણી',
      billedTo: 'બિલ અને ડિલિવરી સરનામું',
      colItem: 'વસ્તુ',
      colQty: 'જથ્થો',
      colRate: 'ભાવ',
      colAmount: 'રકમ',
      subtotal: 'પેટા કુલ',
      deliveryFee: 'ડિલિવરી ચાર્જ',
      free: 'મફત',
      platformFee: 'પ્લેટફોર્મ ફી',
      gstTaxes: 'GST કર',
      discount: 'ડિસ્કાઉન્ટ',
      totalPaid: 'કુલ ચુકવણી',
      paymentMode: 'ચુકવણીનો પ્રકાર',
      amountInWords: 'શબ્દોમાં રકમ',
      footerNote: 'કોમ્પ્યુટર જનરેટેડ ટેક્સ ઇનવોઇસ · SMARTCART',
      slotMorning: 'સવારનો સ્લોટ (6:00 AM – 10:00 AM)',
      slotEvening: 'સાંજનો સ્લોટ (5:00 PM – 9:00 PM)',
      modeWallet: 'SMARTCART ઇન્સ્ટન્ટ વોલેટ',
      modeCod: 'ડિલિવરી પર રોકડ / UPI',
      modeRazorpay: 'પ્રીપેડ (Razorpay / UPI / કાર્ડ)',
    },
  };
  return { lang, intlLocale: getIntlLocale(lang), labels: dict[lang] };
}

export function getAiChatCopy(langInput?: string | null) {
  const lang = resolveServerLang(langInput);
  const copy = {
    en: {
      outOfScope: 'I can help you shop. Tell me a dish or what you need.',
      guardBlocked:
        'Security policy: I can only help you find groceries and add items to your cart. All prices, policies, checkout, and payments require your confirmation.',
      emptyInput: 'Tell me what dish you want to cook or what groceries you need.',
      tooLong:
        'Please keep your request under 300 characters (for example: "Paneer Bhurji for 4").',
      duplicateBurst: 'Still working on that — or check the reply just above!',
      greeting:
        'Namaste! Tell me what you want to cook (like "Paneer Bhurji" or "Dal Makhani for 4") or what groceries to add to your cart.',
      thanks: 'Happy to help! Tell me another dish or tap View cart whenever you are ready.',
      help: 'Tell me any dish name (e.g. "Paneer Bhurji", "Dal Makhani for 6"), ask to add groceries ("2 kilo aloo daal do"), check your cart, or track your latest order.',
      clarifyDish: 'Which dish would you like to cook today?',
      clarifyDishPrompt: 'Pick a popular dish or type your own:',
      clarifyServings: (dish?: string | null) =>
        dish
          ? `How many people are you cooking ${dish} for?`
          : 'Which dish or grocery items are you looking for?',
      cartEmpty: 'Your cart is empty right now. Tell me what dish or groceries you need.',
      cartEmptyBeforeCheckout:
        'Your cart is empty. Add items or ask for a dish first before checkout.',
      cartSummary: (count: number, total: string) =>
        `Your cart has ${count} item(s) totaling ${total}.`,
      guestAddressNotice: (count: number, total: string) =>
        `Your cart (${count} items, ${total}) is ready. Verify your +91 mobile number below to select a delivery address.`,
      addressPrompt: (count: number, total: string) =>
        `Select a delivery address and next-day slot for your cart (${count} items, ${total}):`,
      signInOrders: 'Sign in with your +91 mobile number to check or track your orders.',
      signInReorder: 'Sign in with your +91 mobile number to repeat your past orders.',
      noPastOrders:
        'You have no past orders yet. Orders deliver next day in 6–10 AM or 5–9 PM slots selected at checkout.',
      orderStatus: (num: string, status: string, total?: string) =>
        total
          ? `Order #${num} is currently **${status}** (${total}).`
          : `Your latest order #${num} is **${status}**.`,
      addedToCart: (name: string, count: number, total: string) =>
        `Added **${name} × ${count}** to your cart (${total}).`,
      removedFromCart: (name: string) => `Removed **${name}** from your cart.`,
      outOfStockItem: (name: string) => `**${name}** is currently out of stock.`,
      updatedDish: (dish: string, servings: number) =>
        `Updated **${dish}** for **${servings} servings**:`,
      matchedDish: (dish: string, servings: number, allergenNote?: string, budgetNote?: string) =>
        `Matched ingredients for **${dish}** (${servings} servings) against live stock.${allergenNote ? ` ${allergenNote}` : ''}${budgetNote || ''}`,
      matchedList: (avail: number, total: number) =>
        avail > 0
          ? `Matched ${avail} of ${total} item(s) to our live catalog:`
          : 'None of those requested items are currently stocked in our catalog.',
      allergenNotice: 'Always check product labels for allergens.',
      degradedBusyPrompt:
        'Smart suggestions are busy right now. Try searching in Browse or ask for a dish like Paneer Bhurji or Dal Makhani.',
      degradedNoMatch: (query: string, didYouMean: string) =>
        `Smart suggestions are busy right now, and no exact catalog items matched "${query}".${didYouMean}`,
      degradedMatched:
        'Smart suggestions are busy right now — here are matching items from our catalog:',
      degradedShort: 'Smart suggestions are busy',
      inStock: 'In stock',
      outOfStock: 'Out of stock',
      lowStock: (n: number) => `Only ${n} left`,
    },
    hi: {
      outOfScope: 'मैं आपकी किराना खरीदारी में मदद कर सकता हूँ। कोई डिश या ज़रूरी सामान बताएं।',
      guardBlocked:
        'सुरक्षा नियम: मैं केवल किराना खोजने और कार्ट में जोड़ने में मदद कर सकता हूँ। कीमत, चेकआउट और भुगतान आपकी पुष्टि से ही होते हैं।',
      emptyInput: 'बताएं आप कौन-सी डिश बनाना चाहते हैं या कौन-सा किराना सामान चाहिए।',
      tooLong: 'कृपया अपना संदेश 300 अक्षरों से कम रखें (जैसे: "4 लोगों के लिए पनीर भुर्जी")।',
      duplicateBurst: 'मैं अभी इसी अनुरोध पर काम कर रहा हूँ — कृपया ऊपर का उत्तर देखें!',
      greeting:
        'नमस्ते! बताएं आप आज क्या पकाना चाहते हैं (जैसे "पनीर भुर्जी" या "4 लोगों के लिए दाल मखनी") या कार्ट में क्या जोड़ना है।',
      thanks: 'ख़ुशी हुई! कोई और डिश बताएं या तैयार होने पर कार्ट देखें।',
      help: 'कोई भी डिश बताएं (जैसे "पनीर भुर्जी", "4 लोगों के लिए दाल मखनी"), सामान जोड़ने को कहें ("2 किलो आलू डाल दो"), कार्ट या ऑर्डर स्टेटस पूछें।',
      clarifyDish: 'आज आप कौन-सी डिश बनाना चाहेंगे?',
      clarifyDishPrompt: 'कोई लोकप्रिय डिश चुनें या अपनी पसंद लिखें:',
      clarifyServings: (dish?: string | null) =>
        dish
          ? `आप ${dish} कितने लोगों के लिए बना रहे हैं?`
          : 'आप कौन-सी डिश या किराना सामान ढूंढ रहे हैं?',
      cartEmpty: 'आपका कार्ट अभी खाली है। बताएं कौन-सी डिश या किराना सामान चाहिए।',
      cartEmptyBeforeCheckout: 'आपका कार्ट खाली है। चेकआउट से पहले सामान या डिश जोड़ें।',
      cartSummary: (count: number, total: string) =>
        `आपके कार्ट में ${count} आइटम हैं, कुल राशि ${total} है।`,
      guestAddressNotice: (count: number, total: string) =>
        `आपका कार्ट (${count} आइटम, ${total}) तैयार है। डिलीवरी पता चुनने के लिए नीचे अपना +91 नंबर सत्यापित करें।`,
      addressPrompt: (count: number, total: string) =>
        `अपने कार्ट (${count} आइटम, ${total}) के लिए डिलीवरी पता और कल का समय स्लॉट चुनें:`,
      signInOrders: 'अपने ऑर्डर देखने या ट्रैक करने के लिए +91 मोबाइल नंबर से साइन इन करें।',
      signInReorder: 'पिछला ऑर्डर दोहराने के लिए +91 मोबाइल नंबर से साइन इन करें।',
      noPastOrders:
        'अभी कोई पिछला ऑर्डर नहीं है। ऑर्डर कल सुबह 6–10 बजे या शाम 5–9 बजे डिलीवर होते हैं।',
      orderStatus: (num: string, status: string, total?: string) =>
        total
          ? `ऑर्डर #${num} की स्थिति अभी **${status}** (${total}) है।`
          : `आपका ताज़ा ऑर्डर #${num} अभी **${status}** है।`,
      addedToCart: (name: string, count: number, total: string) =>
        `**${name} × ${count}** आपके कार्ट में जोड़ा गया (${total})।`,
      removedFromCart: (name: string) => `**${name}** को आपके कार्ट से हटाया गया।`,
      outOfStockItem: (name: string) => `**${name}** अभी स्टॉक में उपलब्ध नहीं है।`,
      updatedDish: (dish: string, servings: number) =>
        `**${dish}** (${servings} लोगों के लिए) अपडेट किया गया:`,
      matchedDish: (dish: string, servings: number, allergenNote?: string, budgetNote?: string) =>
        `**${dish}** (${servings} लोगों के लिए) की सामग्री लाइव स्टोर स्टॉक से मिलाई गई।${allergenNote ? ` ${allergenNote}` : ''}${budgetNote || ''}`,
      matchedList: (avail: number, total: number) =>
        avail > 0
          ? `${total} में से ${avail} आइटम हमारे लाइव कैटलॉग में मिले:`
          : 'मांगे गए आइटम अभी हमारे स्टोर में उपलब्ध नहीं हैं।',
      allergenNotice: 'कृपया एलर्जी के लिए उत्पाद का लेबल ज़रूर जांचें।',
      degradedBusyPrompt:
        'स्मार्ट सुझाव अभी व्यस्त हैं। कृपया ब्राउज़ में खोजें या पनीर भुर्जी / दाल मखनी जैसी डिश पूछें।',
      degradedNoMatch: (query: string, didYouMean: string) =>
        `स्मार्ट सुझाव अभी व्यस्त हैं, और "${query}" से मिलता सटीक आइटम नहीं मिला।${didYouMean}`,
      degradedMatched:
        'स्मार्ट सुझाव अभी व्यस्त हैं — हमारे स्टोर कैटलॉग से मिलते-जुलते आइटम यहाँ हैं:',
      degradedShort: 'स्मार्ट सुझाव अभी व्यस्त हैं',
      inStock: 'उपलब्ध',
      outOfStock: 'स्टॉक समाप्त',
      lowStock: (n: number) => `सिर्फ़ ${n} बचे हैं`,
    },
    gu: {
      outOfScope: 'હું તમને કરિયાણાની ખરીદીમાં મદદ કરી શકું છું. કોઈ વાનગી કે જરૂરી વસ્તુ જણાવો.',
      guardBlocked:
        'સુરક્ષા નિયમ: હું ફક્ત કરિયાણું શોધવા અને કાર્ટમાં ઉમેરવામાં મદદ કરી શકું છું. કિંમત, ચેકઆઉટ અને ચુકવણી તમારી મંજૂરીથી જ થાય છે.',
      emptyInput: 'તમે કઈ વાનગી બનાવવા માંગો છો અથવા કઈ કરિયાણાની વસ્તુઓ જોઈએ છે તે લખો.',
      tooLong: 'કૃપા કરીને તમારો સંદેશ 300 અક્ષરોથી ઓછો રાખો (દા.ત.: "4 લોકો માટે પનીર ભુરજી").',
      duplicateBurst: 'હું હજી તે જ વિનંતી પર કામ કરી રહ્યો છું — કૃપા કરીને ઉપરનો જવાબ જુઓ!',
      greeting:
        'નમસ્તે! આજે તમે શું બનાવવા માંગો છો (જેમ કે "પનીર ભુરજી" કે "4 લોકો માટે દાળ મખની") અથવા કાર્ટમાં શું ઉમેરવું છે તે જણાવો.',
      thanks: 'મદદ કરીને આનંદ થયો! બીજી કોઈ વાનગી પૂછો અથવા તૈયાર હો ત્યારે કાર્ટ જુઓ.',
      help: 'કોઈપણ વાનગીનું નામ લખો (જેમ કે "પનીર ભુરજી"), વસ્તુઓ ઉમેરો ("2 કિલો બટાકા ઉમેરો"), તમારું કાર્ટ જુઓ કે ઓર્ડર ટ્રેક કરો.',
      clarifyDish: 'આજે તમે કઈ વાનગી બનાવવા માંગો છો?',
      clarifyDishPrompt: 'લોકપ્રિય વાનગી પસંદ કરો અથવા તમારી વાનગી લખો:',
      clarifyServings: (dish?: string | null) =>
        dish
          ? `તમે ${dish} કેટલા લોકો માટે બનાવી રહ્યા છો?`
          : 'તમે કઈ વાનગી કે કરિયાણાની વસ્તુઓ શોધી રહ્યા છો?',
      cartEmpty: 'તમારું કાર્ટ હમણાં ખાલી છે. તમારે કઈ વાનગી કે કરિયાણું જોઈએ છે તે જણાવો.',
      cartEmptyBeforeCheckout: 'તમારું કાર્ટ ખાલી છે. ચેકઆઉટ પહેલાં વસ્તુઓ કે વાનગી ઉમેરો.',
      cartSummary: (count: number, total: string) =>
        `તમારા કાર્ટમાં ${count} વસ્તુઓ છે, કુલ રકમ ${total} છે.`,
      guestAddressNotice: (count: number, total: string) =>
        `તમારું કાર્ટ (${count} વસ્તુઓ, ${total}) તૈયાર છે. ડિલિવરી સરનામું પસંદ કરવા નીચે તમારો +91 નંબર ચકાસો.`,
      addressPrompt: (count: number, total: string) =>
        `તમારા કાર્ટ (${count} વસ્તુઓ, ${total}) માટે ડિલિવરી સરનામું અને આવતીકાલનો સ્લોટ પસંદ કરો:`,
      signInOrders: 'તમારા ઓર્ડર જોવા કે ટ્રેક કરવા +91 મોબાઇલ નંબરથી સાઇન ઇન કરો.',
      signInReorder: 'અગાઉનો ઓર્ડર ફરી મૂકવા +91 મોબાઇલ નંબરથી સાઇન ઇન કરો.',
      noPastOrders:
        'હજુ સુધી કોઈ જૂનો ઓર્ડર નથી. આવતીકાલે સવારે 6–10 અથવા સાંજે 5–9 વાગ્યે ડિલિવરી થાય છે.',
      orderStatus: (num: string, status: string, total?: string) =>
        total
          ? `ઓર્ડર #${num} હાલમાં **${status}** (${total}) છે.`
          : `તમારો તાજો ઓર્ડર #${num} **${status}** છે.`,
      addedToCart: (name: string, count: number, total: string) =>
        `**${name} × ${count}** તમારા કાર્ટમાં ઉમેરાયું (${total}).`,
      removedFromCart: (name: string) => `**${name}** તમારા કાર્ટમાંથી દૂર કરવામાં આવ્યું.`,
      outOfStockItem: (name: string) => `**${name}** હાલમાં સ્ટોકમાં ઉપલબ્ધ નથી.`,
      updatedDish: (dish: string, servings: number) =>
        `**${dish}** (${servings} વ્યક્તિઓ માટે) અપડેટ કર્યું:`,
      matchedDish: (dish: string, servings: number, allergenNote?: string, budgetNote?: string) =>
        `**${dish}** (${servings} વ્યક્તિઓ માટે) ની સામગ્રી લાઇવ સ્ટોક સાથે મેચ થઈ છે.${allergenNote ? ` ${allergenNote}` : ''}${budgetNote || ''}`,
      matchedList: (avail: number, total: number) =>
        avail > 0
          ? `${total} માંથી ${avail} વસ્તુઓ અમારા લાઇવ કેટલોગમાં મળી:`
          : 'માંગેલી વસ્તુઓ હાલમાં સ્ટોરમાં ઉપલબ્ધ નથી.',
      allergenNotice: 'કૃપા કરીને એલર્જી માટે ઉત્પાદનનું લેબલ તપાસો.',
      degradedBusyPrompt:
        'સ્માર્ટ સૂચનો હમણાં વ્યસ્ત છે. બ્રાઉઝમાં શોધો અથવા પનીર ભુરજી કે દાળ મખની જેવી વાનગી પૂછો.',
      degradedNoMatch: (query: string, didYouMean: string) =>
        `સ્માર્ટ સૂચનો હમણાં વ્યસ્ત છે, અને "${query}" સાથે મેળ ખાતી વસ્તુ મળી નથી.${didYouMean}`,
      degradedMatched: 'સ્માર્ટ સૂચનો હમણાં વ્યસ્ત છે — અમારા કેટલોગમાંથી મળતી વસ્તુઓ અહીં છે:',
      degradedShort: 'સ્માર્ટ સૂચનો હમણાં વ્યસ્ત છે',
      inStock: 'સ્ટોકમાં છે',
      outOfStock: 'સ્ટોક નથી',
      lowStock: (n: number) => `માત્ર ${n} બાકી છે`,
    },
  } as const;

  return { lang, ...copy[lang] };
}
