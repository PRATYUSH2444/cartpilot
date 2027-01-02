import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import {
  Menu,
  Plus,
  Send,
  Square,
  Sparkles,
  ArrowDown,
  ArrowRight,
  AlertCircle,
  RotateCcw,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  Check,
} from 'lucide-react';
import { ChatMessage, LampStatus, CartData } from '../../types';
import { ItemsCard, RecalculateParams, RecipeCardLiveSummary } from '../cards/ItemsCard';
import { CartCard } from '../cards/CartCard';
import { ApprovalCard } from '../cards/ApprovalCard';
import { OrderCard } from '../cards/OrderCard';
import { AddressCard } from '../cards/AddressCard';
import { ReviewCard, ReviewCardData, ReviewStockIssue } from '../cards/ReviewCard';
import { PaymentCard } from '../cards/PaymentCard';
import { RulesCard } from '../cards/RulesCard';
import { MandateRules } from '../../types';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';
import { SmartCartAILoader, SmartCartButtonLoader } from '../loading';

interface AIShopScreenProps {
  messages: ChatMessage[];
  isLoading: boolean;
  progressLabel?: string;
  composerText: string;
  setComposerText: (text: string) => void;
  onSendMessage: (text: string) => void;
  onStopGeneration?: () => void;
  onOpenDrawer: () => void;
  onOpenCartDrawer?: () => void;
  onNewChat: () => void;
  onClearChat?: () => void;
  cart: CartData | null;
  onAddToCart?: (productId: string, quantity: number) => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onAddProposedItems: (
    items: Array<{ productId: string; quantity: number }>,
    messageId?: string,
    meta?: { planId?: string; planVersion?: number }
  ) => void | Promise<void>;
  onRecalculateCard?: (params: RecalculateParams) => Promise<void> | void;
  onMarkAlreadyHave?: (
    ingredientKey: string,
    haveIt: boolean,
    messageId?: string
  ) => Promise<void> | void;
  onFeedback?: (messageId: string, rating: 'up' | 'down') => void;
  onClearCart?: () => void;
  onInitiateCheckout?: () => void;
  onProceedToAddress?: () => void;
  onConfirmChatAddress?: (payload: {
    addressId?: string;
    newAddress?: {
      fullName?: string;
      phone?: string;
      houseFlat: string;
      apartmentStreet: string;
      areaLocality: string;
      landmark?: string;
      city: string;
      state: string;
      pincode: string;
      addressType?: 'HOME' | 'WORK' | 'OTHER';
      latitude?: number;
      longitude?: number;
    };
    deliverySlot: string;
    messageId?: string;
  }) => Promise<void>;
  onDetectLiveLocation?: () => Promise<any>;
  onOpenReviewInChat?: (opts?: { couponCode?: string; messageId?: string }) => Promise<void>;
  onAdjustReviewStock?: (stockIssues: ReviewStockIssue[], messageId?: string) => Promise<void>;
  onConfirmChatReviewPay?: (payload: {
    paymentMethod: 'RAZORPAY' | 'WALLET' | 'COD';
    couponCode?: string;
    deliveryNote?: string;
    expectedTotalPaise: number;
    confirmMandateOverride?: boolean;
    messageId?: string;
  }) => Promise<void>;
  onPayChatOrder?: (cardData: Record<string, any>) => Promise<void>;
  onCheckChatPaymentStatus?: (orderId: string) => Promise<void>;
  onCancelChatPayment?: (orderId: string) => Promise<void>;
  onOpenRules?: () => void;
  mandateRules?: MandateRules | null;
  onSelectPreset?: (presetKey: string) => Promise<void>;
  onApplyRemedy?: (action: string, requiredCapPaise?: number) => Promise<void>;
  isAuthenticated?: boolean;
  onRequireLogin?: () => void;
  onTrackOrder?: (order: any) => void;
  onApproveSpending?: (approvalId: string) => void;
  onRejectSpending?: (approvalId: string) => void;
  lampStatus: LampStatus;
  lampReasonCode: string;
  lampReasonText: string;
  isKeyboardOpen?: boolean;
}

const EXAMPLE_PROMPTS = [
  {
    emoji: '🍲',
    label: 'Let’s cook Paneer Bhurji',
    prompt: "Let's cook paneer bhurji for 4",
  },
  {
    emoji: '🍛',
    label: 'Dal Makhani for 4',
    prompt: 'Make dal makhani for 4 servings',
  },
  {
    emoji: '🥔',
    label: '2 kilo aloo aur pyaz',
    prompt: '2 kilo aloo aur 1 kilo pyaz cart mein daal do',
  },
  {
    emoji: '🥗',
    label: 'Masala Oats breakfast',
    prompt: 'Ingredients for masala oats for 2',
  },
];

const PROMPT_CHIPS = [
  "Let's cook paneer bhurji",
  'Dal Makhani for 4',
  '2 kilo aloo aur pyaz daal do',
  'Show my cart',
];

export const AIShopScreen: React.FC<AIShopScreenProps> = ({
  messages,
  isLoading,
  progressLabel,
  composerText,
  setComposerText,
  onSendMessage,
  onStopGeneration,
  onOpenDrawer,
  onOpenCartDrawer,
  onNewChat,
  onClearChat,
  cart,
  onAddToCart,
  onUpdateQuantity,
  onAddProposedItems,
  onRecalculateCard,
  onMarkAlreadyHave,
  onFeedback,
  onClearCart,
  onInitiateCheckout,
  onProceedToAddress,
  onConfirmChatAddress,
  onDetectLiveLocation,
  onOpenReviewInChat,
  onAdjustReviewStock,
  onConfirmChatReviewPay,
  onPayChatOrder,
  onCheckChatPaymentStatus,
  onCancelChatPayment,
  onOpenRules,
  mandateRules,
  onSelectPreset,
  onApplyRemedy,
  isAuthenticated = true,
  onRequireLogin,
  onTrackOrder,
  onApproveSpending,
  onRejectSpending,
  lampStatus,
  lampReasonCode,
  lampReasonText,
  isKeyboardOpen = false,
}) => {
  const { t } = useTranslation(['ai', 'common']);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [usedChips, setUsedChips] = useState<string[]>([]);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [cardSummaries, setCardSummaries] = useState<Record<string, RecipeCardLiveSummary>>({});
  const [visibleCardIds, setVisibleCardIds] = useState<string[]>([]);
  const [stickyAddState, setStickyAddState] = useState<'idle' | 'loading' | 'added' | 'error'>(
    'idle'
  );
  const summaryTriggersRef = useRef<Record<string, () => Promise<boolean>>>({});
  const isNearBottomRef = useRef(true);

  const handleCardSummaryChange = useCallback((summary: RecipeCardLiveSummary) => {
    summaryTriggersRef.current[summary.messageId] = summary.triggerBulkAdd;
    setCardSummaries((prev) => {
      const existing = prev[summary.messageId];
      const nextItemsKey = summary.itemsToBulkAdd
        .map((i) => `${i.productId}:${i.quantity}`)
        .join(',');
      const prevItemsKey = existing
        ? existing.itemsToBulkAdd.map((i) => `${i.productId}:${i.quantity}`).join(',')
        : '';
      if (
        existing &&
        existing.selectedCount === summary.selectedCount &&
        existing.totalIngredientsCount === summary.totalIngredientsCount &&
        existing.totalSelectedPaise === summary.totalSelectedPaise &&
        existing.isBusy === summary.isBusy &&
        existing.dishName === summary.dishName &&
        prevItemsKey === nextItemsKey
      ) {
        return prev;
      }
      return { ...prev, [summary.messageId]: summary };
    });
  }, []);

  useEffect(() => {
    if (messages.length === 0) {
      setConfirmClearChat(false);
      setCardSummaries({});
      setVisibleCardIds([]);
      setStickyAddState('idle');
      summaryTriggersRef.current = {};
    }
  }, [messages.length]);

  // Track which recipe cards are currently inside the viewport of messagesContainerRef
  useEffect(() => {
    const root = messagesContainerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') {
      setVisibleCardIds([]);
      return;
    }

    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-recipe-card-id]'));
    if (targets.length === 0) {
      setVisibleCardIds([]);
      return;
    }

    const visibleSet = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.recipeCardId;
          if (!id) continue;
          if (entry.isIntersecting) {
            visibleSet.add(id);
          } else {
            visibleSet.delete(id);
          }
        }
        // Maintain document message order so the newest visible card controls the sticky bar
        const ordered = messages.map((m) => m.id).filter((id) => visibleSet.has(id));
        setVisibleCardIds(ordered);
      },
      {
        root,
        threshold: 0.05,
        rootMargin: '-24px 0px -24px 0px',
      }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [messages]);

  const activeStickyCardId =
    visibleCardIds.length > 0 ? visibleCardIds[visibleCardIds.length - 1] : null;
  const activeStickyCard = activeStickyCardId ? cardSummaries[activeStickyCardId] || null : null;

  useEffect(() => {
    setStickyAddState('idle');
  }, [activeStickyCardId, activeStickyCard?.selectedCount, activeStickyCard?.totalSelectedPaise]);

  const handleStickyAdd = async () => {
    if (!activeStickyCardId || stickyAddState === 'loading') return;
    const trigger = summaryTriggersRef.current[activeStickyCardId];
    if (!trigger) return;
    setStickyAddState('loading');
    try {
      const ok = await trigger();
      setStickyAddState(ok ? 'added' : 'error');
    } catch {
      setStickyAddState('error');
    }
  };

  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceToBottom <= 80;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom);
  };

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    setShowJumpToLatest(false);
    isNearBottomRef.current = true;
  };

  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]);

  // Auto-resize composer textarea smoothly as user types or when text changes
  useEffect(() => {
    if (composerRef.current) {
      composerRef.current.style.height = '44px';
      const scrollH = composerRef.current.scrollHeight;
      if (composerText.trim()) {
        composerRef.current.style.height = `${Math.min(Math.max(scrollH, 44), 112)}px`;
      }
    }
  }, [composerText]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading && composerText.trim()) {
        onSendMessage(composerText);
        if (composerRef.current) {
          composerRef.current.style.height = '44px';
        }
      }
    }
  };

  const handleChipClick = (chipText: string) => {
    setUsedChips((prev) => [...prev, chipText]);
    onSendMessage(chipText);
  };

  // Helper to determine if timestamp should show (> 5 minutes apart from previous message)
  const shouldShowTimestamp = (currMsg: ChatMessage, prevMsg?: ChatMessage) => {
    if (!prevMsg) return true;
    if (!currMsg.createdAt || !prevMsg.createdAt) {
      return currMsg.timestamp !== prevMsg.timestamp;
    }
    const tCurr =
      typeof currMsg.createdAt === 'number'
        ? currMsg.createdAt
        : new Date(currMsg.createdAt).getTime();
    const tPrev =
      typeof prevMsg.createdAt === 'number'
        ? prevMsg.createdAt
        : new Date(prevMsg.createdAt).getTime();
    if (isNaN(tCurr) || isNaN(tPrev)) return true;
    return Math.abs(tCurr - tPrev) >= 5 * 60 * 1000;
  };

  const renderMessageContent = (msg: ChatMessage, index: number) => {
    const isUser = msg.sender === 'user';
    const prevMsg = index > 0 ? messages[index - 1] : undefined;
    const showTimestamp = shouldShowTimestamp(msg, prevMsg);

    const primaryToolLabel = (() => {
      const tc = msg.toolCalls?.[0];
      if (!tc) return undefined;
      if (tc.toolName === 'resolveRecipe') return 'Recipe & Pantry Match';
      if (tc.toolName === 'searchCatalog') return 'Live Catalog Search';
      if (tc.toolName === 'addCartItem') return 'Cart Updated';
      return tc.toolName;
    })();

    return (
      <div
        key={msg.id}
        className={`flex gap-3 items-start ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
      >
        <div
          className={`flex flex-col gap-1.5 min-w-0 ${
            isUser ? 'items-end max-w-[85%] sm:max-w-[78%]' : 'items-start flex-1 w-full max-w-full'
          }`}
        >
          {msg.isError ? (
            <div className="w-full px-4 py-3 text-[14px] leading-relaxed rounded-[18px] border border-[--danger]/30 bg-[--danger]/10 text-[--ink]">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[--danger] mt-0.5 shrink-0" />
                <div className="space-y-2">
                  <p className="text-[14px] font-medium">{msg.content}</p>
                  {msg.retryText && (
                    <button
                      type="button"
                      onClick={() => onSendMessage(msg.retryText!)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[--danger] hover:opacity-90 text-white text-[13px] font-semibold transition-opacity cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            msg.content &&
            (isUser ? (
              <div className="px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap rounded-[20px] rounded-br-[4px] bg-[var(--ink)] text-[var(--bg)] font-medium">
                <p>
                  {msg.content.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                      <strong key={idx} className="font-semibold">
                        {part.slice(2, -2)}
                      </strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                </p>
              </div>
            ) : (
              <div className="w-full text-[15px] leading-relaxed text-[--ink] whitespace-pre-wrap pt-0.5">
                <p>
                  {msg.content.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                      <strong key={idx} className="font-semibold text-[--ink]">
                        {part.slice(2, -2)}
                      </strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                </p>

                {/* Show tool tag inline only when message has no ItemsCard (ItemsCard renders it inside header) */}
                {msg.cardType !== 'items' && msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.toolCalls.map((tc, idx) => {
                      const label =
                        tc.toolName === 'resolveRecipe'
                          ? 'Recipe & Pantry Match'
                          : tc.toolName === 'searchCatalog'
                            ? 'Live Catalog Search'
                            : tc.toolName === 'addCartItem'
                              ? 'Cart Updated'
                              : tc.toolName;
                      return (
                        <div
                          key={idx}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[--surface] text-[--mut] text-[12px] font-medium border border-[--line]"
                        >
                          <Sparkles className="w-3 h-3 text-[--brand]" />
                          <span>{label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}

          {/* Cards attached to Agent Message */}
          {Boolean(msg.cardType === 'items' && msg.cardData) && (
            <div className="w-full min-w-0 max-w-full">
              <ItemsCard
                messageId={msg.id}
                cardData={msg.cardData as any}
                badgeLabel={primaryToolLabel}
                onAddToCart={(prodId, qty) => {
                  if (onAddToCart) {
                    onAddToCart(prodId, qty);
                  } else {
                    onAddProposedItems([{ productId: prodId, quantity: qty }], msg.id);
                  }
                }}
                onAddAllToCart={onAddProposedItems}
                onRecalculate={onRecalculateCard}
                onMarkAlreadyHave={onMarkAlreadyHave}
                cartItems={cart?.items}
                onUpdateQuantity={onUpdateQuantity}
                isStickyActive={activeStickyCardId === msg.id}
                onSummaryChange={handleCardSummaryChange}
                onOpenCartDrawer={onOpenCartDrawer}
              />
            </div>
          )}

          {Boolean(
            msg.cardType === 'clarification' &&
            Array.isArray((msg.cardData as any)?.options) &&
            (msg.cardData as any).options.length > 0
          ) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(
                (msg.cardData as any).options as Array<string | { label: string; query: string }>
              ).map((opt) => {
                const label = typeof opt === 'string' ? opt : opt.label;
                const query = typeof opt === 'string' ? opt : opt.query;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onSendMessage(query)}
                    className="px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--brand)] text-xs font-semibold text-[var(--ink)] transition-colors cursor-pointer"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {Boolean(msg.cardType === 'cart' && cart) && (
            <div className="w-full">
              <CartCard
                cart={cart!}
                onUpdateQuantity={onUpdateQuantity}
                onRemoveItem={(id) => onUpdateQuantity(id, 0)}
                onClearCart={onClearCart ?? (() => {})}
                onInitiateCheckout={
                  onProceedToAddress ?? onInitiateCheckout ?? onOpenCartDrawer ?? (() => {})
                }
                checkoutLabel={onProceedToAddress ? 'Select delivery address' : undefined}
                lampStatus={lampStatus}
                lampReasonCode={lampReasonCode}
                lampReasonText={lampReasonText}
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'address' && msg.cardData) && (
            <div className="w-full">
              <AddressCard
                messageId={msg.id}
                cardData={msg.cardData as any}
                isAuthenticated={isAuthenticated}
                onRequireLogin={onRequireLogin ?? (() => {})}
                onConfirmAddress={onConfirmChatAddress ?? (async () => {})}
                onDetectLiveLocation={onDetectLiveLocation}
                onContinueToCheckout={
                  onOpenReviewInChat ? () => void onOpenReviewInChat() : onInitiateCheckout
                }
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'review' && msg.cardData) && (
            <div className="w-full">
              <ReviewCard
                messageId={msg.id}
                cardData={msg.cardData as ReviewCardData}
                onChangeAddress={onProceedToAddress}
                onRefreshReview={onOpenReviewInChat}
                onAdjustStock={onAdjustReviewStock}
                onOpenRules={onOpenRules}
                onConfirmAndPay={onConfirmChatReviewPay ?? (async () => {})}
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'payment' && msg.cardData) && (
            <div className="w-full">
              <PaymentCard
                orderId={String((msg.cardData as any)?.orderId || '')}
                orderNumber={String((msg.cardData as any)?.orderNumber || '')}
                razorpayOrderId={String((msg.cardData as any)?.razorpayOrderId || '')}
                amountPaise={Number((msg.cardData as any)?.amountPaise || 0)}
                status={(msg.cardData as any)?.status}
                paymentMethod={(msg.cardData as any)?.paymentMethod}
                items={(msg.cardData as any)?.items}
                pricing={(msg.cardData as any)?.pricing}
                deliveryNote={(msg.cardData as any)?.deliveryNote}
                onVerifySuccess={() => {
                  if (onPayChatOrder) void onPayChatOrder(msg.cardData as Record<string, any>);
                }}
                onCheckStatus={
                  onCheckChatPaymentStatus && (msg.cardData as any)?.orderId
                    ? () => void onCheckChatPaymentStatus(String((msg.cardData as any).orderId))
                    : undefined
                }
                onVerifyFail={
                  onCancelChatPayment && (msg.cardData as any)?.orderId
                    ? () => void onCancelChatPayment(String((msg.cardData as any).orderId))
                    : undefined
                }
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'approval' && msg.cardData) && (
            <div className="w-full">
              <ApprovalCard
                cartTotal={(msg.cardData as any)?.cartTotal || '₹0'}
                reason={(msg.cardData as any)?.reason || 'Autonomy check'}
                cartVersion={(msg.cardData as any)?.cartVersion || 1}
                status={(msg.cardData as any)?.approvalStatus || 'PENDING'}
                approvalHash={(msg.cardData as any)?.approvalHash}
                onApprove={() => {
                  const id = (msg.cardData as any)?.approvalId;
                  if (id && onApproveSpending) onApproveSpending(id);
                }}
                onReject={() => {
                  const id = (msg.cardData as any)?.approvalId;
                  if (id && onRejectSpending) onRejectSpending(id);
                }}
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'order' && msg.cardData) && (
            <div className="w-full">
              <OrderCard
                order={msg.cardData as any}
                onTrackOrder={onTrackOrder}
                isLoading={isLoading}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'rules') && (
            <div className="w-full">
              <RulesCard
                rules={
                  (msg.cardData as any)?.rules ||
                  mandateRules || {
                    maxOrderAmountPaise: 50000,
                    dailyBudgetPaise: 150000,
                    requireApprovalAbovePaise: 50000,
                    autoApproveUpToPaise: 30000,
                    perOrderCapPaise: 100000,
                    dailyCapPaise: 150000,
                  }
                }
                currentCartTotalPaise={cart?.pricing?.totalPaise || 0}
                onSelectPreset={onSelectPreset}
                onApplyRemedy={onApplyRemedy}
              />
            </div>
          )}

          {Boolean(msg.cardType === 'degraded' && msg.cardData) && (
            <div className="w-full rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warn)]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{String((msg.cardData as any)?.notice || 'Showing catalog matches')}</span>
              </div>
              {Array.isArray((msg.cardData as any)?.suggestions) &&
                (msg.cardData as any).suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {((msg.cardData as any).suggestions as string[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onSendMessage(s)}
                        className="px-3 py-1.5 rounded-full bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--ink)] transition-colors cursor-pointer"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )}

          <div className="w-full flex items-center justify-between gap-3 px-0.5 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              {msg.cardType === 'items' ? (
                <span className="text-[12px] text-[--mut]">Live store prices and stock</span>
              ) : (
                showTimestamp && (
                  <span className="text-[12px] text-[--mut] select-none font-sans">
                    {msg.timestamp}
                  </span>
                )
              )}
            </div>
            {!isUser && !msg.isError && msg.id && !msg.id.startsWith('agent-') && onFeedback && (
              <div className="inline-flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onFeedback(msg.id, 'up')}
                  aria-label="Helpful reply"
                  className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-[--surface] transition-colors cursor-pointer ${
                    msg.feedback?.rating === 'up' ? 'text-[--brand]' : 'text-[--mut]'
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(msg.id, 'down')}
                  aria-label="Unhelpful reply"
                  className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-[--surface] transition-colors cursor-pointer ${
                    msg.feedback?.rating === 'down' ? 'text-[--danger]' : 'text-[--mut]'
                  }`}
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const visiblePromptChips = PROMPT_CHIPS.filter((q) => !usedChips.includes(q));
  const shouldShowChips =
    visiblePromptChips.length > 0 && !isLoading && composerText.trim().length === 0;

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[--bg] text-[--ink] relative overflow-hidden">
      {/* Compact Sticky Header (56px) */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-white/10 bg-[var(--header)] text-[var(--header-ink)] shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenDrawer}
            className="min-h-[44px] min-w-[44px] -ml-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Open conversations"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-bold text-[15px] leading-tight truncate text-white">
              {t('ai:assistantTitle')}
            </h2>
            <p className="text-[12px] text-white/75 truncate">{t('ai:assistantSubtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onClearChat && messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearChat((v) => !v)}
              className={`min-h-[40px] min-w-[40px] rounded-full text-[13px] font-medium flex items-center justify-center transition-colors cursor-pointer ${
                confirmClearChat
                  ? 'bg-white/20 text-white border border-white/25'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
              aria-label="Clear chat"
              aria-expanded={confirmClearChat}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onNewChat}
            className="min-h-[38px] px-4 rounded-[var(--r-control)] bg-white/15 hover:bg-white/25 text-white border border-white/15 font-semibold text-[13px] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Inline Clear Confirmation Bar */}
      <AnimatePresence>
        {confirmClearChat && onClearChat && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden border-b border-[--line] bg-[--surface-2] z-20 shrink-0"
            role="alertdialog"
            aria-label="Confirm clear chat"
          >
            <div className="max-w-[720px] mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-[--ink]">Clear this chat?</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmClearChat(false)}
                  className="min-h-[36px] px-3 rounded-[10px] border border-[--line] bg-[--surface] text-[13px] font-semibold text-[--ink-2] hover:text-[--ink] cursor-pointer transition-colors"
                >
                  {t('common:cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClearChat(false);
                    onClearChat();
                  }}
                  className="min-h-[36px] px-3 rounded-[10px] bg-[--danger] text-white text-[13px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                >
                  {t('ai:clearChat')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Messages Canvas (max-w-720px) ──────────────────────────────────── */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain overflow-x-hidden px-4 py-4 space-y-5 relative"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto text-center py-8 space-y-5">
            <div className="w-12 h-12 rounded-[16px] bg-[--surface] border border-[--line] text-[--brand] flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-bold text-[20px] leading-snug text-[--ink]">
                How can SMARTCART help you today?
              </h3>
              <p className="text-[14px] text-[--mut] max-w-xs mx-auto">
                Ask for any dish, grocery list, or weekly staples and pick exact packs to add.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full pt-1">
              {EXAMPLE_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onSendMessage(p.prompt)}
                  className="min-h-[52px] flex items-center gap-3 p-3 rounded-[16px] bg-[--surface] border border-[--line] hover:border-[--brand]/50 text-left transition-colors cursor-pointer"
                >
                  <span className="text-[18px] shrink-0">{p.emoji}</span>
                  <span className="text-[13px] font-semibold text-[--ink-2] leading-snug">
                    {p.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-[720px] mx-auto w-full space-y-5">
            {messages.map(renderMessageContent)}

            {isLoading && (
              <div className="flex-1 min-w-0 space-y-3">
                <SmartCartAILoader
                  message={
                    progressLabel ? `${progressLabel}...` : 'Finding fresh products for you...'
                  }
                />

                {/* Recipe-card-shaped calm skeleton matching ItemsCard */}
                <div
                  className="w-full rounded-[22px] bg-[--surface] border border-[--line] p-4 space-y-3"
                  aria-hidden="true"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[--line]">
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-40 rounded-[8px] bg-[--surface-2] motion-safe:animate-pulse" />
                      <div className="h-3 w-28 rounded-[8px] bg-[--surface-2] motion-safe:animate-pulse" />
                    </div>
                  </div>
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center justify-between gap-3 py-1.5">
                      <div className="flex items-center gap-3 flex-1">
                        <div className="w-5 h-5 rounded-[6px] bg-[--surface-2] shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-3.5 w-32 rounded-[6px] bg-[--surface-2] motion-safe:animate-pulse" />
                          <div className="h-3 w-24 rounded-[6px] bg-[--surface-2] motion-safe:animate-pulse" />
                        </div>
                      </div>
                      <div className="h-8 w-20 rounded-full bg-[--surface-2] motion-safe:animate-pulse shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Floating Jump to Latest button */}
        {showJumpToLatest && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="sticky bottom-3 ml-auto mr-2 flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-[--surface] border border-[--line] text-[13px] font-semibold text-[--ink] shadow-md hover:bg-[--surface-2] transition-colors cursor-pointer z-20"
            aria-label="Jump to latest message"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[--brand] animate-pulse" />
            <span>Jump to latest</span>
            <ArrowDown className="w-3.5 h-3.5 text-[--mut]" />
          </button>
        )}
      </div>

      {/* ── Floating Pill Sticky Recipe Bar OR Mobile Fallback Cart Bar ────── */}
      <AnimatePresence>
        {activeStickyCard ? (
          <motion.div
            key="sticky-recipe-bar"
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="px-4 pt-2 pb-1.5 shrink-0 z-20"
          >
            <div className="max-w-[720px] mx-auto w-full rounded-[var(--r-card)] bg-[var(--header)] text-[var(--header-ink)] px-4 py-2.5 border border-white/10 shadow-[var(--shadow-float)] flex items-center justify-between gap-3">
              <div className="min-w-0" aria-live="polite">
                <p className="text-[12px] text-white/75 font-medium tabular-nums truncate">
                  {activeStickyCard.selectedCount === 0
                    ? `${activeStickyCard.dishName} · 0 items`
                    : `${activeStickyCard.selectedCount} ${
                        activeStickyCard.selectedCount === 1 ? 'item' : 'items'
                      }`}
                </p>
                <motion.p
                  key={activeStickyCard.totalSelectedPaise}
                  initial={{ opacity: 0.7 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.16 }}
                  className="text-[20px] leading-tight font-bold text-white tabular-nums"
                >
                  {formatRupeesFromPaise(
                    activeStickyCard.totalSelectedPaise,
                    activeStickyCard.totalSelectedPaise % 100 === 0 ? 0 : 2
                  )}
                </motion.p>
              </div>

              {stickyAddState === 'added' && onOpenCartDrawer ? (
                <button
                  type="button"
                  onClick={onOpenCartDrawer}
                  className="min-h-[42px] px-5 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] text-[14px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>Added · View cart</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStickyAdd()}
                  disabled={
                    stickyAddState === 'loading' ||
                    activeStickyCard.isBusy ||
                    activeStickyCard.selectedCount === 0
                  }
                  className="min-h-[42px] px-5 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] disabled:bg-white/15 disabled:text-white/50 text-[var(--on-primary)] text-[14px] font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {stickyAddState === 'loading' || activeStickyCard.isBusy ? (
                    <SmartCartButtonLoader label="Adding…" tone="onYellow" />
                  ) : stickyAddState === 'error' ? (
                    <span>Try again</span>
                  ) : (
                    <>
                      <span>
                        {activeStickyCard.selectedCount === 0 ? 'Select items' : 'Add to cart'}
                      </span>
                      {activeStickyCard.selectedCount > 0 && <ArrowRight className="w-4 h-4" />}
                    </>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          Boolean(cart && cart.items && cart.items.length > 0 && onOpenCartDrawer) && (
            <div className="min-[1100px]:hidden px-4 pt-2 pb-1 shrink-0 z-20 max-w-[720px] mx-auto w-full">
              <button
                type="button"
                onClick={onOpenCartDrawer}
                className="w-full min-h-[48px] flex items-center justify-between px-4 py-2.5 rounded-[var(--r-control)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] transition-colors cursor-pointer"
              >
                <span className="text-[14px] font-semibold tabular-nums">
                  {(() => {
                    const count =
                      cart!.itemCount || cart!.items.reduce((s, i) => s + i.quantity, 0);
                    const formattedTotal =
                      cart!.pricing?.formatted?.total ||
                      formatRupeesFromPaise(
                        cart!.items.reduce(
                          (s, i) => s + (i.itemTotalPaise || i.pricePaise * i.quantity),
                          0
                        ),
                        2
                      );
                    return `${count} ${count === 1 ? 'item' : 'items'} · ${formattedTotal}`;
                  })()}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
                  <span>View cart</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </button>
            </div>
          )
        )}
      </AnimatePresence>

      {/* ── Composer Bar ───────────────────────────────────────────────────── */}
      <div
        className={`bg-[--bg] px-4 pt-1.5 ${
          isKeyboardOpen
            ? 'pb-2.5'
            : 'pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+8px)]'
        } md:pb-3 shrink-0 z-20`}
      >
        <div className="max-w-[720px] mx-auto space-y-2">
          {/* Quick suggestion chips with right-edge fade (hidden while typing or loading) */}
          {shouldShowChips && (
            <div className="relative">
              <div
                className="flex gap-2 overflow-x-auto pb-0.5 pr-8 no-scrollbar"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {visiblePromptChips.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleChipClick(q)}
                    className="shrink-0 min-h-[34px] px-3.5 py-1 rounded-full bg-[--surface] hover:bg-[--surface-2] text-[--ink-2] hover:text-[--ink] border border-[--line] text-[13px] font-medium transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[--bg] to-transparent"
                aria-hidden="true"
              />
            </div>
          )}

          {/* Single pill composer + circular send/stop action */}
          <div className="relative flex items-end gap-2 rounded-full bg-[--surface] border border-[--line] shadow-[var(--shadow-sm)] focus-within:border-[var(--primary)] pl-4 pr-1.5 py-1.5 transition-colors">
            <textarea
              ref={composerRef}
              rows={1}
              maxLength={300}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('ai:inputPlaceholder')}
              className="flex-1 resize-none bg-transparent py-2 text-[15px] text-[--ink] placeholder:text-[--mut] focus:outline-none min-h-[40px] max-h-28 leading-[22px] font-sans"
            />
            {composerText.length > 240 && (
              <span className="self-center text-[12px] text-[--warn] font-medium tabular-nums pr-1">
                {composerText.length}/300
              </span>
            )}

            {isLoading ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[--ink] text-[--bg] hover:opacity-90 flex items-center justify-center transition-opacity cursor-pointer shrink-0"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (composerText.trim()) {
                    onSendMessage(composerText);
                    if (composerRef.current) {
                      composerRef.current.style.height = '44px';
                    }
                  }
                }}
                disabled={!composerText.trim()}
                className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
                  composerText.trim()
                    ? 'bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--on-primary)] cursor-pointer'
                    : 'bg-[--surface-2] text-[--mut] opacity-60 cursor-not-allowed'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
