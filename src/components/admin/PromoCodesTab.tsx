'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Power,
  RefreshCw,
} from 'lucide-react';
import adminStyles from '@/app/admin/admin.module.css';
import styles from './PromoCodesTab.module.css';

interface PromoCodeRow {
  code: string;
  discount_type: 'percentage' | 'fixed' | 'fixed_price';
  discount_value: number;
  currency: 'ALL' | 'INR' | 'USD';
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  partner_id: string | null;
  created_at: string;
  updated_at: string;
}

interface PromoRedemptionRow {
  id: string;
  promo_code: string;
  scope_code: string | null;
  client_email: string | null;
  currency: string;
  discount_amount_inr: number;
  discount_amount_usd: number;
  commission_amount: number;
  source: string;
  created_at: string;
}

interface PromoCodesTabProps {
  getAccessToken: () => Promise<string | null>;
}

type DiscountType = PromoCodeRow['discount_type'];
type PromoCurrency = PromoCodeRow['currency'];

interface FormState {
  code: string;
  discountType: DiscountType;
  discountValue: string;
  currency: PromoCurrency;
  maxUses: string;
  expiresAt: string;
  partnerId: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  code: '',
  discountType: 'percentage',
  discountValue: '',
  currency: 'ALL',
  maxUses: '',
  expiresAt: '',
  partnerId: '',
  isActive: true,
};

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function statusOf(row: PromoCodeRow): { label: string; tone: 'active' | 'inactive' | 'expired' | 'exhausted' } {
  if (!row.is_active) return { label: 'Inactive', tone: 'inactive' };
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return { label: 'Expired', tone: 'expired' };
  }
  if (row.max_uses !== null && row.used_count >= row.max_uses) {
    return { label: 'Used up', tone: 'exhausted' };
  }
  return { label: 'Active', tone: 'active' };
}

function discountLabel(row: PromoCodeRow): string {
  if (row.discount_type === 'percentage') return `${row.discount_value}% off`;
  if (row.discount_type === 'fixed_price') {
    return row.currency === 'USD'
      ? `Set total to $${row.discount_value.toLocaleString('en-US')}`
      : `Set total to ₹${row.discount_value.toLocaleString('en-IN')}`;
  }
  if (row.currency === 'INR') return `₹${row.discount_value.toLocaleString('en-IN')} off`;
  if (row.currency === 'USD') return `$${row.discount_value.toLocaleString('en-US')} off`;
  return `${row.discount_value.toLocaleString('en-IN')} off`;
}

function expiryLabel(iso: string | null): string {
  if (!iso) return 'Never expires';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return `Expires ${date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
}

export function PromoCodesTab({ getAccessToken }: PromoCodesTabProps) {
  const [rows, setRows] = useState<PromoCodeRow[]>([]);
  const [redemptions, setRedemptions] = useState<PromoRedemptionRow[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to manage promo codes.');
        return;
      }
      const res = await fetch('/api/admin/promo-codes', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load promo codes.');
        return;
      }
      setRows(Array.isArray(data?.promoCodes) ? data.promoCodes : []);
      setRedemptions(Array.isArray(data?.recentRedemptions) ? data.recentRedemptions : []);
    } catch {
      setError('Network error while loading promo codes.');
    } finally {
      setIsLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const stats = useMemo(() => {
    const active = rows.filter((row) => statusOf(row).tone === 'active').length;
    const redemptions = rows.reduce((total, row) => total + row.used_count, 0);
    return { total: rows.length, active, redemptions };
  }, [rows]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingCode(null);
  };

  const startEdit = (row: PromoCodeRow) => {
    setEditingCode(row.code);
    setForm({
      code: row.code,
      discountType: row.discount_type,
      discountValue: String(row.discount_value),
      currency: row.currency,
      maxUses: row.max_uses === null ? '' : String(row.max_uses),
      expiresAt: toLocalInput(row.expires_at),
      partnerId: row.partner_id || '',
      isActive: row.is_active,
    });
    setNotice(null);
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    setNotice(null);
    setError(null);

    const body = {
      code: form.code.trim().toUpperCase(),
      discountType: form.discountType,
      discountValue: Number(form.discountValue),
      currency: form.currency,
      maxUses: form.maxUses.trim() === '' ? null : Number(form.maxUses),
      expiresAt: fromLocalInput(form.expiresAt),
      partnerId: form.partnerId.trim() || null,
      isActive: form.isActive,
    };

    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to manage promo codes.');
        return;
      }
      const res = await fetch('/api/admin/promo-codes', {
        method: editingCode ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save the promo code.');
        return;
      }
      setNotice(
        editingCode ? `${body.code} updated.` : `${body.code} created. Clients can apply it before payment.`
      );
      resetForm();
      await load();
    } catch {
      setError('Network error while saving the promo code.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (row: PromoCodeRow) => {
    setTogglingCode(row.code);
    setNotice(null);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in again to manage promo codes.');
        return;
      }
      const res = await fetch('/api/admin/promo-codes', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: row.code, isActive: !row.is_active }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update the promo code.');
        return;
      }
      setNotice(`${row.code} is now ${row.is_active ? 'inactive' : 'active'}.`);
      await load();
    } catch {
      setError('Network error while updating the promo code.');
    } finally {
      setTogglingCode(null);
    }
  };

  const valueLabel =
    form.discountType === 'percentage'
      ? 'Discount (%)'
      : form.discountType === 'fixed_price'
        ? form.currency === 'USD'
          ? 'Fixed Total (USD)'
          : 'Fixed Total (INR)'
        : form.currency === 'USD'
          ? 'Discount (USD)'
          : 'Discount (INR)';

  const numericDiscountInput = Number(form.discountValue);
  const showsHighDiscountWarning =
    (form.discountType === 'percentage' && numericDiscountInput >= 50) ||
    (form.discountType === 'fixed_price' &&
      Number.isFinite(numericDiscountInput) &&
      numericDiscountInput > 0 &&
      numericDiscountInput <= 100 &&
      form.maxUses.trim() === '');

  return (
    <section className={styles.panel} aria-label="Promo code management">
      <div className={adminStyles.actionsBar} style={{ marginBottom: 0 }}>
        <div className={adminStyles.actionsLeft}>
          <button
            type="button"
            className={adminStyles.secondaryBtn}
            onClick={() => void load()}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{isLoading ? 'Refreshing…' : 'Refresh Promo Codes'}</span>
          </button>
        </div>
      </div>

      <p className={styles.subtitle}>
        Create and manage discount codes clients can apply before payment. A code&apos;s used count only increases after Razorpay confirms a deposit.
      </p>

      <div className={styles.stats}>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total codes</span>
          <span className={styles.statValue}>{stats.total}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Active now</span>
          <span className={styles.statValue}>{stats.active}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total redemptions</span>
          <span className={styles.statValue}>{stats.redemptions}</span>
        </div>
      </div>

      {notice && (
        <div className={styles.notice} role="status">
          <CheckCircle2 size={15} aria-hidden="true" /> {notice}
        </div>
      )}
      {error && (
        <div className={styles.error} role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </div>
      )}

      <form className={styles.formCard} onSubmit={handleSubmit}>
        <div className={styles.formHeader}>
          <h3 className={styles.formTitle}>
            {editingCode ? (
              <>
                <Pencil size={15} aria-hidden="true" /> Editing {editingCode}
              </>
            ) : (
              <>
                <Plus size={15} aria-hidden="true" /> New promo code
              </>
            )}
          </h3>
          {editingCode && (
            <button type="button" className={styles.cancelBtn} onClick={resetForm} disabled={isSaving}>
              Cancel edit
            </button>
          )}
        </div>

        <div className={styles.formGrid}>
          <label className={styles.field}>
            <span className={styles.label}>Code</span>
            <input
              className={styles.input}
              value={form.code}
              onChange={(event) =>
                setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))
              }
              placeholder="PRATEEQ10"
              maxLength={50}
              disabled={Boolean(editingCode)}
              required
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Type</span>
            <select
              className={styles.select}
              value={form.discountType}
              onChange={(event) => {
                const nextType = event.target.value as DiscountType;
                setForm((current) => ({
                  ...current,
                  discountType: nextType,
                  currency:
                    (nextType === 'fixed' || nextType === 'fixed_price') && current.currency === 'ALL'
                      ? 'INR'
                      : current.currency,
                }));
              }}
            >
              <option value="percentage">Percentage (% off)</option>
              <option value="fixed">Fixed discount off</option>
              <option value="fixed_price">Fixed total (Set payable price)</option>
            </select>
          </label>

          <label className={styles.field}>
            <span className={styles.label}>{valueLabel}</span>
            <input
              className={styles.input}
              type="number"
              min={form.discountType === 'percentage' ? '0.01' : '1'}
              max={form.discountType === 'percentage' ? '100' : undefined}
              step={form.discountType === 'percentage' ? '0.01' : '1'}
              value={form.discountValue}
              onChange={(event) => setForm((current) => ({ ...current, discountValue: event.target.value }))}
              placeholder={
                form.discountType === 'percentage'
                  ? '10'
                  : form.discountType === 'fixed_price'
                    ? '5'
                    : '5000'
              }
              required
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Currency</span>
            <select
              className={styles.select}
              value={form.currency}
              onChange={(event) =>
                setForm((current) => ({ ...current, currency: event.target.value as PromoCurrency }))
              }
            >
              <option
                value="ALL"
                disabled={form.discountType === 'fixed' || form.discountType === 'fixed_price'}
              >
                All currencies {form.discountType !== 'percentage' ? '(% only)' : ''}
              </option>
              <option value="INR">INR only</option>
              <option value="USD">USD only</option>
            </select>
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Maximum uses</span>
            <input
              className={styles.input}
              type="number"
              min="1"
              step="1"
              value={form.maxUses}
              onChange={(event) => setForm((current) => ({ ...current, maxUses: event.target.value }))}
              placeholder="Unlimited"
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Expires</span>
            <input
              className={styles.input}
              type="datetime-local"
              value={form.expiresAt}
              onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Partner ID (optional)</span>
            <input
              className={styles.input}
              value={form.partnerId}
              onChange={(event) => setForm((current) => ({ ...current, partnerId: event.target.value }))}
              placeholder="Referral or agency name"
              maxLength={100}
            />
          </label>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))}
            />
            <span>Active — clients can apply this code</span>
          </label>
        </div>

        {showsHighDiscountWarning && (
          <div className={styles.warningBanner} role="status">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>
              High-impact discount without a max-uses cap — set <strong>Maximum uses</strong> or an expiry date for live INR 5 payment tests so codes stay strictly private.
            </span>
          </div>
        )}

        <div className={styles.formFooter}>
          <span className={styles.hint}>
            {form.discountType === 'fixed_price'
              ? 'Fixed total: overrides final project price (e.g. 5 sets INR 5 total -> INR 3 deposit + INR 2 balance in 50/50).'
              : 'Percentage: % off post-bundle subtotal. Fixed discount: subtracts an INR/USD amount.'}
          </span>
          <button type="submit" className={styles.primaryBtn} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 size={15} className={styles.spin} aria-hidden="true" /> Saving…
              </>
            ) : editingCode ? (
              'Save changes'
            ) : (
              'Create code'
            )}
          </button>
        </div>
      </form>

      <div className={styles.list} aria-live="polite">
        {isLoading && rows.length === 0 ? (
          <p className={styles.empty}>Loading promo codes…</p>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>No promo codes yet. Create one above.</p>
        ) : (
          rows.map((row) => {
            const status = statusOf(row);
            return (
              <div key={row.code} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.code}>{row.code}</span>
                  <span className={styles.discount}>{discountLabel(row)}</span>
                  <span className={styles.meta}>
                    {row.used_count} / {row.max_uses === null ? '∞' : row.max_uses} used ·{' '}
                    {expiryLabel(row.expires_at)}
                    {row.partner_id ? ` · ${row.partner_id}` : ''}
                  </span>
                </div>
                <span className={`${styles.status} ${styles[status.tone]}`}>{status.label}</span>
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    onClick={() => startEdit(row)}
                    aria-label={`Edit ${row.code}`}
                  >
                    <Pencil size={14} aria-hidden="true" /> Edit
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    onClick={() => void handleToggle(row)}
                    disabled={togglingCode === row.code}
                    aria-label={`${row.is_active ? 'Deactivate' : 'Activate'} ${row.code}`}
                  >
                    {togglingCode === row.code ? (
                      <Loader2 size={14} className={styles.spin} aria-hidden="true" />
                    ) : (
                      <Power size={14} aria-hidden="true" />
                    )}
                    {row.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {redemptions.length > 0 && (
        <div className={styles.redemptionsSection}>
          <h3 className={styles.formTitle}>Recent Verified Redemptions ({redemptions.length})</h3>
          <div className={styles.list}>
            {redemptions.slice(0, 15).map((item) => (
              <div key={item.id} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.code}>
                    {item.promo_code} {item.scope_code ? `→ #${item.scope_code}` : ''}
                  </span>
                  <span className={styles.meta}>
                    {item.client_email || 'Anonymous'} · {item.source} ·{' '}
                    {item.currency === 'USD'
                      ? `-$${Number(item.discount_amount_usd || 0).toLocaleString('en-US')}`
                      : `-₹${Number(item.discount_amount_inr || 0).toLocaleString('en-IN')}`}
                    {Number(item.commission_amount) > 0
                      ? ` · Partner comm: ${Number(item.commission_amount).toLocaleString()}`
                      : ''}{' '}
                    · {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
