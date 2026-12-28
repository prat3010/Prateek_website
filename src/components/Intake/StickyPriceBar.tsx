import { Zap, ShoppingCart, Sparkles, Bot, ArrowRight, Clock } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import type { BaseEngineItem } from '@/data/resume';
import type { Currency, PromoDiscountInfo } from '@/lib/pricing';
import type { Audience } from '@/context/ThemeContext';
import MagneticButton from '@/components/ui/MagneticButton';
import styles from './intakeStyles';

interface StickyPriceBarProps {
  selectedEngine: BaseEngineItem;
  totalCost: {
    totalINR: number;
    totalUSD: number;
    featuresINR: number;
    featuresUSD: number;
    brandPriceINR: number;
    brandPriceUSD: number;
    bundleDiscountPercent?: number;
    promoDiscount?: PromoDiscountInfo | null;
  };
  currency: Currency;
  priceInCurrency: (inr: number, usd: number) => string;
  showMobileFormula: boolean;
  setShowMobileFormula: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenCart?: () => void;
  onOpenCopilot?: () => void;
  itemCount?: number;
  currentStep?: number;
  onNextStep?: () => void;
  nextStepLabel?: string;
  isNextDisabled?: boolean;
  activeAudience?: Audience;
  estimatedTimeline?: string;
}

export function StickyPriceBar({
  selectedEngine,
  totalCost,
  currency,
  priceInCurrency,
  showMobileFormula,
  setShowMobileFormula,
  onOpenCart,
  onOpenCopilot,
  itemCount,
  currentStep,
  onNextStep,
  nextStepLabel,
  isNextDisabled = false,
  activeAudience = 'business',
  estimatedTimeline,
}: StickyPriceBarProps) {
  const hasDiscount = (totalCost.bundleDiscountPercent && totalCost.bundleDiscountPercent > 0) || totalCost.promoDiscount;
  const barLabel =
    activeAudience === 'developer'
      ? 'Live Itemized Estimate Formula'
      : 'Live Estimate Breakdown';

  return (
    <div className={styles.stickyBar}>
      <div className={styles.stickyLeft}>
        <div className={styles.stickyTitleRow}>
          <span className={styles.stickyTitle}>
            <Zap size={14} className={styles.inlineIcon} />
            {barLabel}
          </span>
          {estimatedTimeline ? (
            <span
              className={styles.discountBadge}
              style={{
                background: 'var(--surface-elevated)',
                color: 'var(--color-text)',
                border: '1px solid var(--border-muted)',
              }}
            >
              <Clock size={11} aria-hidden="true" />
              Est. {estimatedTimeline}
            </span>
          ) : null}
          {hasDiscount ? (
            <span className={styles.discountBadge}>
              <Sparkles size={11} />
              {totalCost.bundleDiscountPercent && totalCost.bundleDiscountPercent > 0 && totalCost.promoDiscount
                ? `${totalCost.bundleDiscountPercent}% Bundle + ${totalCost.promoDiscount.code}`
                : totalCost.bundleDiscountPercent && totalCost.bundleDiscountPercent > 0
                  ? `${totalCost.bundleDiscountPercent}% Bundle Active`
                  : `${totalCost.promoDiscount?.code || 'Promo'} Active`}
            </span>
          ) : null}
          <button
            type="button"
            className={styles.mobileFormulaToggle}
            onClick={() => setShowMobileFormula((prev) => !prev)}
          >
            {showMobileFormula ? 'Hide Breakdown' : 'Show Breakdown'}
          </button>
        </div>
        <span className={`${styles.stickyBreakdown} ${showMobileFormula ? styles.stickyBreakdownMobileShow : ''}`}>
          {`${activeAudience === 'developer' ? 'Base' : 'Foundation'} (${selectedEngine.title}: ${priceInCurrency(selectedEngine.priceINR, selectedEngine.priceUSD)})` +
            ` + Add-ons (${priceInCurrency(totalCost.featuresINR, totalCost.featuresUSD)})` +
            (totalCost.brandPriceINR > 0
              ? ` + Brand Kit (${priceInCurrency(totalCost.brandPriceINR, totalCost.brandPriceUSD)})`
              : '')}
        </span>
      </div>
      <div className={styles.stickyRight}>
        <div className={styles.stickyTotalGroup}>
          <div className={styles.stickyTotal}>
            <span>Instant estimate: </span>
            {currency === 'INR' ? (
              <>
                <NumberFlow value={totalCost.totalINR} locales="en-IN" format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }} />
                <span className={styles.currencyDivider}>/</span>
                <span className={styles.secondaryCurrency}>
                  <NumberFlow value={totalCost.totalUSD} locales="en-US" format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }} />
                </span>
              </>
            ) : (
              <>
                <NumberFlow value={totalCost.totalUSD} locales="en-US" format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }} />
                <span className={styles.currencyDivider}>/</span>
                <span className={styles.secondaryCurrency}>
                  <NumberFlow value={totalCost.totalINR} locales="en-IN" format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }} />
                </span>
              </>
            )}
          </div>
          <span className={`${styles.stickyTaxNote} ${showMobileFormula ? styles.stickyTaxNoteMobileShow : ''}`}>
            excluding applicable taxes &middot; Fixed price after review
          </span>
        </div>
        <div className={styles.stickyActions}>
          {onOpenCopilot ? (
            <MagneticButton strength={0.25}>
              <button
                type="button"
                onClick={onOpenCopilot}
                className={styles.copilotBtn}
                aria-label="Open Scope Copilot"
              >
                <Bot size={15} className={styles.copilotIcon} />
                <span className={styles.btnText}>Scope Copilot</span>
                <span className={styles.copilotIndicator} />
              </button>
            </MagneticButton>
          ) : null}
          {onOpenCart ? (
            <MagneticButton strength={0.25}>
              <button
                type="button"
                onClick={onOpenCart}
                className={styles.cartBtn}
                aria-label="Open Architecture Cart"
              >
                <ShoppingCart size={15} />
                <span className={styles.btnText}>Architecture Cart</span>
                {itemCount !== undefined ? (
                  <span className={styles.cartBadge}>
                    {itemCount}
                  </span>
                ) : null}
              </button>
            </MagneticButton>
          ) : null}
          {onNextStep && currentStep && currentStep < 4 ? (
            <MagneticButton strength={0.25}>
              <button
                type="button"
                onClick={onNextStep}
                disabled={isNextDisabled}
                className={styles.stickyNextBtn}
                aria-label={nextStepLabel || 'Advance to Next Step'}
              >
                <span>{nextStepLabel || 'NEXT STEP'}</span>
                <ArrowRight size={14} />
              </button>
            </MagneticButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
