'use client';

import React, { useState } from 'react';
import {
  CustomerLedgerSummaryDto,
  KhataEntryType,
  KhataTransactionDto,
} from '@/types';
import { khataApi } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { useSettings } from '@/context/SettingsContext';
import { ButtonSpinner } from '@/components/Loader';
import { sanitizeInput, playPosSound } from '@/lib/utils';
import {
  X,
  ArrowUpRight,
  SlidersHorizontal,
  User,
  Receipt,
  FileText,
  Radio,
  ShieldAlert,
} from 'lucide-react';

interface AddCreditDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  customers: CustomerLedgerSummaryDto[];
  defaultCustomerId?: string;
  onSuccess: (transaction: KhataTransactionDto) => void;
}

const CREDIT_PRESETS = [200, 500, 1000, 2500];

export const AddCreditDrawer: React.FC<AddCreditDrawerProps> = ({
  isOpen,
  onClose,
  customers,
  defaultCustomerId,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const { storeProfile } = useSettings();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => defaultCustomerId || (customers.length > 0 ? customers[0].customerId : '')
  );
  const [entryType, setEntryType] = useState<'CreditSale' | 'Adjustment'>('CreditSale');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'INCREASE' | 'DECREASE'>('INCREASE');
  const [amount, setAmount] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const selectedCustomer = customers.find((c) => c.customerId === selectedCustomerId);
  const parsedAmount = parseFloat(amount);
  const isValidAmount = !isNaN(parsedAmount) && parsedAmount > 0;

  const signedDelta = !isValidAmount
    ? 0
    : entryType === 'CreditSale'
    ? parsedAmount
    : adjustmentDirection === 'INCREASE'
    ? parsedAmount
    : -parsedAmount;

  const projectedBalance = (selectedCustomer?.currentBalance ?? 0) + signedDelta;
  const willExceedLimit =
    selectedCustomer &&
    selectedCustomer.creditLimit > 0 &&
    projectedBalance > selectedCustomer.creditLimit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      setError('Please select a customer.');
      return;
    }
    if (!isValidAmount) {
      setError('Please enter a valid amount greater than zero.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      const payloadEntryType: KhataEntryType = entryType;
      const payloadAmount =
        entryType === 'Adjustment' && adjustmentDirection === 'DECREASE'
          ? -parsedAmount
          : parsedAmount;

      const tx = await khataApi.createEntry({
        customerId: selectedCustomerId,
        entryType: payloadEntryType,
        amount: payloadAmount,
        paymentMethod: 'CreditNote',
        referenceNumber: sanitizeInput(referenceNumber, 50) || null,
        notes: sanitizeInput(notes, 500) || null,
      });

      playPosSound('beep');
      showToast({
        type: 'success',
        title: entryType === 'CreditSale' ? 'Credit Added to Khata' : 'Adjustment Recorded',
        message: `${selectedCustomer?.name || 'Customer'} balance updated to ${cur} ${tx.balanceAfter.toLocaleString()}.`,
      });

      onSuccess(tx);
      onClose();
    } catch (err: unknown) {
      playPosSound('error');
      const msg = err instanceof Error ? err.message : 'Failed to record Khata entry.';
      setError(msg);
      showToast({ type: 'error', title: 'Khata Entry Failed', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="add-credit-drawer-backdrop"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        id="add-credit-drawer-panel"
        className="w-full max-w-lg h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex-none flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/25 shrink-0">
              {entryType === 'CreditSale' ? (
                <ArrowUpRight className="w-5 h-5" />
              ) : (
                <SlidersHorizontal className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-100 truncate">
                {entryType === 'CreditSale' ? 'Add Credit (Udhaar Sale)' : 'Ledger Balance Adjustment'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Appends an immutable Khata ledger entry atomically
              </p>
            </div>
          </div>
          <button
            id="close-add-credit-drawer-btn"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form id="add-credit-drawer-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Entry Type Switch */}
          <div className="grid grid-cols-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setEntryType('CreditSale')}
              className={`py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                entryType === 'CreditSale'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Credit Sale
            </button>
            <button
              type="button"
              onClick={() => setEntryType('Adjustment')}
              className={`py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                entryType === 'Adjustment'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Adjustment
            </button>
          </div>

          {entryType === 'Adjustment' ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustmentDirection('INCREASE')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  adjustmentDirection === 'INCREASE'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                + Increase Due
              </button>
              <button
                type="button"
                onClick={() => setAdjustmentDirection('DECREASE')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  adjustmentDirection === 'DECREASE'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                - Reduce / Waiver
              </button>
            </div>
          ) : null}

          {/* Customer Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-amber-400" />
              Customer <span className="text-rose-400">*</span>
            </label>
            <select
              id="add-credit-customer-select"
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            >
              {customers.map((c) => (
                <option key={c.customerId} value={c.customerId}>
                  {c.name} ({c.phone}){c.rfidTag ? ` [${c.rfidTag}]` : ''} - Due: {cur}{' '}
                  {c.currentBalance.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          {/* Live Customer Balance & Projected After Preview */}
          {selectedCustomer ? (
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-slate-100 truncate">{selectedCustomer.name}</span>
                  {selectedCustomer.rfidTag ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono text-[10px]">
                      <Radio className="w-2.5 h-2.5" />
                      {selectedCustomer.rfidTag}
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] text-slate-400 font-mono">
                  Limit: {cur} {selectedCustomer.creditLimit.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Current Balance
                  </span>
                  <span className="text-base font-extrabold font-mono text-slate-100">
                    {cur} {selectedCustomer.currentBalance.toLocaleString()}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Projected After
                  </span>
                  <span
                    className={`text-base font-black font-mono ${
                      projectedBalance > selectedCustomer.currentBalance
                        ? 'text-rose-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {cur} {projectedBalance.toLocaleString()}
                  </span>
                </div>
              </div>

              {willExceedLimit ? (
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>Exceeds assigned credit limit of {cur} {selectedCustomer.creditLimit.toLocaleString()}.</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Amount Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Amount ({cur}) <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-2.5 text-slate-500 font-bold text-base">{cur}</span>
              <input
                id="add-credit-amount-input"
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError('');
                }}
                className="w-full pl-12 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 font-mono font-bold text-lg focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className="text-[11px] text-slate-500">Quick:</span>
              {CREDIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 font-mono font-medium transition-colors"
                >
                  {cur} {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Reference Number */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-amber-400" />
              Bill / Reference # (Optional)
            </label>
            <input
              id="add-credit-ref-input"
              type="text"
              placeholder="e.g. INV-9042, Slip #14"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-400" />
              Items / Notes
            </label>
            <textarea
              id="add-credit-notes-input"
              rows={2}
              placeholder={
                entryType === 'CreditSale'
                  ? 'e.g. 10kg Basmati Rice, 2L Mustard Oil'
                  : 'e.g. Opening reconciliation or goodwill waiver'
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none"
            />
          </div>

          {error ? <p className="text-xs text-rose-400 font-medium">{error}</p> : null}
        </form>

        {/* Footer */}
        <div className="flex-none p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-3 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            id="submit-add-credit-btn"
            type="submit"
            disabled={isSubmitting || customers.length === 0}
            form="add-credit-drawer-form"
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-colors flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <ButtonSpinner className="w-4 h-4 text-white" />
                <span>Recording...</span>
              </>
            ) : (
              <>
                <ArrowUpRight className="w-4 h-4" />
                <span>{entryType === 'CreditSale' ? 'Confirm Credit Sale' : 'Post Adjustment'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
