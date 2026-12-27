import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Store,
  User,
  X,
} from 'lucide-react';
import { API_BASE } from '../../config/api';
import { SmartCartCircularLoader } from '../../components/loading';
import { OmsOrder, OmsStoreOption, formatCurrencyPaiseExact } from './oms.types';

interface OmsManualOrderModalProps {
  open: boolean;
  defaultStoreId: string;
  stores: OmsStoreOption[];
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onCreated: (order: OmsOrder) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const OmsManualOrderModal: React.FC<OmsManualOrderModalProps> = ({
  open,
  defaultStoreId,
  stores,
  authFetch,
  onClose,
  onCreated,
  onNotify,
}) => {
  const [storeId, setStoreId] = useState(
    defaultStoreId && defaultStoreId !== 'ALL'
      ? defaultStoreId
      : stores[0]?.storeId || 'store_blr_01'
  );
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<any[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [postalCode, setPostalCode] = useState('560103');
  const [deliverySlot, setDeliverySlot] = useState<'MORNING' | 'EVENING'>('EVENING');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'ONLINE'>('COD');
  const [deliveryNote, setDeliveryNote] = useState('');

  const [catalog, setCatalog] = useState<any[]>([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [cartMap, setCartMap] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<any>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (defaultStoreId && defaultStoreId !== 'ALL') setStoreId(defaultStoreId);
  }, [open, defaultStoreId]);

  const loadCatalog = useCallback(async () => {
    if (!open) return;
    try {
      const qs = storeId ? `&storeId=${encodeURIComponent(storeId)}` : '';
      const res = await authFetch(`${API_BASE}/catalog?limit=80${qs}`);
      if (res.ok) {
        const d = await res.json();
        setCatalog(d.data || []);
      } else {
        setErrorMsg('Failed to load product catalog for selected Dark Store.');
      }
    } catch {
      setErrorMsg('Network error loading product catalog.');
    }
  }, [open, storeId, authFetch]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Customer typeahead
  useEffect(() => {
    if (!open || customerSearch.trim().length < 2) {
      setCustomerResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await authFetch(
          `${API_BASE}/oms/customers?q=${encodeURIComponent(customerSearch.trim())}`
        );
        if (res.ok) {
          const d = await res.json();
          setCustomerResults(d.data || []);
        }
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [open, customerSearch, authFetch]);

  const selectedItems = Object.entries(cartMap)
    .filter(([, qty]) => qty > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));

  // Live server quote
  useEffect(() => {
    if (!open || selectedItems.length === 0) {
      setQuote(null);
      return;
    }
    const t = setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const res = await authFetch(`${API_BASE}/oms/orders/manual/quote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeId,
            pincode: postalCode.trim(),
            items: selectedItems,
          }),
        });
        if (res.ok) {
          const d = await res.json();
          setQuote(d.data);
        }
      } finally {
        setQuoteLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [open, storeId, postalCode, JSON.stringify(selectedItems), authFetch]);

  if (!open) return null;

  const filteredCatalog = catalog.filter((p) => {
    if (!skuSearch.trim()) return true;
    const q = skuSearch.toLowerCase();
    return (
      String(p.name || '')
        .toLowerCase()
        .includes(q) ||
      String(p.category || '')
        .toLowerCase()
        .includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (
      !customerName.trim() ||
      customerPhone.trim().length < 8 ||
      !street.trim() ||
      postalCode.trim().length !== 6
    ) {
      setErrorMsg('Enter customer name, phone, street address, and valid 6-digit PIN code');
      return;
    }
    if (selectedItems.length === 0) {
      setErrorMsg('Select at least 1 product SKU');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`${API_BASE}/oms/orders/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          shippingAddress: {
            name: customerName.trim(),
            phone: customerPhone.trim(),
            street: street.trim(),
            city: city.trim() || 'Bengaluru',
            state: 'Karnataka',
            postalCode: postalCode.trim(),
          },
          deliverySlot,
          paymentMethod,
          deliveryNote: deliveryNote.trim() || undefined,
          items: selectedItems,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(d?.error?.message || 'Failed to place manual desk order');
        return;
      }
      onNotify('success', `Created ${d.data?.orderNumber || 'manual order'} successfully`);
      setCartMap({});
      onCreated(d.data);
    } catch {
      setErrorMsg('Network error placing manual order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 oms-no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="oms-manual-order-title"
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] rounded-2xl border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--oms-line)] flex items-center justify-between shrink-0">
          <div>
            <h2 id="oms-manual-order-title" className="text-sm font-semibold text-[var(--oms-ink)]">
              Create Manual Desk Order
            </h2>
            <p className="text-[11px] text-[var(--oms-muted)]">
              Phone / walk-in order backed by live dark-store stock reservation and server pricing
              quote
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--oms-surface-2)] text-[var(--oms-muted)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--oms-line)] overflow-hidden">
            {/* Left Column: Customer & Delivery */}
            <div className="p-4 oms-scroll space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                  Fulfilment Dark Store
                </label>
                <div className="relative">
                  <Store className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <select
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  >
                    {stores.map((s) => (
                      <option key={s.storeId} value={s.storeId}>
                        {s.name} ({s.storeId})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Lookup Existing Customer */}
              <div className="relative">
                <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                  Search Existing Customer (Name / Phone)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Type at least 2 characters..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  />
                </div>
                {customerResults.length > 0 && (
                  <div className="mt-1 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-surface)] shadow-lg divide-y divide-[var(--oms-line)] max-h-36 oms-scroll">
                    {customerResults.map((c) => (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => {
                          setCustomerName(c.name || '');
                          setCustomerPhone(c.phone || c.defaultAddress?.phone || '');
                          if (c.defaultAddress) {
                            setStreet(c.defaultAddress.street || '');
                            setCity(c.defaultAddress.city || 'Bengaluru');
                            setPostalCode(c.defaultAddress.postalCode || '560103');
                          }
                          setCustomerResults([]);
                          setCustomerSearch('');
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[var(--oms-surface-2)] flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-semibold">{c.name}</span>
                        <span className="font-mono text-[11px] text-[var(--oms-muted)]">
                          {c.phone || c.email}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    Customer Name *
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      required
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    Customer Phone *
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                  Street Address *
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-2.5" />
                  <textarea
                    rows={2}
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Flat / House No., Building, Area"
                    required
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    PIN Code *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)] font-mono"
                  />
                </div>
              </div>

              {quote?.serviceability && (
                <div
                  className={`px-3 py-2 rounded-lg border text-[11px] flex items-center gap-2 ${
                    quote.serviceability.serviceable
                      ? 'border-[var(--oms-ok)]/30 bg-[var(--oms-ok-bg)] text-[var(--oms-ok)]'
                      : 'border-[var(--oms-warn)]/35 bg-[var(--oms-warn-bg)] text-[var(--oms-warn)]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {quote.serviceability.serviceable
                      ? `PIN ${postalCode} serviceable via ${quote.serviceability.storeName || storeId}`
                      : `PIN ${postalCode} not mapped in service zones (check store)`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    Delivery Slot
                  </label>
                  <select
                    value={deliverySlot}
                    onChange={(e) => setDeliverySlot(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  >
                    <option value="MORNING">Morning (6–10 AM)</option>
                    <option value="EVENING">Evening (5–9 PM)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                  >
                    <option value="COD">Cash / UPI on Delivery (COD)</option>
                    <option value="ONLINE">Paid at Counter / Online</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--oms-muted)] mb-1">
                  Delivery Instructions
                </label>
                <input
                  type="text"
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="Optional doorstep instructions..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                />
              </div>
            </div>

            {/* Right Column: Dark Store Catalog Picker + Server Quote */}
            <div className="p-4 flex flex-col min-h-0 gap-3 text-xs overflow-hidden">
              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-[var(--oms-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Search dark store SKUs..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--oms-line)] bg-[var(--oms-canvas)]"
                />
              </div>

              <div className="flex-1 min-h-[180px] oms-scroll space-y-1.5 pr-1">
                {filteredCatalog.map((prod) => {
                  const qty = cartMap[prod._id] || 0;
                  const outOfStock = typeof prod.stock === 'number' && prod.stock <= 0;
                  return (
                    <div
                      key={prod._id}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                        qty > 0
                          ? 'border-[var(--oms-ink)]/40 bg-[var(--oms-surface-2)]'
                          : 'border-[var(--oms-line)] bg-[var(--oms-canvas)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--oms-ink)] truncate">
                          {prod.name}
                        </div>
                        <div className="text-[11px] text-[var(--oms-muted)] font-mono">
                          {prod.packageSize} {prod.packageUnit} ·{' '}
                          {formatCurrencyPaiseExact(prod.pricePaise)}
                          {typeof prod.stock === 'number' && ` · Stock: ${prod.stock}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {qty > 0 ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setCartMap((p) => ({
                                  ...p,
                                  [prod._id]: Math.max(0, (p[prod._id] || 0) - 1),
                                }))
                              }
                              className="p-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-mono font-bold">{qty}</span>
                            <button
                              type="button"
                              disabled={typeof prod.stock === 'number' && qty >= prod.stock}
                              onClick={() =>
                                setCartMap((p) => ({ ...p, [prod._id]: (p[prod._id] || 0) + 1 }))
                              }
                              className="p-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] cursor-pointer disabled:opacity-40"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => setCartMap((p) => ({ ...p, [prod._id]: 1 }))}
                            className="px-2.5 py-1 rounded border border-[var(--oms-line)] bg-[var(--oms-surface)] hover:bg-[var(--oms-accent)] hover:text-[var(--oms-accent-ink)] text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                          >
                            {outOfStock ? 'Out' : '+ Add'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Server Quote Summary */}
              <div className="rounded-xl border border-[var(--oms-line)] bg-[var(--oms-canvas)] p-3 space-y-1 shrink-0">
                <div className="flex items-center justify-between text-[11px] text-[var(--oms-muted)]">
                  <span>Selected SKUs ({selectedItems.length})</span>
                  {quoteLoading && <SmartCartCircularLoader size="sm" />}
                </div>
                {quote?.pricingSnapshot ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-[var(--oms-muted)]">Subtotal</span>
                      <span className="font-mono">
                        {formatCurrencyPaiseExact(quote.pricingSnapshot.subtotalPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--oms-muted)]">Delivery &amp; Tax</span>
                      <span className="font-mono">
                        {formatCurrencyPaiseExact(
                          (quote.pricingSnapshot.deliveryFeePaise || 0) +
                            (quote.pricingSnapshot.taxPaise || 0)
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-sm pt-1 border-t border-[var(--oms-line)]">
                      <span>Quoted Total</span>
                      <span className="font-mono">
                        {formatCurrencyPaiseExact(quote.pricingSnapshot.totalPaise)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-[var(--oms-muted)]">
                    Add items to see server price breakdown
                  </div>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="px-5 py-2 border-t border-[var(--oms-late)]/30 bg-[var(--oms-late-bg)] text-[var(--oms-late)] text-xs font-medium shrink-0">
              {errorMsg}
            </div>
          )}

          <div className="px-5 py-3 border-t border-[var(--oms-line)] bg-[var(--oms-surface)] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[var(--oms-line)] hover:bg-[var(--oms-surface-2)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || selectedItems.length === 0}
              className="px-4 py-2 rounded-lg bg-[var(--oms-accent)] text-[var(--oms-accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {submitting ? (
                <SmartCartCircularLoader size="sm" tone="onDark" />
              ) : (
                <ShoppingCart className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Placing Order...' : 'Place Manual Order'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
