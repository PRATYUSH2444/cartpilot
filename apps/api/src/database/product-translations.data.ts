import { IProductTranslation } from '../modules/catalog/product.model.js';

export interface CuratedProductLocalization {
  hi: Pick<IProductTranslation, 'name' | 'description' | 'unit'>;
  gu: Pick<IProductTranslation, 'name' | 'description' | 'unit'>;
  searchAliases: string[];
}

export const PRODUCT_TRANSLATIONS_BY_SLUG: Record<string, CuratedProductLocalization> = {
  'fresh-malai-paneer-200g': {
    hi: {
      name: 'ताज़ा मलाई पनीर',
      description: 'शुद्ध गाय के दूध से बना मुलायम और ताज़ा मलाई पनीर।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજું મલાઈ પનીર',
      description: 'શુદ્ધ દૂધમાંથી બનાવેલું નરમ અને તાજું મલાઈ પનીર.',
      unit: 'ગ્રામ',
    },
    searchAliases: [
      'पनीर',
      'मलाई पनीर',
      'પનીર',
      'મલાઈ પનીર',
      'malai paneer',
      'chena',
      'chenna',
      'paneer',
    ],
  },
  'fresh-malai-paneer-500g': {
    hi: {
      name: 'ताज़ा मलाई पनीर (फैमिली पैक)',
      description: 'बड़े परिवार के लिए ताज़ा और मुलायम मलाई पनीर।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજું મલાઈ પનીર (ફેમિલી પેક)',
      description: 'મોટા પરિવાર માટે તાજું અને નરમ મલાઈ પનીર.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['पनीर', 'મલાઈ પનીર', 'પનીર', 'paneer family pack', 'paneer'],
  },
  'farm-fresh-cow-milk-1l': {
    hi: {
      name: 'फार्म ताज़ा गाय का दूध',
      description: 'बिना मिलावट, रोज़ का ताज़ा गाय का दूध।',
      unit: 'लीटर',
    },
    gu: {
      name: 'ફાર્મ તાજું ગાયનું દૂધ',
      description: 'ભેળસેળ વગરનું રોજનું તાજું ગાયનું દૂધ.',
      unit: 'લિટર',
    },
    searchAliases: ['दूध', 'गाय का दूध', 'દૂધ', 'ગાયનું દૂધ', 'doodh', 'milk', 'gai ka doodh'],
  },
  'amul-gold-milk-1l': {
    hi: {
      name: 'अमूल गोल्ड फुल क्रीम दूध',
      description: 'गाढ़ा मलाईदार फुल क्रीम दूध, चाय और मिठाइयों के लिए।',
      unit: 'लीटर',
    },
    gu: {
      name: 'અમૂલ ગોલ્ડ ફુલ ક્રીમ દૂધ',
      description: 'ઘટ્ટ અને મલાઈદાર ફુલ ક્રીમ દૂધ, ચા અને મીઠાઈ માટે.',
      unit: 'લિટર',
    },
    searchAliases: [
      'अमूल दूध',
      'फुल क्रीम दूध',
      'दूध',
      'અમૂલ દૂધ',
      'દૂધ',
      'doodh',
      'milk',
      'amul gold',
    ],
  },
  'set-dahi-curd-400g': {
    hi: {
      name: 'जमा हुआ ताज़ा दही (पाउच)',
      description: 'मलाईदार गाढ़ा दही, रायता और कढ़ी के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજું ઘટ્ટ દહીં (પાઉચ)',
      description: 'મલાઈદાર ઘટ્ટ દહીં, રાયતું અને કઢી માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['दही', 'દહીં', 'dahi', 'curd', 'yogurt', 'raita'],
  },
  'amul-salted-butter-100g': {
    hi: {
      name: 'अमूल नमकीन टेबल मक्खन',
      description: 'क्लासिक नमकीन मक्खन, टोस्ट, पाव भाजी और दाल मखनी के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'અમૂલ સોલ્ટેડ બટર (માખણ)',
      description: 'ટોસ્ટ, પાવભાજી અને દાળ મખની માટે અસલી માખણ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मक्खन', 'बटर', 'અમૂલ બટર', 'માખણ', 'makhan', 'butter'],
  },
  'amul-salted-butter-500g': {
    hi: {
      name: 'अमूल मक्खन (फैमिली पैक)',
      description: 'बड़ा 500 ग्राम मक्खन पैक, रसोई और बेकिंग के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'અમૂલ બટર (ફેમિલી પેક)',
      description: 'રસોઈ અને બેકિંગ માટે 500 ગ્રામ મોટું બટર પેક.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मक्खन', 'બટર', 'માખણ', 'makhan', 'butter'],
  },
  'amul-cheese-slices-200g': {
    hi: {
      name: 'अमूल प्रोसेस्ड चीज़ स्लाइस',
      description: 'सैंडविच और बर्गर के लिए क्रीमी चीज़ स्लाइस।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'અમૂલ ચીઝ સ્લાઈસ',
      description: 'સેન્ડવિચ અને બર્ગર માટે ક્રીમી ચીઝ સ્લાઈસ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['चीज़', 'ચીઝ', 'cheese slices', 'cheese'],
  },
  'rolled-oats-gluten-free-1kg': {
    hi: {
      name: 'रोल्ड ओट्स (ग्लूटेन फ्री)',
      description: 'फाइबर से भरपूर साबुत रोल्ड ओट्स, स्वस्थ नाश्ते के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'રોલ્ડ ઓટ્સ (ગ્લુટેન ફ્રી)',
      description: 'ફાઇબરથી ભરપૂર હેલ્ધી નાસ્તા માટે રોલ્ડ ઓટ્સ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['ओट्स', 'ઓટ્સ', 'oats', 'daliya'],
  },
  'fresh-button-mushrooms-200g': {
    hi: {
      name: 'ताज़ा बटन मशरूम',
      description: 'साफ़ और मुलायम बटन मशरूम, मटर मशरूम और करी के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજા બટન મશરૂમ',
      description: 'તાજા અને સાફ બટન મશરૂમ, શાક અને પુલાવ માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मशरूम', 'મશરૂમ', 'mushroom', 'khumb'],
  },
  'fresh-ginger-root-250g': {
    hi: {
      name: 'ताज़ा अदरक',
      description: 'सुगंधित देसी अदरक, चाय और तड़के के लिए।',
      unit: 'ग्राम',
    },
    gu: { name: 'તાજું આદુ', description: 'સુગંધિત તાજું આદુ, ચા અને વઘાર માટે.', unit: 'ગ્રામ' },
    searchAliases: ['अदरक', 'આદુ', 'adrak', 'aadu', 'ginger'],
  },
  'farm-fresh-green-peas-500g': {
    hi: {
      name: 'ताज़ा हरी मटर',
      description: 'मीठे हरे मटर के दाने, मटर पनीर और पुलाव के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજા લીલા વટાણા',
      description: 'મીઠા લીલા વટાણા, મટર પનીર અને પુલાવ માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मटर', 'हरी मटर', 'વટાણા', 'લીલા વટાણા', 'matar', 'vatana', 'peas'],
  },
  'red-onions-nashik-1kg': {
    hi: {
      name: 'लाल प्याज़ (नासिक ताज़ा)',
      description: 'कुरकुरे और तीखे नासिक लाल प्याज़, रोज़ के खाने के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'લાલ ડુંગળી (નાસિક)',
      description: 'તાજી અને સરસ નાસિક લાલ ડુંગળી, રોજિંદા રસોઈ માટે.',
      unit: 'કિગ્રા',
    },
    searchAliases: [
      'प्याज',
      'प्याज़',
      'कांदा',
      'ડુંગળી',
      'કાંદા',
      'pyaz',
      'kanda',
      'dungli',
      'onion',
    ],
  },
  'fresh-potatoes-1kg': {
    hi: {
      name: 'ताज़ा आलू (पहाड़ी)',
      description: 'पतले छिलके वाले ताज़ा पहाड़ी आलू।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'તાજા બટાકા (પહાડી)',
      description: 'પાતળી છાલવાળા તાજા અને સરસ બટાકા.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['आलू', 'બટાકા', 'બટેટા', 'aloo', 'bataka', 'potato'],
  },
  'country-tomatoes-1kg': {
    hi: {
      name: 'देसी लाल टमाटर',
      description: 'रसीले और खट्टे-मीठे देसी टमाटर, ग्रेवी और सलाद के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'દેશી લાલ ટામેટા',
      description: 'રસદાર દેશી ટામેટા, શાકની ગ્રેવી અને સલાડ માટે.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['टमाटर', 'ટામેટા', 'ટમેટા', 'tamatar', 'tameta', 'tomato'],
  },
  'organic-garlic-bulbs-250g': {
    hi: {
      name: 'ऑर्गेनिक लहसुन',
      description: 'तेज़ सुगंध और स्वाद वाला देसी लहसुन।',
      unit: 'ग्राम',
    },
    gu: { name: 'ઓર્ગેનિક લસણ', description: 'તીખા સ્વાદ અને સુગંધવાળું દેશી લસણ.', unit: 'ગ્રામ' },
    searchAliases: ['लहसुन', 'લસણ', 'lahsun', 'lasan', 'garlic'],
  },
  'fresh-mint-leaves-100g': {
    hi: {
      name: 'ताज़ा पुदीना पत्ती',
      description: 'ताज़ा खुशबूदार पुदीना, चटनी और रायता के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજા ફુદીનાના પાન',
      description: 'તાજો સુગંધિત ફુદીનો, ચટણી અને રાયતા માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['पुदीना', 'ફુદીનો', 'pudina', 'fudino', 'mint'],
  },
  'fresh-coriander-leaves-100g': {
    hi: {
      name: 'ताज़ा हरा धनिया',
      description: 'खुशबूदार देसी हरा धनिया, गार्निश और चटनी के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજી લીલી કોથમીર',
      description: 'તાજી સુગંધિત કોથમીર, સજાવટ અને ચટણી માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['धनिया', 'हरा धनिया', 'કોથમીર', 'ધાણા', 'dhaniya', 'kothmir', 'coriander'],
  },
  'green-chillies-200g': {
    hi: { name: 'हरी मिर्च (तेजा)', description: 'तीखी और ताज़ी हरी मिर्च।', unit: 'ग्राम' },
    gu: { name: 'લીલા મરચા (તેજા)', description: 'તીખા અને તાજા લીલા મરચા.', unit: 'ગ્રામ' },
    searchAliases: ['हरी मिर्च', 'मिर्च', 'લીલા મરચા', 'મરચા', 'hari mirch', 'marcha', 'chilli'],
  },
  'baby-spinach-palak-250g': {
    hi: {
      name: 'ताज़ा पालक के पत्ते',
      description: 'मुलायम और साफ़ पालक, पालक पनीर और सूप के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજી પાલક ભાજી',
      description: 'નરમ અને સાફ પાલકના પાન, પાલક પનીર માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['पालक', 'પાલક', 'palak', 'spinach'],
  },
  'fresh-ladyfinger-bhindi-500g': {
    hi: { name: 'ताज़ा भिंडी', description: 'कच्ची और मुलायम हरी भिंडी।', unit: 'ग्राम' },
    gu: { name: 'તાજા ભીંડા', description: 'કૂણા અને તાજા લીલા ભીંડા.', unit: 'ગ્રામ' },
    searchAliases: ['भिंडी', 'ભીંડા', 'bhindi', 'bhinda', 'okra', 'ladyfinger'],
  },
  'red-sweet-carrots-500g': {
    hi: {
      name: 'लाल मीठी गाजर',
      description: 'मीठी और कुरकुरी लाल गाजर, हलवा और सब्ज़ी के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'લાલ મીઠા ગાજર',
      description: 'મીઠા અને તાજા લાલ ગાજર, હલવા અને શાક માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['गाजर', 'ગાજર', 'gajar', 'carrot'],
  },
  'fresh-cauliflower-1pc': {
    hi: { name: 'ताज़ा फूलगोभी', description: 'गठीला और ताज़ा सफेद फूलगोभी।', unit: 'पीस' },
    gu: {
      name: 'તાજું ફૂલકોબીજ',
      description: 'તાજું અને સફેદ ફૂલકોબીજ, આલું-કોબી અને પાવભાજી માટે.',
      unit: 'નંગ',
    },
    searchAliases: ['गोभी', 'फूलगोभी', 'ફૂલકોબીજ', 'કોબી', 'gobi', 'kobi', 'cauliflower'],
  },
  'fresh-green-capsicum-500g': {
    hi: {
      name: 'ताज़ी हरी शिमला मिर्च',
      description: 'कुरकुरी हरी शिमला मिर्च, कड़ाही पनीर और चाइनीज़ के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજા લીલા કેપ્સિકમ (શિમલા મરચા)',
      description: 'કડાઈ પનીર અને ફાસ્ટ ફૂડ માટે તાજા કેપ્સિકમ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['शिमला मिर्च', 'કેપ્સિકમ', 'શિમલા મરચા', 'shimla mirch', 'capsicum'],
  },
  'fresh-juicy-lemons-4pcs': {
    hi: {
      name: 'ताज़ा रसीले नींबू (4 पीस)',
      description: 'रस से भरे ताज़ा पीले नींबू।',
      unit: 'पीस',
    },
    gu: { name: 'તાજા રસદાર લીંબુ (4 નંગ)', description: 'રસથી ભરેલા તાજા લીંબુ.', unit: 'નંગ' },
    searchAliases: ['नींबू', 'લીંબુ', 'nimbu', 'limbu', 'lemon'],
  },
  'shimla-fresh-royal-apples-1kg': {
    hi: { name: 'शिमला रॉयल सेब', description: 'मीठे और कुरकुरे शिमला सेब।', unit: 'किग्रा' },
    gu: { name: 'શિમલા રોયલ સફરજન', description: 'મીઠા અને ક્રંચી શિમલા સફરજન.', unit: 'કિગ્રા' },
    searchAliases: ['सेब', 'સફરજન', 'seb', 'safarjan', 'apple'],
  },
  'cavendish-bananas-1kg': {
    hi: { name: 'ताज़ा पके केले', description: 'मीठे और ऊर्जा से भरपूर पके केले।', unit: 'किग्रा' },
    gu: { name: 'તાજા પાકા કેળા', description: 'મીઠા અને તાજા કેળા.', unit: 'કિગ્રા' },
    searchAliases: ['केला', 'केले', 'કેળા', 'kela', 'kela', 'banana'],
  },
  'fresh-green-grapes-500g': {
    hi: {
      name: 'ताज़ा हरे बिना बीज अंगूर',
      description: 'रसीले और मीठे बिना बीज वाले हरे अंगूर।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'તાજી લીલી બીજ વગરની દ્રાક્ષ',
      description: 'મીઠી અને રસદાર લીલી દ્રાક્ષ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['अंगूर', 'દ્રાક્ષ', 'angoor', 'draksh', 'grapes'],
  },
  'sweet-nagpur-oranges-1kg': {
    hi: {
      name: 'मीठे नागपुर संतरे',
      description: 'ताज़ा और रसीले नागपुर के संतरे।',
      unit: 'किग्रा',
    },
    gu: { name: 'મીઠા નાગપુર સંતરા', description: 'તાજા અને રસદાર નાગપુર સંતરા.', unit: 'કિગ્રા' },
    searchAliases: ['संतरा', 'संतरे', 'સંતરા', 'મોસંબી', 'santra', 'orange'],
  },
  'fresh-ruby-pomegranate-1kg': {
    hi: {
      name: 'ताज़ा लाल अनार',
      description: 'मीठे और लाल दानों वाला ताज़ा अनार।',
      unit: 'किग्रा',
    },
    gu: { name: 'તાજા લાલ દાડમ', description: 'મીઠા અને લાલ દાણાવાળા તાજા દાડમ.', unit: 'કિગ્રા' },
    searchAliases: ['अनार', 'દાડમ', 'anar', 'dadam', 'pomegranate'],
  },
  'thai-guava-amrood-500g': {
    hi: { name: 'थाई अमरूद', description: 'कुरकुरा और मीठा थाई अमरूद।', unit: 'ग्राम' },
    gu: { name: 'થાઈ જામફળ', description: 'મીઠા અને ક્રંચી થાઈ જામફળ.', unit: 'ગ્રામ' },
    searchAliases: ['अमरूद', 'જામફળ', 'amrood', 'jamphal', 'guava'],
  },
  'ripe-honey-papaya-1pc': {
    hi: { name: 'पका मीठा पपीता', description: 'ताज़ा और मीठा पका हुआ पपीता।', unit: 'पीस' },
    gu: {
      name: 'પાકું મીઠું પપૈયું',
      description: 'તાજું અને મધ જેવું મીઠું પપૈયું.',
      unit: 'નંગ',
    },
    searchAliases: ['पपीता', 'પપૈયું', 'papita', 'papaiyu', 'papaya'],
  },
  'valencia-orange-juice-300ml': {
    hi: {
      name: 'कोल्ड प्रेस्ड संतरा जूस',
      description: '100% शुद्ध संतरे का ताज़ा जूस, बिना अतिरिक्त चीनी के।',
      unit: 'मिली',
    },
    gu: {
      name: 'કોલ્ડ પ્રેસ્ડ ઓરેન્જ જ્યુસ',
      description: 'ખાંડ ઉમેર્યા વગરનું 100% શુદ્ધ સંતરાનું જ્યુસ.',
      unit: 'મિલી',
    },
    searchAliases: ['संतरे का जूस', 'जूस', 'જ્યુસ', 'ઓરેન્જ જ્યુસ', 'orange juice', 'juice'],
  },
  'tender-coconut-water-200ml': {
    hi: {
      name: 'ताज़ा नारियल पानी',
      description: 'प्राकृतिक और ताज़गी भरा नारियल पानी।',
      unit: 'मिली',
    },
    gu: {
      name: 'કુદરતી નાળિયેર પાણી',
      description: 'તાજગીભર્યું અને શુદ્ધ નાળિયેર પાણી.',
      unit: 'મિલી',
    },
    searchAliases: ['नारियल पानी', 'નાળિયેર પાણી', 'nariyal pani', 'coconut water'],
  },
  'whole-wheat-brown-bread-400g': {
    hi: {
      name: 'होल व्हीट ब्राउन ब्रेड',
      description: 'साबुत गेहूँ से बनी नरम ब्राउन ब्रेड।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'હોલ વ્હીટ બ્રાઉન બ્રેડ',
      description: 'આખા ઘઉંમાંથી બનાવેલી નરમ બ્રાઉન બ્રેડ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['ब्रेड', 'ब्राउन ब्रेड', 'બ્રેડ', 'બ્રાઉન બ્રેડ', 'bread', 'brown bread'],
  },
  'eggless-butter-pav-6pcs': {
    hi: {
      name: 'एगलेस बटर पाव (6 पीस)',
      description: 'मुलायम और ताज़ा बेकरी पाव, पाव भाजी और वड़ा पाव के लिए।',
      unit: 'पीस',
    },
    gu: {
      name: 'એગલેસ બટર પાવ (6 નંગ)',
      description: 'નરમ અને તાજા પાવ, પાવભાજી અને વડાપાવ માટે.',
      unit: 'નંગ',
    },
    searchAliases: ['पाव', 'બટર પાવ', 'પાવ', 'pav', 'pao'],
  },
  'chakki-whole-wheat-atta-5kg': {
    hi: {
      name: 'चक्की ताज़ा गेहूँ का आटा',
      description: 'मुलायम रोटियों के लिए शुद्ध चक्की पिसा आटा।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'ચક્કી તાજો ઘઉંનો લોટ',
      description: 'નરમ રોટલી માટે શુદ્ધ ચક્કીનો દળેલો ઘઉંનો લોટ.',
      unit: 'કિગ્રા',
    },
    searchAliases: [
      'आटा',
      'गेहूं का आटा',
      'ઘઉંનો લોટ',
      'લોટ',
      'atta',
      'gehu',
      'lot',
      'wheat flour',
    ],
  },
  'pure-chana-sattu-500g': {
    hi: {
      name: 'शुद्ध भुना चना सत्तू',
      description: 'बिहार का पारंपरिक भुने चने का सत्तू, लिट्टी और शरबत के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શુદ્ધ શેકેલા ચણાનો સત્તુ',
      description: 'પારંપરિક ભુનેલા ચણાનો સત્તુ લોટ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['सत्तू', 'ચણાનો સત્તુ', 'sattu', 'chana sattu'],
  },
  'pure-chana-besan-500g': {
    hi: {
      name: 'शुद्ध चना बेसन',
      description: 'बारीक पिसा शुद्ध चना बेसन, कढ़ी, पकौड़े और ढोकले के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શુદ્ધ ચણાનો બેસન (ચણાનો લોટ)',
      description: 'કઢી, ભજીયા અને ઢોકળા માટે બારીક શુદ્ધ ચણાનો લોટ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['बेसन', 'બેસન', 'ચણાનો લોટ', 'besan', 'gram flour'],
  },
  'premium-maida-flour-1kg': {
    hi: {
      name: 'प्रीमियम मैदा',
      description: 'भटूरे, नान और बेकिंग के लिए महीन मैदा।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'પ્રીમિયમ મેંદો',
      description: 'ભટુરા, નાન અને બેકિંગ માટે બારીક મેંદો.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['मैदा', 'મેંદો', 'maida', 'refined flour'],
  },
  'roasted-sooji-rava-500g': {
    hi: {
      name: 'भुनी हुई सूजी / रवा',
      description: 'हलवा, उपमा और इडली के लिए साफ भुनी सूजी।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શેકેલી સોજી / રવો',
      description: 'શીરો, ઉપમા અને ઈડલી માટે સાફ શેકેલો રવો.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['सूजी', 'रवा', 'સોજી', 'રવો', 'sooji', 'suji', 'rava', 'semolina'],
  },
  'royal-aged-basmati-rice-1kg': {
    hi: {
      name: 'रॉयल पुराना बासमती चावल',
      description: 'लंबे दाने और खुशबूदार बासमती चावल, बिरयानी और पुलाव के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'રોયલ જૂના બાસમતી ચોખા',
      description: 'લાંબા દાણા અને સુગંધિત બાસમતી ચોખા, બિરયાની અને પુલાવ માટે.',
      unit: 'કિગ્રા',
    },
    searchAliases: [
      'चावल',
      'बासमती चावल',
      'ચોખા',
      'બાસમતી ચોખા',
      'chawal',
      'chokha',
      'basmati',
      'rice',
    ],
  },
  'thick-poha-flattened-rice-1kg': {
    hi: {
      name: 'मोटा पोहा (चिवड़ा)',
      description: 'कांदा पोहा और नाश्ते के लिए साफ और हल्का पोहा।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'જાડા પૌંઆ',
      description: 'કાંદા પૌંઆ અને નાસ્તા માટે ચોખ્ખા જાડા પૌંઆ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['पोहा', 'પૌંઆ', 'પૌઆ', 'poha', 'paua', 'flattened rice'],
  },
  'unpolished-toor-dal-1kg': {
    hi: {
      name: 'बिना पॉलिश की अरहर (तूर) दाल',
      description: 'प्रोटीन से भरपूर शुद्ध अरहर दाल, रोज़ के दाल-तड़का के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'અનપોલિશ્ડ તુવેર દાળ',
      description: 'રોજિંદા ગુજરાતી દાળ અને તડકા માટે શુદ્ધ તુવેર દાળ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['तूर दाल', 'अरहर दाल', 'દाल', 'તુવેર દાળ', 'દાળ', 'toor dal', 'tuver', 'arhar'],
  },
  'dhuli-moong-dal-1kg': {
    hi: {
      name: 'धुली मूंग दाल',
      description: 'हल्की और पचने में आसान धुली मूंग दाल, खिचड़ी और चीला के लिए।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'મોગર (ધોયેલી) મગની દાળ',
      description: 'ખીચડી અને પૂડલા માટે હલકી મગની દાળ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['मूंग दाल', 'મગની દાળ', 'મગ દાળ', 'moong dal', 'mag dal'],
  },
  'desi-chana-dal-1kg': {
    hi: { name: 'देसी चना दाल', description: 'स्वादिष्ट और पौष्टिक देसी चना दाल।', unit: 'किग्रा' },
    gu: {
      name: 'દેશી ચણાની દાળ',
      description: 'સ્વાદિષ્ટ અને પૌષ્ટિક દેશી ચણાની દાળ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['चना दाल', 'ચણાની દાળ', 'chana dal'],
  },
  'dhuli-urad-dal-1kg': {
    hi: {
      name: 'धुली उड़द दाल (सफेद)',
      description: 'दाल मखनी, इडली और डोसा बैटर के लिए धुली उड़द दाल।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'ધોયેલી અડદ દાળ (સફેદ)',
      description: 'દાળ મખની, ઈડલી અને ઢોસા માટે સફેદ અડદ દાળ.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['उड़द दाल', 'अडद दाल', 'અડદની દાળ', 'અડદ દાળ', 'urad dal', 'adad'],
  },
  'desi-kala-chana-1kg': {
    hi: {
      name: 'देसी काला चना',
      description: 'फाइबर और आयरन से भरपूर साबुत काला चना।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'દેશી કાળા ચણા',
      description: 'ફાઇબર અને પ્રોટીનથી ભરપૂર દેશી કાળા ચણા.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['काला चना', 'चना', 'કાળા ચણા', 'ચણા', 'kala chana', 'chana'],
  },
  'chitra-rajma-1kg': {
    hi: {
      name: 'चित्रा राजमा',
      description: 'जल्दी पकने वाला और मलाईदार चित्रा राजमा।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'ચિત્રા રાજમા',
      description: 'જલ્દી બફાઈ જાય તેવા નરમ ચિત્રા રાજમા.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['राजमा', 'રાજમા', 'rajma', 'kidney beans'],
  },
  'pure-desi-cow-ghee-500ml': {
    hi: {
      name: 'शुद्ध देसी गाय का घी',
      description: 'दानेदार और सुगंधित शुद्ध देसी गाय का घी।',
      unit: 'मिली',
    },
    gu: {
      name: 'શુદ્ધ દેશી ગાયનું ઘી',
      description: 'દાણેદાર અને સુગંધિત શુદ્ધ ગાયનું ઘી.',
      unit: 'મિલી',
    },
    searchAliases: ['घी', 'गाय का घी', 'ઘી', 'ગાયનું ઘી', 'ghee', 'desi ghee'],
  },
  'cold-pressed-mustard-oil-1l': {
    hi: {
      name: 'कच्ची घानी सरसों का तेल',
      description: 'तीखे और शुद्ध स्वाद वाला कच्ची घानी सरसों तेल।',
      unit: 'लीटर',
    },
    gu: {
      name: 'કાચી ઘાણી સરસિયાનું તેલ',
      description: 'અસલી સ્વાદ અને શુદ્ધતાવાળું કાચી ઘાણી સરસિયાનું તેલ.',
      unit: 'લિટર',
    },
    searchAliases: [
      'सरसों का तेल',
      'सरसों तेल',
      'तेल',
      'સરસિયાનું તેલ',
      'તેલ',
      'sarson oil',
      'mustard oil',
      'tel',
    ],
  },
  'fortune-sunflower-oil-1l': {
    hi: {
      name: 'फॉर्च्यून सनलाइट रिफाइंड सूरजमुखी तेल',
      description: 'हल्का और रोज़ के खाने के लिए रिफाइंड तेल।',
      unit: 'लीटर',
    },
    gu: {
      name: 'ફોર્ચ્યુન સનલાઇટ સનફ્લાવર તેલ',
      description: 'રોજની રસોઈ અને તળવા માટે હલકું રિફાઇન્ડ તેલ.',
      unit: 'લિટર',
    },
    searchAliases: [
      'तेल',
      'सूरजमुखी तेल',
      'સનફ્લાવર તેલ',
      'તેલ',
      'sunflower oil',
      'cooking oil',
      'tel',
    ],
  },
  'whole-cumin-seeds-100g': {
    hi: {
      name: 'साबुत जीरा',
      description: 'सुगंधित और साफ़ जीरा, रोज़ के तड़के के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'આખું જીરું',
      description: 'રોજના વઘાર માટે સુગંધિત અને ચોખ્ખું જીરું.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['जीरा', 'જીરું', 'jeera', 'jira', 'cumin'],
  },
  'salem-turmeric-powder-200g': {
    hi: {
      name: 'शुद्ध हल्दी पाउडर',
      description: 'चटक रंग और प्राकृतिक खुशबू वाली शुद्ध हल्दी।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શુદ્ધ હળદર પાવડર',
      description: 'કુદરતી રંગ અને સુગંધવાળી શુદ્ધ હળદર.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['हल्दी', 'હળદર', 'haldi', 'haldar', 'turmeric'],
  },
  'kashmiri-red-chilli-powder-100g': {
    hi: {
      name: 'कश्मीरी लाल मिर्च पाउडर',
      description: 'बढ़िया लाल रंग और हल्के तीखेपन के लिए कश्मीरी मिर्च।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'કાશ્મીરી લાલ મરચું પાવડર',
      description: 'સુંદર લાલ રંગ અને હળવી તીખાશ માટે કાશ્મીરી મરચું.',
      unit: 'ગ્રામ',
    },
    searchAliases: [
      'लाल मिर्च',
      'मिर्च पाउडर',
      'લાલ મરચું',
      'મરચું',
      'lal mirch',
      'marchu',
      'chilli powder',
    ],
  },
  'royal-shahi-garam-masala-100g': {
    hi: {
      name: 'शाही गरम मसाला',
      description: 'भुने हुए खड़े मसालों का सुगंधित गरम मसाला।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'રોયલ શાહી ગરમ મસાલો',
      description: 'શેકેલા આખા મસાલાનો સુગંધિત ગરમ મસાલો.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['गरम मसाला', 'मसाला', 'ગરમ મસાલો', 'મસાલો', 'garam masala', 'masala'],
  },
  'tata-salt-iodized-1kg': {
    hi: {
      name: 'टाटा आयोडीन युक्त नमक',
      description: 'शुद्ध और दानेदार आयोडीन युक्त नमक।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'ટાટા આયોડાઇઝ્ડ મીઠું',
      description: 'શુદ્ધ અને દાણેદાર ટાટા આયોડાઇઝ્ડ મીઠું.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['नमक', 'टाटा नमक', 'મીઠું', 'ટાટા મીઠું', 'namak', 'mithu', 'salt'],
  },
  'pink-himalayan-rock-salt-1kg': {
    hi: {
      name: 'गुलाबी हिमालयन सेंधा नमक',
      description: 'व्रत और रोज़ के उपयोग के लिए शुद्ध सेंधा नमक।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'હિમાલયન સિંધવ મીઠું (રોક સોલ્ટ)',
      description: 'ઉપવાસ અને રોજિંદા વપરાશ માટે શુદ્ધ સિંધવ મીઠું.',
      unit: 'કિગ્રા',
    },
    searchAliases: ['सेंधा नमक', 'नमक', 'સિંધવ મીઠું', 'મીઠું', 'sendha namak', 'rock salt'],
  },
  'pure-raw-forest-honey-250g': {
    hi: {
      name: 'शुद्ध कच्चा जंगली शहद',
      description: 'प्राकृतिक और बिना प्रोसेस किया शुद्ध शहद।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શુદ્ધ કુદરતી જંગલી મધ',
      description: 'પ્રોસેસ કર્યા વગરનું શુદ્ધ કુદરતી મધ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['शहद', 'મધ', 'shahad', 'madh', 'honey'],
  },
  'roasted-peri-peri-makhana-100g': {
    hi: {
      name: 'भुना पेरी-पेरी मखाना',
      description: 'हल्का और कुरकुरा रोस्टेड पेरी-पेरी मखाना स्नैक।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'રોસ્ટેડ પેરી-પેરી મખાના',
      description: 'હળવા અને ક્રિસ્પી શેકેલા પેરી-પેરી મખાના.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मखाना', 'મખાના', 'makhana', 'fox nuts'],
  },
  'gujarati-methi-khakhra-200g': {
    hi: {
      name: 'गुजराती क्रिस्पी मेथी खाखरा',
      description: 'चाय के साथ खाने के लिए कुरकुरा मेथी खाखरा।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'ગુજરાતી ક્રિસ્પી મેથી ખાખરા',
      description: 'ચા સાથે નાસ્તા માટે કુરકુરા મેથી ખાખરા.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['खाखरा', 'मेथी खाखरा', 'ખાખરા', 'મેથી ખાખરા', 'khakhra'],
  },
  'california-almonds-badam-250g': {
    hi: {
      name: 'कैलिफोर्निया बादाम गिरी',
      description: 'कुरकुरे और पौष्टिक कैलिफोर्निया बादाम।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'કેલિફોર્નિયા બદામ',
      description: 'ક્રંચી અને પૌષ્ટિક કેલિફોર્નિયા બદામ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['बादाम', 'બદામ', 'badam', 'almonds'],
  },
  'whole-jumbo-cashews-kaju-250g': {
    hi: {
      name: 'साबुत जंबो काजू',
      description: 'मीठे और मलाईदार साबुत काजू, ग्रेवी और मिठाइयों के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'આખા જમ્બો કાજુ',
      description: 'મીઠા અને ક્રીમી આખા કાજુ, ગ્રેવી અને મીઠાઈ માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['काजू', 'કાજુ', 'kaju', 'cashew'],
  },
  'golden-afghani-kishmish-250g': {
    hi: {
      name: 'सुनहरी अफगानी किशमिश',
      description: 'मीठी और बिना बीज की सुनहरी किशमिश।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'સોનેરી અફઘાની કિસમિસ (દ્રાક્ષ)',
      description: 'મીઠી અને બીજ વગરની સોનેરી સૂકી દ્રાક્ષ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['किशमिश', 'કિસમિસ', 'સૂકી દ્રાક્ષ', 'kishmish', 'raisins'],
  },
  'haldiram-aloo-bhujia-200g': {
    hi: {
      name: 'हल्दीराम आलू भुजिया',
      description: 'तीखी और कुरकुरी हल्दीराम आलू भुजिया नमकीन।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'હલ્દીરામ આલુ ભુજિયા',
      description: 'તીખી અને કુરકુરી હલ્દીરામ આલુ ભુજિયા સેવ.',
      unit: 'ગ્રામ',
    },
    searchAliases: [
      'आलू भुजिया',
      'भुजिया',
      'नमकीन',
      'આલુ ભુજિયા',
      'સેવ',
      'ભુજિયા',
      'bhujia',
      'namkeen',
    ],
  },
  'parle-g-gold-biscuits-250g': {
    hi: {
      name: 'पारले-जी गोल्ड बिस्किट',
      description: 'चाय के साथ खाने के लिए क्लासिक पारले-जी गोल्ड बिस्किट।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'પાર્લે-જી ગોલ્ડ બિસ્કિટ',
      description: 'ચા સાથે માણવા માટે ક્લાસિક પાર્લે-જી ગોલ્ડ બિસ્કિટ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['बिस्किट', 'पारले जी', 'બિસ્કિટ', 'પાર્લે જી', 'biscuit', 'parle'],
  },
  'fresh-idli-dosa-batter-1kg': {
    hi: {
      name: 'ताज़ा इडली और डोसा बैटर',
      description: 'पत्थर पर पिसा ताज़ा इडली-डोसा घोल, बिना किसी प्रिजर्वेटिव के।',
      unit: 'किग्रा',
    },
    gu: {
      name: 'તાજું ઈડલી અને ઢોસાનું ખીરું',
      description: 'પથ્થર પર પીસેલું તાજું ઈડલી-ઢોસાનું ખીરું.',
      unit: 'કિગ્રા',
    },
    searchAliases: [
      'इडली डोसा बैटर',
      'बैटर',
      'ઈડલી ખીરું',
      'ઢોસા ખીરું',
      'idli batter',
      'dosa batter',
    ],
  },
  'organic-sweet-corn-frozen-500g': {
    hi: {
      name: 'ऑर्गेनिक मीठा स्वीट कॉर्न (फ्रोज़न)',
      description: 'मीठे और ताज़ा भुट्टे के दाने, सूप और पिज़्ज़ा के लिए।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'ઓર્ગેનિક સ્વીટ કોર્ન (ફ્રોઝન મકાઈ)',
      description: 'મીઠા અને તાજા મકાઈના દાણા, સૂપ અને સલાડ માટે.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['स्वीट कॉर्न', 'भुट्टा', 'મકાઈ', 'સ્વીટ કોર્ન', 'sweet corn', 'corn'],
  },
  'maggi-masala-noodles-4pack': {
    hi: {
      name: 'मैगी 2-मिनट मसाला नूडल्स (4 पैक)',
      description: 'सबकी पसंदीदा मैगी मसाला नूडल्स का 4-पैक।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'મેગી 2-મિનિટ મસાલા નૂડલ્સ (4 પેક)',
      description: 'સૌની પ્રિય મેગી મસાલા નૂડલ્સનો 4-પેક.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['मैगी', 'नूडल्स', 'મેગી', 'નૂડલ્સ', 'maggi', 'noodles'],
  },
  'pure-neem-aloe-herbal-bathing-soap': {
    hi: {
      name: 'शुद्ध नीम और एलोवेरा हर्बल साबुन',
      description: 'त्वचा की देखभाल के लिए प्राकृतिक नीम और एलोवेरा स्नान साबुन।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'શુદ્ધ લીમડો અને એલોવેરા હર્બલ સાબુ',
      description: 'ત્વચાની સંભાળ માટે કુદરતી લીમડો અને એલોવેરા સાબુ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['साबुन', 'नीम साबुन', 'સાબુ', 'sabun', 'soap'],
  },
  'natural-citrus-floor-cleaner-liquid': {
    hi: {
      name: 'सिट्रस फ्लोर क्लीनर लिक्विड',
      description: 'नींबू की ताज़ा खुशबू वाला फर्श साफ करने का लिक्विड।',
      unit: 'लीटर',
    },
    gu: {
      name: 'સાઇટ્રસ ફ્લોર ક્લીનર લિક્વિડ',
      description: 'લીંબુની તાજી સુગંધ સાથે ફ્લોર સાફ કરવાનું લિક્વિડ.',
      unit: 'લિટર',
    },
    searchAliases: ['फ्लोर क्लीनर', 'ફ્લોર ક્લીનર', 'ફિનાઇલ', 'floor cleaner', 'cleaner'],
  },
  'organic-ragi-baby-cereal-stage-1': {
    hi: {
      name: 'ऑर्गेनिक रागी बेबी सीरियल (स्टेज 1)',
      description: 'शिशुओं के लिए पौष्टिक और आसानी से पचने वाला रागी आहार।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'ઓર્ગેનિક રાગી બેબી સીરિયલ (સ્ટેજ 1)',
      description: 'નાના બાળકો માટે પૌષ્ટિક રાગીનો આહાર.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['बेबी फूड', 'रागी', 'બેબી ફૂડ', 'રાગી', 'baby cereal', 'ragi'],
  },
  'peanut-butter-oats-dog-biscuits': {
    hi: {
      name: 'पीनट बटर और ओट्स डॉग बिस्किट',
      description: 'पालतू कुत्तों के लिए सेहतमंद और स्वादिष्ट बिस्किट।',
      unit: 'ग्राम',
    },
    gu: {
      name: 'પીનટ બટર અને ઓટ્સ ડોગ બિસ્કિટ',
      description: 'પાળતુ કૂતરાઓ માટે હેલ્ધી અને ટેસ્ટી બિસ્કિટ.',
      unit: 'ગ્રામ',
    },
    searchAliases: ['डॉग बिस्किट', 'ડોગ બિસ્કિટ', 'dog biscuits', 'pet treats'],
  },
};

const KEYWORD_GLOSSARY: Array<{
  pattern: RegExp;
  hi: string;
  gu: string;
  aliases: string[];
}> = [
  { pattern: /\bpaneer\b/i, hi: 'पनीर', gu: 'પનીર', aliases: ['पनीर', 'પનીર', 'paneer'] },
  { pattern: /\bmilk\b/i, hi: 'दूध', gu: 'દૂધ', aliases: ['दूध', 'દૂધ', 'doodh', 'milk'] },
  {
    pattern: /\bcurd\b|\bdahi\b/i,
    hi: 'दही',
    gu: 'દહીં',
    aliases: ['दही', 'દહીં', 'dahi', 'curd'],
  },
  {
    pattern: /\bbutter\b/i,
    hi: 'मक्खन',
    gu: 'માખણ',
    aliases: ['मक्खन', 'માખણ', 'makhan', 'butter'],
  },
  { pattern: /\bghee\b/i, hi: 'घी', gu: 'ઘી', aliases: ['घी', 'ઘી', 'ghee'] },
  {
    pattern: /\bonion\b|\bpyaz\b/i,
    hi: 'प्याज़',
    gu: 'ડુંગળી',
    aliases: ['प्याज', 'प्याज़', 'ડુંગળી', 'pyaz', 'onion'],
  },
  {
    pattern: /\btomato\b/i,
    hi: 'टमाटर',
    gu: 'ટામેટા',
    aliases: ['टमाटर', 'ટામેટા', 'tamatar', 'tomato'],
  },
  {
    pattern: /\bpotato\b|\baloo\b/i,
    hi: 'आलू',
    gu: 'બટાકા',
    aliases: ['आलू', 'બટાકા', 'aloo', 'potato'],
  },
  {
    pattern: /\bpeas\b|\bmatar\b/i,
    hi: 'हरी मटर',
    gu: 'લીલા વટાણા',
    aliases: ['मटर', 'વટાણા', 'matar', 'peas'],
  },
  {
    pattern: /\brice\b|\bbasmati\b/i,
    hi: 'चावल',
    gu: 'ચોખા',
    aliases: ['चावल', 'ચોખા', 'chawal', 'rice'],
  },
  { pattern: /\batta\b|\bflour\b/i, hi: 'आटा', gu: 'લોટ', aliases: ['आटा', 'લોટ', 'atta'] },
  { pattern: /\bdal\b|\blentil/i, hi: 'दाल', gu: 'દાળ', aliases: ['दाल', 'દાળ', 'dal'] },
  { pattern: /\boil\b/i, hi: 'तेल', gu: 'તેલ', aliases: ['तेल', 'તેલ', 'tel', 'oil'] },
  { pattern: /\bsalt\b/i, hi: 'नमक', gu: 'મીઠું', aliases: ['नमक', 'મીઠું', 'namak', 'salt'] },
  { pattern: /\bsugar\b/i, hi: 'चीनी', gu: 'ખાંડ', aliases: ['चीनी', 'ખાંડ', 'cheeni', 'sugar'] },
];

export function buildFallbackTranslationsForProduct(product: {
  slug?: string;
  name: string;
  description?: string;
  packageUnit?: string;
  aliases?: string[];
}): {
  translations: Record<'en' | 'hi' | 'gu', IProductTranslation>;
  searchAliases: string[];
} {
  const curated = product.slug ? PRODUCT_TRANSLATIONS_BY_SLUG[product.slug] : undefined;
  if (curated) {
    return {
      translations: {
        en: {
          name: product.name,
          description: product.description || product.name,
          unit: product.packageUnit || 'PIECE',
          needsApproval: false,
          source: 'SEED',
        },
        hi: {
          ...curated.hi,
          needsApproval: false,
          source: 'SEED',
        },
        gu: {
          ...curated.gu,
          needsApproval: false,
          source: 'SEED',
        },
      },
      searchAliases: Array.from(
        new Set(
          [...(product.aliases || []), ...curated.searchAliases]
            .map((s) => s.toLowerCase().trim())
            .filter(Boolean)
        )
      ),
    };
  }

  // Deterministic glossary fallback for custom SKUs added without curated seed entry
  let hiName = product.name;
  let guName = product.name;
  const derivedAliases = new Set<string>(product.aliases || []);

  for (const term of KEYWORD_GLOSSARY) {
    if (term.pattern.test(product.name)) {
      if (hiName === product.name) hiName = `${product.name} (${term.hi})`;
      if (guName === product.name) guName = `${product.name} (${term.gu})`;
      term.aliases.forEach((a) => derivedAliases.add(a));
    }
  }

  return {
    translations: {
      en: {
        name: product.name,
        description: product.description || product.name,
        unit: product.packageUnit || 'PIECE',
        needsApproval: false,
        source: 'SEED',
      },
      hi: {
        name: hiName,
        description: product.description || product.name,
        needsApproval: true,
        source: 'AI_DRAFT',
      },
      gu: {
        name: guName,
        description: product.description || product.name,
        needsApproval: true,
        source: 'AI_DRAFT',
      },
    },
    searchAliases: Array.from(derivedAliases)
      .map((s) => s.toLowerCase().trim())
      .filter(Boolean),
  };
}
