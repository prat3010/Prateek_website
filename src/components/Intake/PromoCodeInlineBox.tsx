import React, { useState } from 'react';
import { Tag } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatPromoEffectLabel,
  type Currency,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import cartStyles from './ArchitectureCartDrawer.module.css';

export type ApplyPromoResult = boolean | { ok: boolean; error?: string };

interface PromoCodeInlineBoxProps {
  promoCode: PromoDiscountInfo | null;
  currency: Currency;
  onApplyPromo: (code: string) => Promise<ApplyPromoResult>;
  onRemovePromo: () => void;
  title?: string;
  inputId?: string;
}

/**
 * Shared promo code input / active badge widget used safely inside or outside parent <form> elements.
 */
export function PromoCodeInlineBox({
  promoCode,
  currency,
  onApplyPromo,
  onRemovePromo,
  title = 'Promo Code / Partner Referral',
  inputId,
}: PromoCodeInlineBoxProps) {
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');

  const handleSubmit = async () => {
    const trimmed = promoInput.trim();
    if (!trimmed || promoLoading) return;
    setPromoLoading(true);
    setPromoError('');
    try {
      const result = await onApplyPromo(trimmed);
      const ok = typeof result === 'boolean' ? result : Boolean(result?.ok);
      if (ok) {
        setPromoInput('');
        toast.success('Promo code applied successfully!');
      } else {
        const errText =
          typeof result === 'object' && result?.error
            ? result.error
            : 'Invalid or expired promo code.';
        setPromoError(errText);
      }
    } catch {
      setPromoError('Failed to validate promo code.');
    } finally {
      setPromoLoading(false);
    }
  };

  return (
    <div className={cartStyles.promoSection}>
      <div className={cartStyles.sectionTitle}>
        <span>{title}</span>
      </div>
      {promoCode ? (
        <div className={cartStyles.promoBadgeActive}>
          <div className={cartStyles.promoBadgeText}>
            <Tag size={14} aria-hidden="true" />
            <span>
              {promoCode.code} applied ({formatPromoEffectLabel(promoCode, currency)})
            </span>
          </div>
          <button type="button" className={cartStyles.promoRemoveBtn} onClick={onRemovePromo}>
            Remove
          </button>
        </div>
      ) : (
        <div className={cartStyles.promoForm}>
          <input
            id={inputId}
            type="text"
            className={cartStyles.promoInput}
            aria-label="Promo code or partner referral"
            placeholder="ENTER PROMO CODE (e.g. PRATEEQ10)"
            value={promoInput}
            onChange={(e) => {
              setPromoInput(e.target.value);
              setPromoError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit();
              }
            }}
          />
          <button
            type="button"
            className={cartStyles.promoApplyBtn}
            disabled={promoLoading || !promoInput.trim()}
            onClick={() => void handleSubmit()}
          >
            {promoLoading ? 'Checking...' : 'Apply'}
          </button>
        </div>
      )}
      {promoError ? (
        <div className={cartStyles.promoError} role="alert">
          {promoError}
        </div>
      ) : null}
    </div>
  );
}
