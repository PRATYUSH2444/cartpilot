import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  Clock,
  Package,
  MessageSquare,
  Plus,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { Product, OrderData } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import { useScrollLock } from '../../hooks/useScrollLock';
import { EmptyState } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  orders: OrderData[];
  chatSessions: Array<{ _id: string; title: string }>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onSelectOrder: (order: OrderData) => void;
  onSelectChat: (sessionId: string) => void;
}

type SearchFilter = 'ALL' | 'PRODUCTS' | 'CATEGORIES' | 'ORDERS' | 'CHATS';

const POPULAR_SEARCHES = ['Milk', 'Tomato', 'Rice', 'Paneer', 'Atta', 'Bread', 'Ghee'];

const POPULAR_CATEGORIES = [
  'Fresh Vegetables',
  'Breakfast Essentials',
  'Dairy Products',
  'Healthy Snacks',
  'Organic Spices',
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  products,
  orders,
  chatSessions,
  onSelectProduct,
  onAddToCart,
  onSelectOrder,
  onSelectChat,
}) => {
  useScrollLock(isOpen, { onEscape: onClose });
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<SearchFilter>('ALL');
  const [recentSearches, setRecentSearches] = useState<string[]>(['Tomato', 'Milk', 'Paneer']);

  const matchingProducts = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase().trim();
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.aliases?.some((a) => a.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [products, query]);

  const matchingOrders = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase().trim();
    return orders
      .filter(
        (o) =>
          o.orderNumber?.toLowerCase().includes(q) ||
          o.items?.some((i) => i.name.toLowerCase().includes(q))
      )
      .slice(0, 4);
  }, [orders, query]);

  const matchingChats = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase().trim();
    return chatSessions.filter((s) => s.title.toLowerCase().includes(q)).slice(0, 4);
  }, [chatSessions, query]);

  if (!isOpen) return null;

  const hasAnyResults =
    matchingProducts.length > 0 || matchingOrders.length > 0 || matchingChats.length > 0;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex flex-col justify-start md:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Search groceries and orders"
      >
        <div
          className="w-full max-w-2xl mx-auto h-full md:h-auto md:max-h-[85vh] bg-[--bg] md:rounded-[--r-lg] md:border md:border-[--line] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search Bar */}
          <div className="p-4 border-b border-[--line] bg-[--surface] space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[--mut] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  autoFocus
                  type="text"
                  placeholder="Search products, orders, or conversations"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-10 rounded-[--r-sm] bg-[--surface-2] border border-[--line] text-sm text-[--ink] placeholder:text-[--mut] focus:outline-none focus:border-[--brand]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[--mut] hover:text-[--ink] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-3 text-sm font-semibold text-[--brand] hover:underline cursor-pointer"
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
                      ? 'bg-[--brand] text-[--on-brand]'
                      : 'bg-[--surface-2] text-[--mut] hover:text-[--ink]'
                  }`}
                >
                  {f.charAt(0) + f.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Search Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {!query.trim() ? (
              <>
                {recentSearches.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[--ink] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[--mut]" />
                        Recent searches
                      </span>
                      <button
                        type="button"
                        onClick={() => setRecentSearches([])}
                        className="min-h-[32px] px-2 text-xs text-[--mut] hover:text-[--danger] cursor-pointer"
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setQuery(s)}
                          className="min-h-[38px] px-3.5 rounded-full bg-[--surface] border border-[--line] hover:border-[--brand] text-[--ink] text-xs font-medium transition-colors cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-[--ink] flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-[--brand]" />
                    Popular categories
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {POPULAR_CATEGORIES.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setQuery(name)}
                        className="min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-[--r-md] bg-[--surface] border border-[--line] hover:border-[--brand] text-left transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-[--ink] truncate">{name}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[--mut] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-[--mut]">Suggestions</span>
                  <div className="flex flex-wrap gap-2">
                    {POPULAR_SEARCHES.map((ps) => (
                      <button
                        key={ps}
                        type="button"
                        onClick={() => setQuery(ps)}
                        className="min-h-[36px] px-3 rounded-full border border-[--line] bg-[--surface] text-xs text-[--ink-2] hover:text-[--ink] hover:border-[--brand] cursor-pointer"
                      >
                        {ps}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : !hasAnyResults ? (
              <EmptyState
                icon={<Search className="w-6 h-6" />}
                title={`No results for "${query.trim()}"`}
                description="Try searching by product name, category, or order number."
              />
            ) : (
              <>
                {(activeFilter === 'ALL' ||
                  activeFilter === 'PRODUCTS' ||
                  activeFilter === 'CATEGORIES') && (
                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold text-[--ink] tabular-nums">
                      Products ({matchingProducts.length})
                    </span>
                    {matchingProducts.length === 0 ? (
                      <p className="text-xs text-[--mut]">No matching products found.</p>
                    ) : (
                      <div className="space-y-2">
                        {matchingProducts.map((p) => (
                          <div
                            key={p._id}
                            onClick={() => {
                              onSelectProduct(p);
                              onClose();
                            }}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-[--r-md] bg-[--surface] border border-[--line] hover:border-[--brand] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-[--r-sm] bg-[--surface-2] overflow-hidden flex items-center justify-center shrink-0">
                                {p.imageUrl ? (
                                  <img
                                    src={p.imageUrl}
                                    alt={p.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Package className="w-5 h-5 text-[--mut]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <h5 className="font-semibold text-sm text-[--ink] truncate">
                                  {p.name}
                                </h5>
                                <p className="text-xs text-[--mut] tabular-nums">
                                  {p.packageSize} {p.packageUnit} ·{' '}
                                  {formatRupeesFromPaise(p.pricePaise)}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAddToCart(p._id, 1);
                                onClose();
                              }}
                              className="min-h-[40px] px-3.5 rounded-[--r-sm] bg-[--brand] text-[--on-brand] text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(activeFilter === 'ALL' || activeFilter === 'ORDERS') &&
                  matchingOrders.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-[--line]">
                      <span className="text-xs font-semibold text-[--ink]">Orders</span>
                      <div className="space-y-2">
                        {matchingOrders.map((o) => (
                          <button
                            key={o._id}
                            type="button"
                            onClick={() => {
                              onSelectOrder(o);
                              onClose();
                            }}
                            className="w-full min-h-[52px] flex items-center justify-between p-3 rounded-[--r-md] bg-[--surface] border border-[--line] hover:border-[--brand] transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Package className="w-4 h-4 text-[--brand] shrink-0" />
                              <div className="min-w-0">
                                <span className="font-semibold text-xs text-[--ink] tabular-nums block">
                                  Order #{o.orderNumber}
                                </span>
                                <span className="text-xs text-[--mut] block tabular-nums">
                                  {o.items?.length || 0} {o.items?.length === 1 ? 'item' : 'items'}
                                </span>
                              </div>
                            </div>
                            <span className="text-xs font-semibold text-[--brand] flex items-center gap-1 shrink-0">
                              Track <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {(activeFilter === 'ALL' || activeFilter === 'CHATS') &&
                  matchingChats.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-[--line]">
                      <span className="text-xs font-semibold text-[--ink]">Conversations</span>
                      <div className="space-y-2">
                        {matchingChats.map((c) => (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => {
                              onSelectChat(c._id);
                              onClose();
                            }}
                            className="w-full min-h-[48px] flex items-center justify-between p-3 rounded-[--r-md] bg-[--surface] border border-[--line] hover:border-[--brand] transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MessageSquare className="w-4 h-4 text-[--brand] shrink-0" />
                              <span className="text-xs font-medium text-[--ink] truncate">
                                {c.title}
                              </span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[--mut] shrink-0" />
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
