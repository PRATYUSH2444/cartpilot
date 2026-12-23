import React from 'react';
import { Heart, Plus, Trash2 } from 'lucide-react';
import { Product } from '../../types';
import { BottomSheet, Button, EmptyState } from '../ui';
import { formatRupeesFromPaise } from '../../utils/shopperDisplay';

interface WishlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  favoriteIds: string[];
  onRemoveFavorite: (productId: string) => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onSelectProduct: (product: Product) => void;
}

export const WishlistModal: React.FC<WishlistModalProps> = ({
  isOpen,
  onClose,
  products,
  favoriteIds,
  onRemoveFavorite,
  onAddToCart,
  onSelectProduct,
}) => {
  const favoriteProducts = products.filter((p) => favoriteIds.includes(p._id));

  return (
    <BottomSheet
      open={isOpen}
      onClose={onClose}
      title="Wishlist"
      subtitle={`${favoriteProducts.length} saved ${favoriteProducts.length === 1 ? 'item' : 'items'}`}
      maxWidthClass="sm:max-w-lg"
    >
      {favoriteProducts.length === 0 ? (
        <EmptyState
          icon={<Heart className="w-6 h-6" />}
          title="Your wishlist is empty"
          description="Tap the heart icon on any product to save it here."
        />
      ) : (
        <div className="space-y-2.5">
          {favoriteProducts.map((prod) => (
            <div
              key={prod._id}
              className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-2)] p-3 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectProduct(prod);
                  onClose();
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="w-12 h-12 rounded-[var(--r-md)] bg-[var(--surface)] border border-[var(--line)] overflow-hidden shrink-0">
                  {prod.imageUrl ? (
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{prod.name}</p>
                  <p className="text-xs text-[var(--mut)] mt-0.5 tabular-nums">
                    {prod.packageSize} {prod.packageUnit} · {formatRupeesFromPaise(prod.pricePaise)}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={prod.availableStock <= 0}
                  onClick={() => onAddToCart(prod._id, 1)}
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                >
                  Add
                </Button>
                <button
                  type="button"
                  onClick={() => onRemoveFavorite(prod._id)}
                  aria-label={`Remove ${prod.name}`}
                  className="min-w-[44px] min-h-[44px] rounded-[var(--r-md)] flex items-center justify-center text-[var(--mut)] hover:text-[var(--danger)] hover:bg-[var(--surface)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </BottomSheet>
  );
};
