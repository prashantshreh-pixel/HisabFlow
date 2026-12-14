'use client';

import React, { useState } from 'react';
import {
  CustomerLedgerSummaryDto,
  KhataPaymentMethod,
  KhataSettlementReceiptDto,
} from '@/types';
import { khataApi } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { useSettings } from '@/context/SettingsContext';
import { ButtonSpinner } from '@/components/Loader';
import { sanitizeInput, playPosSound } from '@/lib/utils';
import {
  X,
  ArrowDownLeft,
  User,
  CreditCard,
  Banknote,
  QrCode,
  Building2,
  Receipt,
  FileText,
  Radio,
  CheckCircle2,
} from 'lucide-react';

interface RecordPaymentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  customers: CustomerLedgerSummaryDto[];
  defaultCustomerId?: string;
  onSettled: (receipt: KhataSettlementReceiptDto) => void;
}

const PAYMENT_OPTIONS: { value: KhataPaymentMethod; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'Cash', label: 'Cash', icon: Banknote },
  { value: 'QrPayment', label: 'FonePay / QR', icon: QrCode },
  { value: 'BankTransfer', label: 'Bank Transfer', icon: Building2 },
];

export const RecordPaymentDrawer: React.FC<RecordPaymentDrawerProps> = ({
  isOpen,
  onClose,
  customers,
  defaultCustomerId,
  onSettled,
}) => {
  const { showToast } = useToast();
  const { storeProfile } = useSettings();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => defaultCustomerId || (customers.length > 0 ? customers[0].customerId : '')
  );
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<KhataPaymentMethod>('Cash');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const selectedCustomer = customers.find((c) => c.customerId === selectedCustomerId);
  const currentBalance = selectedCustomer?.currentBalance ?? 0;
  const parsedAmount = parseFloat(amount);
  const isValidAmount = !isNaN(parsedAmount) && parsedAmount > 0;
  const remainingAfter = isValidAmount ? currentBalance - parsedAmount : currentBalance;
  const isFullSettlement = isValidAmount && currentBalance > 0 && remainingAfter <= 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      setError('Please select a customer.');
      return;
    }
    if (!isValidAmount) {
      setError('Please enter a valid payment amount greater than zero.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      const receipt = await khataApi.settlePayment({
        customerId: selectedCustomerId,
        amount: parsedAmount,
        paymentMethod,
        referenceNumber: sanitizeInput(referenceNumber, 50) || null,
        notes: sanitizeInput(notes, 500) || null,
      });

      playPosSound('checkout');
      showToast({
        type: 'success',
        title: receipt.isFullySettled ? 'Account Settled!' : 'Payment Recorded',
        message: `Received ${cur} ${receipt.amountPaid.toLocaleString()} from ${receipt.customerName}.`,
      });

      onSettled(receipt);
      onClose();
    } catch (err: unknown) {
      playPosSound('error');
      const msg = err instanceof Error ? err.message : 'Failed to record Khata settlement.';
      setError(msg);
      showToast({ type: 'error', title: 'Settlement Failed', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="record-payment-drawer-backdrop"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        id="record-payment-drawer-panel"
        className="w-full max-w-lg h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex-none flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 shrink-0">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-100 truncate">
                Record Payment &amp; Settle Khata
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Atomically reduces due balance &amp; generates settlement receipt
              </p>
            </div>
          </div>
          <button
            id="close-record-payment-drawer-btn"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form id="record-payment-drawer-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Customer Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-amber-400" />
              Customer <span className="text-rose-400">*</span>
            </label>
            <select
              id="settle-customer-select"
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            >
              {customers.map((c) => (
                <option key={c.customerId} value={c.customerId}>
                  {c.name} ({c.phone}){c.rfidTag ? ` [${c.rfidTag}]` : ''} - Due: {cur}{' '}
                  {c.currentBalance.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          {/* Live Settlement Preview Card */}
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
                {isFullSettlement ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    Full Settlement
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Current Due
                  </span>
                  <span className="text-base font-extrabold font-mono text-rose-400">
                    {cur} {currentBalance.toLocaleString()}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    {remainingAfter < 0 ? 'Advance After' : 'Remaining After'}
                  </span>
                  <span
                    className={`text-base font-black font-mono ${
                      remainingAfter <= 0 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {cur} {Math.abs(remainingAfter).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {/* Amount Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Payment Amount ({cur}) <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-2.5 text-slate-500 font-bold text-base">{cur}</span>
              <input
                id="settle-amount-input"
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
                className="w-full pl-12 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 font-mono font-bold text-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
            </div>

            {/* Smart Settlement Presets */}
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {currentBalance > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAmount(String(currentBalance))}
                    className="px-2.5 py-1 text-xs bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 rounded-lg border border-emerald-500/30 font-semibold transition-colors"
                  >
                    Full ({cur} {currentBalance.toLocaleString()})
                  </button>
                  {currentBalance >= 100 ? (
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.round(currentBalance / 2)))}
                      className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 font-medium transition-colors"
                    >
                      50% ({cur} {Math.round(currentBalance / 2).toLocaleString()})
                    </button>
                  ) : null}
                </>
              ) : null}
              {[500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700 font-mono transition-colors"
                >
                  {cur} {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-amber-400" />
              Payment Method
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPaymentMethod(opt.value)}
                    className={`py-2.5 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-[11px]">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reference / Slip # */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-amber-400" />
              Transaction / Voucher # (Optional)
            </label>
            <input
              id="settle-ref-input"
              type="text"
              placeholder="e.g. FONEPAY-8842, Cash Slip #12"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-400" />
              Settlement Notes
            </label>
            <textarea
              id="settle-notes-input"
              rows={2}
              placeholder="e.g. Partial settlement paid in cash at counter"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 resize-none"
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
            id="submit-settle-payment-btn"
            type="submit"
            disabled={isSubmitting || customers.length === 0}
            form="record-payment-drawer-form"
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-colors flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <ButtonSpinner className="w-4 h-4 text-white" />
                <span>Settling...</span>
              </>
            ) : (
              <>
                <ArrowDownLeft className="w-4 h-4" />
                <span>{isFullSettlement ? 'Settle & Preview Receipt' : 'Record Payment'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
