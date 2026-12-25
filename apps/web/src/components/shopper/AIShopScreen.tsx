import React, { useRef, useEffect, useState } from 'react';
import {
  Menu,
  Plus,
  Send,
  Square,
  Loader2,
  Sparkles,
  Leaf,
  ArrowDown,
  ArrowRight,
  AlertCircle,
  RotateCcw,
  Trash2,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react';
import { ChatMessage, LampStatus, CartData } from '../../types';
import { ItemsCard, RecalculateParams } from '../cards/ItemsCard';
import { CartCard } from '../cards/CartCard';
import { ApprovalCard } from '../cards/ApprovalCard';
import { OrderCard } from '../cards/OrderCard';
import { AddressCard } from '../cards/AddressCard';
import { ReviewCard, ReviewCardData, ReviewStockIssue } from '../cards/ReviewCard';
import { PaymentCard } from '../cards/PaymentCard';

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
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [usedChips, setUsedChips] = useState<string[]>([]);
  const isNearBottomRef = useRef(true);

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
    // Group assistant avatars: only render avatar on the first message of a consecutive assistant run
    const isFirstInAssistantRun = !isUser && (!prevMsg || prevMsg.sender !== 'agent');
    const showTimestamp = shouldShowTimestamp(msg, prevMsg);

    return (
      <div
        key={msg.id}
        className={`flex gap-3 items-start ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
      >
        {!isUser &&
          (isFirstInAssistantRun ? (
            <div className="w-7.5 h-7.5 rounded-xl bg-gradient-to-tr from-emerald-700 to-emerald-600 flex items-center justify-center flex-shrink-0 text-white shadow-2xs mt-0.5 ring-1 ring-emerald-600/20">
              <Leaf className="w-3.5 h-3.5 fill-white/20" />
            </div>
          ) : (
            <div className="w-7.5 h-7.5 flex-shrink-0" />
          ))}

        <div
          className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'} max-w-[85%] sm:max-w-[78%]`}
        >
          {msg.isError ? (
            <div className="px-4 py-3 text-sm leading-relaxed rounded-[18px] rounded-bl-xs border border-rose-200 dark:border-rose-900/40 bg-rose-50/80 dark:bg-rose-950/20 text-rose-900 dark:text-rose-200 shadow-xs">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 flex-shrink-0" />
                <div className="space-y-2">
                  <p className="text-xs sm:text-sm font-medium">{msg.content}</p>
                  {msg.retryText && (
                    <button
                      type="button"
                      onClick={() => onSendMessage(msg.retryText!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            msg.content && (
              <div
                className={`px-4 py-2.5 sm:py-3 text-[13.5px] sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-[18px] rounded-br-xs shadow-2xs font-medium'
                    : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 rounded-[18px] rounded-bl-xs border border-stone-200/80 dark:border-stone-800 shadow-2xs'
                }`}
              >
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

                {/* Tool Calls audit badge */}
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-stone-200/60 dark:border-stone-800 space-y-1">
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
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--r-sm)] bg-[var(--surface-2)] text-[var(--mut)] text-[11px] font-medium mr-1 border border-[var(--line)]"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          )}

          {/* Cards attached to Agent Message */}
          {Boolean(msg.cardType === 'items' && msg.cardData) && (
            <div className="w-full min-w-0 max-w-full">
              <ItemsCard
                messageId={msg.id}
                cardData={msg.cardData as any}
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

          <div className="flex items-center gap-3 px-1">
            {showTimestamp && (
              <span className="text-[10px] text-[--mut] select-none font-sans">
                {msg.timestamp}
              </span>
            )}
            {!isUser && !msg.isError && msg.id && !msg.id.startsWith('agent-') && onFeedback && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onFeedback(msg.id, 'up')}
                  aria-label="Helpful reply"
                  className={`p-1 rounded hover:bg-[var(--surface-2)] transition-colors cursor-pointer ${
                    msg.feedback?.rating === 'up' ? 'text-emerald-500' : 'text-[var(--mut)]'
                  }`}
                >
                  <ThumbsUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(msg.id, 'down')}
                  aria-label="Unhelpful reply"
                  className={`p-1 rounded hover:bg-[var(--surface-2)] transition-colors cursor-pointer ${
                    msg.feedback?.rating === 'down' ? 'text-rose-500' : 'text-[var(--mut)]'
                  }`}
                >
                  <ThumbsDown className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const visiblePromptChips = PROMPT_CHIPS.filter((q) => !usedChips.includes(q));

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[var(--bg)] text-[var(--ink)] relative overflow-hidden">
      {/* Top Bar */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-[var(--line)] bg-[var(--surface)] shrink-0 z-20">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenDrawer}
            className="min-h-[44px] min-w-[44px] -ml-2 rounded-[var(--r-md)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer flex items-center justify-center"
            aria-label="Open conversations"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[var(--r-sm)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-center">
              <Leaf className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-semibold text-sm leading-tight">CartPilot AI</h2>
              <p className="text-xs text-[var(--mut)]">Smart grocery assistant</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onClearChat && messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="min-h-[40px] px-2.5 rounded-[var(--r-md)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)] border border-[var(--line)] font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              aria-label="Clear chat"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewChat}
            className="min-h-[44px] px-3 rounded-[var(--r-md)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--ink)] border border-[var(--line)] font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        </div>
      </div>

      {/* ── Messages Canvas ────────────────────────────────────────────────── */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain overflow-x-hidden px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-4 relative"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full max-w-sm mx-auto text-center py-8 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 dark:bg-stone-850 text-stone-800 dark:text-stone-200 flex items-center justify-center border border-stone-200 dark:border-stone-800 shadow-2xs">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="font-heading font-bold text-lg sm:text-xl text-stone-900 dark:text-white">
                How can CartPilot help you today?
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xs mx-auto">
                Ask for custom meal plans, recipes, or grocery shopping within your budget.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 w-full pt-1">
              {EXAMPLE_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => onSendMessage(p.prompt)}
                  className="flex items-start gap-2 p-2.5 sm:p-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600 text-left transition-all cursor-pointer shadow-2xs group"
                >
                  <span className="text-base">{p.emoji}</span>
                  <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 group-hover:text-stone-900 dark:group-hover:text-white line-clamp-2">
                    {p.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-[760px] mx-auto w-full space-y-4">
            {messages.map(renderMessageContent)}

            {isLoading && (
              <div className="flex gap-2.5 items-start">
                <div className="w-7.5 h-7.5 rounded-xl bg-gradient-to-tr from-emerald-700 to-emerald-600 flex items-center justify-center text-white mt-0.5 shadow-2xs flex-shrink-0">
                  <Leaf className="w-3.5 h-3.5 fill-white/20" />
                </div>
                <div className="px-4 py-2.5 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 rounded-[18px] rounded-bl-xs shadow-2xs">
                  <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                    <span>{progressLabel ? `${progressLabel}…` : 'Planning your groceries…'}</span>
                  </div>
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
            className="sticky bottom-3 ml-auto mr-2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-200 shadow-md hover:bg-stone-100 dark:hover:bg-stone-850 transition-all cursor-pointer z-20"
            aria-label="Jump to latest message"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-stone-900 dark:bg-stone-100 animate-pulse" />
            <span>Jump to latest</span>
            <ArrowDown className="w-3.5 h-3.5 text-stone-400" />
          </button>
        )}
      </div>

      {/* Floating Cart Bar for < 1100px */}
      {Boolean(cart && cart.items && cart.items.length > 0 && onOpenCartDrawer) && (
        <div className="min-[1100px]:hidden px-4 pt-1.5 pb-0.5 shrink-0 z-20 max-w-[760px] mx-auto w-full">
          <button
            type="button"
            onClick={onOpenCartDrawer}
            className="w-full min-h-[48px] flex items-center justify-between px-4 py-2.5 rounded-[var(--r-lg)] bg-[var(--brand-btn-bg)] hover:bg-[var(--brand-hover)] text-[var(--brand-btn-ink)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold tabular-nums">
                {(() => {
                  const count = cart!.itemCount || cart!.items.reduce((s, i) => s + i.quantity, 0);
                  const formattedTotal =
                    cart!.pricing?.formatted?.total ||
                    `₹${(
                      cart!.items.reduce(
                        (s, i) => s + (i.itemTotalPaise || i.pricePaise * i.quantity),
                        0
                      ) / 100
                    ).toFixed(2)}`;
                  return `${count} ${count === 1 ? 'item' : 'items'} · ${formattedTotal}`;
                })()}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <span>View cart</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </div>
      )}

      {/* Composer Bar */}
      <div
        className={`bg-[var(--surface)] border-t border-[var(--line)] px-3 sm:px-4 pt-2.5 ${
          isKeyboardOpen
            ? 'pb-2.5'
            : 'pb-[calc(var(--bottom-nav-h,64px)+env(safe-area-inset-bottom,0px)+8px)]'
        } md:pb-3 shrink-0 z-20`}
      >
        <div className="max-w-[760px] mx-auto space-y-2">
          {/* Quick suggestion prompt chips (hide on click) */}
          {visiblePromptChips.length > 0 && (
            <div
              className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {visiblePromptChips.map((q) => (
                <button
                  key={q}
                  onClick={() => handleChipClick(q)}
                  className="flex-shrink-0 px-3 py-1 rounded-full bg-stone-100 dark:bg-zinc-900 hover:bg-stone-200 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-200 border border-stone-200/80 dark:border-zinc-800 text-xs font-medium transition-all cursor-pointer shadow-2xs active:scale-95"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <div className="flex-1 relative">
              <textarea
                ref={composerRef}
                rows={1}
                maxLength={300}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask for groceries, dishes, or recipes…"
                className="w-full resize-none rounded-2xl bg-stone-100/90 dark:bg-zinc-900 border border-stone-200/90 dark:border-zinc-800 px-4 py-2.5 text-[14px] text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 dark:focus:ring-emerald-500/30 h-[44px] min-h-[44px] max-h-28 leading-[22px] font-sans box-border transition-all"
              />
              {composerText.length > 240 && (
                <span className="absolute right-3 bottom-2 text-[10px] text-amber-500 font-medium tabular-nums">
                  {composerText.length}/300
                </span>
              )}
            </div>

            {isLoading ? (
              <button
                onClick={onStopGeneration}
                className="w-12 h-11 sm:w-12 sm:h-12 rounded-2xl bg-stone-900 hover:bg-black text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-sm active:scale-95"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                onClick={() => {
                  if (composerText.trim()) {
                    onSendMessage(composerText);
                    if (composerRef.current) {
                      composerRef.current.style.height = '44px';
                    }
                  }
                }}
                disabled={!composerText.trim()}
                className={`w-12 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center transition-all duration-200 flex-shrink-0 cursor-pointer shadow-sm active:scale-95 ${
                  composerText.trim()
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30 ring-2 ring-emerald-500/30'
                    : 'bg-stone-200/80 dark:bg-zinc-800 text-stone-400 dark:text-zinc-600 cursor-not-allowed opacity-60'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                <Send className="w-5.5 h-5.5 stroke-[2.4px] ml-0.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
