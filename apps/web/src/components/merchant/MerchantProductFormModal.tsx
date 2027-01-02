import React, { useState, useEffect } from 'react';
import { Check, Image as ImageIcon, Sparkles, Globe } from 'lucide-react';
import { Product } from './types';
import { API_BASE } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  productToEdit?: Product | null;
  onSubmit: (formData: any) => Promise<void>;
  isSubmitting: boolean;
}

type FormSection =
  'basic' | 'media' | 'category' | 'pricing' | 'variants' | 'inventory' | 'additional';

export const MerchantProductFormModal: React.FC<ProductFormModalProps> = ({
  isOpen,
  onClose,
  productToEdit,
  onSubmit,
  isSubmitting,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const { authFetch } = useAuth();

  const [activeSection, setActiveSection] = useState<FormSection>('basic');
  const [translationLangTab, setTranslationLangTab] = useState<'en' | 'hi' | 'gu'>('en');
  const [isDraftingTranslations, setIsDraftingTranslations] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [hiName, setHiName] = useState('');
  const [hiDescription, setHiDescription] = useState('');
  const [guName, setGuName] = useState('');
  const [guDescription, setGuDescription] = useState('');
  const [searchAliases, setSearchAliases] = useState('');
  const [draftNeedsApproval, setDraftNeedsApproval] = useState(false);
  const [brand, setBrand] = useState('Fresh Greens');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [isOrganic, setIsOrganic] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [category, setCategory] = useState('FRUITS_VEGETABLES');
  const [subcategory, setSubcategory] = useState('Vegetables');
  const [aliases, setAliases] = useState('');
  const [supplyPriceRupees, setSupplyPriceRupees] = useState('');
  const [packageSize, setPackageSize] = useState('500');
  const [packageUnit, setPackageUnit] = useState('G');
  const [shelfLifeDays, setShelfLifeDays] = useState('7');

  useEffect(() => {
    if (productToEdit) {
      setName(productToEdit.name);
      setBrand(productToEdit.brand || '');
      setDescription(productToEdit.description || '');
      setCategory(productToEdit.category || 'FRUITS_VEGETABLES');
      setSupplyPriceRupees(
        (((productToEdit.supplyPricePaise ?? productToEdit.pricePaise) || 0) / 100).toString()
      );
      setPackageSize((productToEdit.packageSize || 500).toString());
      setPackageUnit(productToEdit.packageUnit || 'G');
      setShelfLifeDays((productToEdit.shelfLifeDays || 7).toString());
      setImageUrl(productToEdit.imageUrl || '');
      setAliases((productToEdit.aliases || []).join(', '));
      setSearchAliases((productToEdit.searchAliases || []).join(', '));
      setHiName(productToEdit.translations?.hi?.name || '');
      setHiDescription(productToEdit.translations?.hi?.description || '');
      setGuName(productToEdit.translations?.gu?.name || '');
      setGuDescription(productToEdit.translations?.gu?.description || '');
      setDraftNeedsApproval(
        Boolean(
          productToEdit.translations?.hi?.needsApproval ||
          productToEdit.translations?.gu?.needsApproval
        )
      );
      setSku(productToEdit.slug || '');
    } else {
      setName('');
      setBrand('');
      setDescription('');
      setHiName('');
      setHiDescription('');
      setGuName('');
      setGuDescription('');
      setSearchAliases('');
      setDraftNeedsApproval(false);
      setCategory('FRUITS_VEGETABLES');
      setSupplyPriceRupees('');
      setPackageSize('500');
      setPackageUnit('G');
      setShelfLifeDays('7');
      setImageUrl('');
      setAliases('');
      setSku('');
    }
    setTranslationLangTab('en');
    setActiveSection('basic');
  }, [productToEdit, isOpen]);

  if (!isOpen) return null;

  const handleGenerateTranslationDraft = async () => {
    if (!name.trim() || isDraftingTranslations) return;
    setIsDraftingTranslations(true);
    try {
      const aliasArr = aliases
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);
      const res = await authFetch(`${API_BASE}/supply/products/draft-translations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          packageUnit,
          aliases: aliasArr,
        }),
      });
      const json = await res.json();
      if (res.ok && json?.data?.translations) {
        const t = json.data.translations;
        if (t.hi?.name) setHiName(t.hi.name);
        if (t.hi?.description) setHiDescription(t.hi.description);
        if (t.gu?.name) setGuName(t.gu.name);
        if (t.gu?.description) setGuDescription(t.gu.description);
        if (Array.isArray(json.data.searchAliases)) {
          setSearchAliases(json.data.searchAliases.join(', '));
        }
        setDraftNeedsApproval(true);
      }
    } catch {
      // Non-blocking
    } finally {
      setIsDraftingTranslations(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supplyPricePaise = Math.round(parseFloat(supplyPriceRupees || '0') * 100);
    const size = parseFloat(packageSize || '1');
    const shelfLife = Math.max(1, parseInt(shelfLifeDays || '7', 10));
    const aliasesList = aliases
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    const searchAliasesList = searchAliases
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);

    const translationsPayload: Record<string, any> = {
      en: {
        name: name.trim(),
        description: (description || name).trim(),
        needsApproval: false,
        source: 'HUMAN',
      },
    };
    if (hiName.trim()) {
      translationsPayload.hi = {
        name: hiName.trim(),
        description: hiDescription.trim() || hiName.trim(),
        needsApproval: draftNeedsApproval,
        source: draftNeedsApproval ? 'AI_DRAFT' : 'HUMAN',
      };
    }
    if (guName.trim()) {
      translationsPayload.gu = {
        name: guName.trim(),
        description: guDescription.trim() || guName.trim(),
        needsApproval: draftNeedsApproval,
        source: draftNeedsApproval ? 'AI_DRAFT' : 'HUMAN',
      };
    }

    await onSubmit({
      name,
      brand: brand.trim() || undefined,
      description: description || name,
      category,
      supplyPricePaise,
      packageSize: size,
      packageUnit,
      shelfLifeDays: shelfLife,
      imageUrl,
      aliases: aliasesList,
      searchAliases: searchAliasesList,
      translations: translationsPayload,
    });
  };

  const sections = [
    { id: 'basic', label: '1. Basic Information', desc: 'Product name, description & brand' },
    { id: 'media', label: '2. Media & Images', desc: 'Upload product display images' },
    { id: 'category', label: '3. Category & Tags', desc: 'Classification and search keywords' },
    {
      id: 'pricing',
      label: '4. Consignment Supply Price',
      desc: 'Wholesale rate & admin approval policy',
    },
    {
      id: 'variants',
      label: '5. Packaging & Shelf Life',
      desc: 'Weight, unit size & expiry window',
    },
    { id: 'inventory', label: '6. Dark Store Governance', desc: 'GRN intake & approval status' },
  ];

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="modal-overlay">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
          onClick={onClose}
        />

        {/* Modal Dialog */}
        <div className="modal-dialog relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 z-10 flex flex-col max-h-[90dvh] animate-in zoom-in-95 duration-200">
          {/* Header */}
          <div className="modal-header px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
            <div>
              <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                {productToEdit ? 'Edit SKU Proposal' : 'Propose New SKU'}
              </h2>
              <p className="text-xs text-slate-400">
                SMARTCART Admin sets live retail pricing upon approval; stock enters via Dark Store
                GRN
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting || !name || !supplyPriceRupees}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isSubmitting ? (
                  <span>Submitting...</span>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{productToEdit ? 'Save Proposal' : 'Submit Proposal'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 2-Column Split: Left navigation + Right Form */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
            {/* Left Vertical Stepper Tabs */}
            <div className="w-full md:w-64 border-r border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 p-3 space-y-1 overflow-y-auto overscroll-contain flex-shrink-0">
              {sections.map((sec) => (
                <button
                  type="button"
                  key={sec.id}
                  onClick={() => setActiveSection(sec.id as FormSection)}
                  className={`w-full text-left p-3 rounded-xl transition-colors cursor-pointer ${
                    activeSection === sec.id
                      ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 font-semibold shadow-xs border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="text-xs font-semibold leading-tight">{sec.label}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">{sec.desc}</div>
                </button>
              ))}
            </div>

            {/* Right Form Content */}
            <form onSubmit={handleSubmit} className="modal-body flex-1 p-6 space-y-5 text-xs">
              {/* 1. Basic Information */}
              {activeSection === 'basic' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Basic Information &amp; Translations
                  </h3>

                  {/* Multilingual EN / HI / GU Tabs + AI Draft Button */}
                  <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { code: 'en', label: 'English' },
                            { code: 'hi', label: 'हिन्दी' },
                            { code: 'gu', label: 'ગુજરાતી' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.code}
                            type="button"
                            onClick={() => setTranslationLangTab(tab.code)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              translationLangTab === tab.code
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={!name.trim() || isDraftingTranslations}
                        onClick={() => void handleGenerateTranslationDraft()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {isDraftingTranslations ? 'Drafting...' : 'Draft HI & GU with AI'}
                        </span>
                      </button>
                    </div>

                    {translationLangTab === 'en' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Product Name (English) *
                          </label>
                          <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Fresh Organic Tomatoes"
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-1 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Description (English)
                          </label>
                          <textarea
                            rows={3}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Farm fresh hand-picked red tomatoes..."
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-1 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                    ) : translationLangTab === 'hi' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            उत्पाद का नाम (हिन्दी)
                          </label>
                          <input
                            type="text"
                            value={hiName}
                            onChange={(e) => {
                              setHiName(e.target.value);
                              setDraftNeedsApproval(false);
                            }}
                            placeholder="उदा. देसी लाल टमाटर"
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            विवरण (हिन्दी)
                          </label>
                          <textarea
                            rows={3}
                            value={hiDescription}
                            onChange={(e) => {
                              setHiDescription(e.target.value);
                              setDraftNeedsApproval(false);
                            }}
                            placeholder="रसीले और ताज़ा देसी टमाटर..."
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            વસ્તુનું નામ (ગુજરાતી)
                          </label>
                          <input
                            type="text"
                            value={guName}
                            onChange={(e) => {
                              setGuName(e.target.value);
                              setDraftNeedsApproval(false);
                            }}
                            placeholder="દા.ત. દેશી લાલ ટામેટા"
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            વર્ણન (ગુજરાતી)
                          </label>
                          <textarea
                            rows={3}
                            value={guDescription}
                            onChange={(e) => {
                              setGuDescription(e.target.value);
                              setDraftNeedsApproval(false);
                            }}
                            placeholder="રસદાર દેશી ટામેટા..."
                            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}

                    <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5" />
                        Search aliases: {searchAliases || 'Add bilingual keywords below'}
                      </span>
                      {draftNeedsApproval && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                          AI draft · pending review
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Brand
                      </label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="e.g. Fresh Greens"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        SKU
                      </label>
                      <input
                        type="text"
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                        placeholder="e.g. FG-TOM-001"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Barcode (Optional)
                      </label>
                      <input
                        type="text"
                        value={barcode}
                        onChange={(e) => setBarcode(e.target.value)}
                        placeholder="8901234567890"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  {/* Product Attributes */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isOrganic}
                        onChange={(e) => setIsOrganic(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Certified Organic
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isFeatured}
                        onChange={(e) => setIsFeatured(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Featured in Best Sellers
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* 2. Media & Images */}
              {activeSection === 'media' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Media & Images
                  </h3>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Primary Image URL
                    </label>
                    <input
                      type="url"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://images.unsplash.com/photo-..."
                      className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>

                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-6 text-center hover:border-emerald-500 transition-colors">
                    <div className="mx-auto w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mb-2">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      High Resolution Product Visual
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Paste an image URL above or drag and drop image files
                    </p>
                    {imageUrl && (
                      <div className="mt-4 inline-block w-24 h-24 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
                        <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3. Category & Tags */}
              {activeSection === 'category' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Category & Classification
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Primary Category *
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="FRUITS_VEGETABLES">Fruits & Vegetables</option>
                        <option value="DAIRY_BREAKFAST">Dairy & Breakfast</option>
                        <option value="ATTA_RICE_DAL">Atta, Rice & Dal</option>
                        <option value="SNACKS_MUNCHIES">Snacks & Munchies</option>
                        <option value="COLD_DRINKS_JUICES">Cold Drinks & Juices</option>
                        <option value="BAKERY">Bakery</option>
                        <option value="MASALA_DRY_FRUITS">Masala & Dry Fruits</option>
                        <option value="HOUSEHOLD_ESSENTIALS">Household Essentials</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Subcategory
                      </label>
                      <input
                        type="text"
                        value={subcategory}
                        onChange={(e) => setSubcategory(e.target.value)}
                        placeholder="e.g. Fresh Greens, Root Vegetables"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Search Aliases &amp; Keywords (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={aliases}
                      onChange={(e) => setAliases(e.target.value)}
                      placeholder="tamatar, tomato, cherry tomato, hybrid tomato"
                      className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Helps SMARTCART AI shopping assistant understand colloquial queries
                    </p>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Multilingual Search Aliases (Devanagari / Gujarati / Phonetic)
                    </label>
                    <input
                      type="text"
                      value={searchAliases}
                      onChange={(e) => setSearchAliases(e.target.value)}
                      placeholder="टमाटर, ટામેટા, टमेटर, tameta, tamatar"
                      className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Auto-populated when you click &quot;Draft HI &amp; GU with AI&quot; in Basic
                      Info
                    </p>
                  </div>
                </div>
              )}

              {/* 4. Pricing */}
              {activeSection === 'pricing' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Consignment Supply Rate
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Wholesale Supply Price (₹) *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={supplyPriceRupees}
                          onChange={(e) => setSupplyPriceRupees(e.target.value)}
                          placeholder="32.00"
                          className="w-full pl-7 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono font-bold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Shopper Selling Price (Admin Controlled)
                      </label>
                      <div className="p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-mono text-slate-500 dark:text-slate-300">
                        {productToEdit?.approvalStatus === 'APPROVED'
                          ? `₹${((productToEdit.pricePaise || 0) / 100).toFixed(2)} (Live Retail Rate)`
                          : 'Set by SMARTCART Admin upon SKU approval'}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                    Under SMARTCART consignment, your earnings are credited per sold unit at the
                    agreed wholesale supply rate minus verified customer returns.
                  </div>
                </div>
              )}

              {/* 5. Variants & Packaging */}
              {activeSection === 'variants' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Packaging, Unit Size &amp; Shelf Life
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Package Size *
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={packageSize}
                        onChange={(e) => setPackageSize(e.target.value)}
                        placeholder="500"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Unit of Measurement *
                      </label>
                      <select
                        value={packageUnit}
                        onChange={(e) => setPackageUnit(e.target.value)}
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="G">Grams (g)</option>
                        <option value="KG">Kilograms (kg)</option>
                        <option value="ML">Millilitres (ml)</option>
                        <option value="L">Litres (L)</option>
                        <option value="PIECE">Pieces / Bunch (pc)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Expected Shelf Life (Days)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={shelfLifeDays}
                        onChange={(e) => setShelfLifeDays(e.target.value)}
                        placeholder="7"
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 6. Dark Store Governance */}
              {activeSection === 'inventory' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-slate-800">
                    Dark Store Governance &amp; Stock Intake
                  </h3>

                  <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                    <p className="font-bold">How stock enters SMARTCART Dark Stores:</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      New SKU proposals start in <strong>PENDING</strong> status with{' '}
                      <strong>0 sellable stock</strong>. Once SMARTCART Admin approves the SKU and
                      sets its live retail price, dispatch batches using{' '}
                      <strong>Dark Store Shipments</strong>. Stock becomes live for shoppers
                      immediately upon GRN receiving dock verification.
                    </p>
                    {productToEdit && (
                      <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50 flex flex-wrap gap-3 text-[11px] font-mono">
                        <span>
                          Approval: <strong>{productToEdit.approvalStatus || 'APPROVED'}</strong>
                        </span>
                        <span>
                          Dark Store On-Hand: <strong>{productToEdit.availableStock}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
