import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  X,
  Clock,
  Package,
  MessageSquare,
  Plus,
  Minus,
  ArrowRight,
  TrendingUp,
  Mic,
  MicOff,
} from 'lucide-react';
import { Product, OrderData, CartData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import { EmptyState, ProductImage } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { searchCatalogProducts } from '../../utils/fuzzySearch';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  orders: OrderData[];
  cart?: CartData | null;
  chatSessions: Array<{ _id: string; title: string }>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onUpdateQuantity?: (productId: string, quantity: number) => void;
  onSelectOrder: (order: OrderData) => void;
  onSelectChat: (sessionId: string) => void;
  userId?: string;
  autoStartVoice?: boolean;
}

type SearchFilter = 'ALL' | 'PRODUCTS' | 'CATEGORIES' | 'ORDERS' | 'CHATS';

const POPULAR_CATEGORIES = [
  { label: 'Fresh Vegetables', query: 'VEGETABLES' },
  { label: 'Dairy & Milk', query: 'Milk' },
  { label: 'Atta, Rice & Dal', query: 'Atta' },
  { label: 'Spices & Ghee', query: 'Ghee' },
  { label: 'Snacks & Dry Fruits', query: 'Almonds' },
  { label: 'Bakery & Bread', query: 'Bread' },
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  products,
  orders,
  cart,
  chatSessions,
  onSelectProduct,
  onAddToCart,
  onUpdateQuantity,
  onSelectOrder,
  onSelectChat,
  userId,
  autoStartVoice = false,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const recentStorageKey = userId
    ? `cartpilot_recent_searches_${userId}`
    : 'cartpilot_recent_searches_guest';

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<SearchFilter>('ALL');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(recentStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const {
    isSupported: isVoiceSupported,
    isListening,
    startListening,
  } = useVoiceSearch((text) => {
    setQuery(text);
    setDebouncedQuery(text);
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(recentStorageKey);
      setRecentSearches(saved ? JSON.parse(saved) : []);
    } catch {
      setRecentSearches([]);
    }
  }, [recentStorageKey]);

  useEffect(() => {
    if (isOpen && autoStartVoice && isVoiceSupported && !isListening) {
      startListening();
    }
  }, [isOpen, autoStartVoice]);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedQuery(query);
    }, 150);
    return () => clearTimeout(id);
  }, [query]);

  const recordSearchTerm = (term: string) => {
    const clean = term.trim();
    if (!clean || clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        8
      );
      try {
        localStorage.setItem(recentStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const popularSuggestions = useMemo(() => {
    const items = products
      .filter((p) => p.availableStock > 0)
      .slice(0, 7)
      .map((p) => p.name.split('(')[0].trim());
    return items.length > 0 ? items : ['Milk', 'Tomato', 'Rice', 'Paneer', 'Atta', 'Ghee'];
  }, [products]);

  const matchingProducts = useMemo(() => {
    if (!debouncedQuery.trim()) return [];
    return searchCatalogProducts(products, debouncedQuery, 12);
  }, [products, debouncedQuery]);

  const noResultFallbacks = useMemo(() => {
    return products.filter((p) => p.availableStock > 0).slice(0, 4);
  }, [products]);

  const matchingOrders = useMemo(() => {
    if (!debouncedQuery.trim()) return [];
    const q = debouncedQuery.toLowerCase().trim();
    return orders
      .filter(
        (o) =>
          o.orderNumber?.toLowerCase().includes(q) ||
          o.items?.some((i) => i.name.toLowerCase().includes(q))
      )
      .slice(0, 4);
  }, [orders, debouncedQuery]);

  const matchingChats = useMemo(() => {
    if (!debouncedQuery.trim()) return [];
    const q = debouncedQuery.toLowerCase().trim();
    return chatSessions.filter((s) => s.title.toLowerCase().includes(q)).slice(0, 4);
  }, [chatSessions, debouncedQuery]);

  if (!isOpen) return null;

  const hasAnyResults =
    matchingProducts.length > 0 || matchingOrders.length > 0 || matchingChats.length > 0;
  const activeQueryTrimmed = debouncedQuery.trim();

  const getQtyInCart = (productId: string) =>
    cart?.items?.find((i) => i.productId === productId)?.quantity || 0;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-black/70 flex flex-col justify-start md:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Search groceries and orders"
      >
        <div
          className="w-full max-w-2xl mx-auto h-full md:h-auto md:max-h-[85vh] bg-[var(--bg)] md:rounded-[var(--r-lg)] md:border md:border-[var(--line)] flex flex-col overflow-hidden shadow-[var(--shadow-lg)]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Solid Search Bar */}
          <div className="p-4 border-b border-[var(--line)] bg-[var(--surface)] space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  autoFocus
                  type="text"
                  placeholder={
                    isListening ? 'Listening...' : 'Search atta, milk, tomatoes, orders...'
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim()) {
                      recordSearchTerm(query);
                    }
                  }}
                  className="w-full min-h-[44px] pl-10 pr-20 rounded-[var(--r-md)] bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:outline-none focus:border-[var(--brand)]"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setDebouncedQuery('');
                      }}
                      aria-label="Clear search"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  {isVoiceSupported && (
                    <button
                      type="button"
                      onClick={startListening}
                      aria-label={isListening ? 'Stop voice search' : 'Voice search'}
                      className={`min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                        isListening
                          ? 'bg-[var(--offer-soft)] text-[var(--offer)] animate-pulse'
                          : 'text-[var(--mut)] hover:text-[var(--brand)]'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-3 text-sm font-semibold text-[var(--brand)] hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>

            {/* Filter Pills */}
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {(['ALL', 'PRODUCTS', 'CATEGORIES', 'ORDERS', 'CHATS'] as SearchFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFilter(f)}
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeFilter === f
                      ? 'bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)]'
                      : 'bg-[var(--surface-2)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f.charAt(0) + f.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Search Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {!activeQueryTrimmed ? (
              <>
                {recentSearches.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--mut)]" />
                        Recent searches
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRecentSearches([]);
                          try {
                            localStorage.removeItem(recentStorageKey);
                          } catch {}
                        }}
                        className="min-h-[32px] px-2 text-xs text-[var(--mut)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setQuery(s);
                            setDebouncedQuery(s);
                          }}
                          className="min-h-[36px] px-3.5 rounded-full bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] text-[var(--ink)] text-xs font-medium transition-colors cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-[var(--brand)]" />
                    Popular aisles
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {POPULAR_CATEGORIES.map((cat) => (
                      <button
                        key={cat.label}
                        type="button"
                        onClick={() => {
                          setQuery(cat.query);
                          setDebouncedQuery(cat.query);
                        }}
                        className="min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] text-left transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-[var(--ink)] truncate">
                          {cat.label}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--mut)] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-[var(--mut)]">Trending in store</span>
                  <div className="flex flex-wrap gap-2">
                    {popularSuggestions.map((ps) => (
                      <button
                        key={ps}
                        type="button"
                        onClick={() => {
                          setQuery(ps);
                          setDebouncedQuery(ps);
                        }}
                        className="min-h-[36px] px-3 rounded-full border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--ink-2)] hover:text-[var(--ink)] hover:border-[var(--brand)] cursor-pointer"
                      >
                        {ps}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : !hasAnyResults ? (
              <div className="space-y-5">
                <EmptyState
                  icon={<Search className="w-6 h-6" />}
                  title={`No results for "${activeQueryTrimmed}"`}
                  description="Check the spelling or try one of these popular store items."
                  actionLabel="Clear search"
                  onAction={() => {
                    setQuery('');
                    setDebouncedQuery('');
                  }}
                />
                {noResultFallbacks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--mut)]">Popular picks instead</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {noResultFallbacks.map((p) => (
                        <button
                          key={p._id}
                          type="button"
                          onClick={() => {
                            onSelectProduct(p);
                            onClose();
                          }}
                          className="p-2.5 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface)] flex items-center gap-2.5 text-left hover:border-[var(--brand)] cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-[var(--r-sm)] overflow-hidden bg-[var(--surface-2)] shrink-0">
                            <ProductImage src={p.imageUrl} alt={p.name} category={p.category} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{p.name}</p>
                            <p className="text-[11px] text-[var(--mut)] tabular-nums">
                              {formatRupeesFromPaise(p.pricePaise)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {(activeFilter === 'ALL' ||
                  activeFilter === 'PRODUCTS' ||
                  activeFilter === 'CATEGORIES') && (
                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold text-[var(--ink)] tabular-nums">
                      Products ({matchingProducts.length})
                    </span>
                    {matchingProducts.length === 0 ? (
                      <p className="text-xs text-[var(--mut)]">No matching products found.</p>
                    ) : (
                      <div className="space-y-2">
                        {matchingProducts.map((p) => {
                          const qty = getQtyInCart(p._id);
                          const isOutOfStock = p.availableStock <= 0;
                          return (
                            <div
                              key={p._id}
                              onClick={() => {
                                recordSearchTerm(activeQueryTrimmed);
                                onSelectProduct(p);
                                onClose();
                              }}
                              className="flex items-center justify-between gap-3 p-2.5 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-[var(--r-sm)] bg-[var(--surface-2)] overflow-hidden flex items-center justify-center shrink-0">
                                  <ProductImage
                                    src={p.imageUrl}
                                    alt={p.name}
                                    category={p.category}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <h5 className="font-semibold text-sm text-[var(--ink)] truncate">
                                    {p.name}
                                  </h5>
                                  <p className="text-xs text-[var(--mut)] tabular-nums">
                                    {p.packageSize} {p.packageUnit} ·{' '}
                                    <span className="font-semibold text-[var(--ink)]">
                                      {formatRupeesFromPaise(p.pricePaise)}
                                    </span>
                                  </p>
                                </div>
                              </div>

                              {isOutOfStock ? (
                                <span className="text-xs font-medium text-[var(--mut)] shrink-0">
                                  Out of stock
                                </span>
                              ) : qty > 0 && onUpdateQuantity ? (
                                <div
                                  className="min-h-[40px] inline-flex items-center rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] overflow-hidden shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity of ${p.name}`}
                                    onClick={() => onUpdateQuantity(p._id, qty - 1)}
                                    className="min-w-[32px] min-h-[40px] flex items-center justify-center hover:bg-black/15 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="min-w-[22px] text-center text-xs font-bold tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity of ${p.name}`}
                                    disabled={qty >= p.availableStock}
                                    onClick={() => onUpdateQuantity(p._id, qty + 1)}
                                    className="min-w-[32px] min-h-[40px] flex items-center justify-center hover:bg-black/15 disabled:opacity-40 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    recordSearchTerm(activeQueryTrimmed);
                                    onAddToCart(p._id, 1);
                                  }}
                                  className="min-h-[40px] px-3.5 rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] text-xs font-semibold hover:bg-[var(--brand-hover)] transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Add</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {(activeFilter === 'ALL' || activeFilter === 'ORDERS') &&
                  matchingOrders.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
                      <span className="text-xs font-semibold text-[var(--ink)]">Orders</span>
                      <div className="space-y-2">
                        {matchingOrders.map((o) => (
                          <button
                            key={o._id}
                            type="button"
                            onClick={() => {
                              onSelectOrder(o);
                              onClose();
                            }}
                            className="w-full min-h-[52px] flex items-center justify-between p-3 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Package className="w-4 h-4 text-[var(--info)] shrink-0" />
                              <div className="min-w-0">
                                <span className="font-semibold text-xs text-[var(--ink)] tabular-nums block">
                                  Order #{o.orderNumber}
                                </span>
                                <span className="text-xs text-[var(--mut)] block tabular-nums">
                                  {o.items?.length || 0} {o.items?.length === 1 ? 'item' : 'items'}
                                </span>
                              </div>
                            </div>
                            <span className="text-xs font-semibold text-[var(--info)] flex items-center gap-1 shrink-0">
                              Track <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {(activeFilter === 'ALL' || activeFilter === 'CHATS') &&
                  matchingChats.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
                      <span className="text-xs font-semibold text-[var(--ink)]">Conversations</span>
                      <div className="space-y-2">
                        {matchingChats.map((c) => (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => {
                              onSelectChat(c._id);
                              onClose();
                            }}
                            className="w-full min-h-[48px] flex items-center justify-between p-3 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MessageSquare className="w-4 h-4 text-[var(--brand)] shrink-0" />
                              <span className="text-xs font-medium text-[var(--ink)] truncate">
                                {c.title}
                              </span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[var(--mut)] shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
