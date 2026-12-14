'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CustomerLedgerSummaryDto,
  KhataEntryType,
  KhataSettlementReceiptDto,
  KhataTransactionDto,
  PagedResultDto,
} from '@/types';
import { khataApi } from '@/lib/api';
import { useSettings } from '@/context/SettingsContext';
import { useToast } from '@/context/ToastContext';
import { PageLoader, ErrorState } from '@/components/Loader';
import { formatLocalTime } from '@/lib/utils';
import {
  ArrowLeft,
  Phone,
  MapPin,
  Radio,
  ShieldAlert,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  SlidersHorizontal,
  Receipt,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

interface CustomerLedgerDetailViewProps {
  customerId: string;
  initialSummary?: CustomerLedgerSummaryDto | null;
  refreshSignal: number;
  onBack: () => void;
  onOpenRecordPayment: (customer: CustomerLedgerSummaryDto) => void;
  onOpenAddCredit: (customer: CustomerLedgerSummaryDto) => void;
  onPreviewReceipt: (receipt: KhataSettlementReceiptDto) => void;
}

const PAGE_SIZE = 15;

const buildReceiptFromTransaction = (tx: KhataTransactionDto): KhataSettlementReceiptDto => {
  const dateCompact = tx.createdAt.slice(0, 10).replace(/-/g, '');
  const seqStr = String(tx.ledgerSequence).padStart(4, '0');
  const shortId = tx.id.replace(/-/g, '').slice(0, 4).toUpperCase();
  return {
    receiptNumber: `KHT-${dateCompact}-${seqStr}-${shortId}`,
    transactionId: tx.id,
    customerId: tx.customerId,
    customerName: tx.customerName,
    customerPhone: tx.customerPhone,
    customerRfidTag: tx.customerRfidTag,
    previousBalance: tx.balanceBefore,
    amountPaid: tx.amount,
    remainingBalance: tx.balanceAfter,
    isFullySettled: tx.balanceAfter <= 0,
    paymentMethod: tx.paymentMethod,
    referenceNumber: tx.referenceNumber,
    notes: tx.notes,
    recordedBy: tx.createdBy,
    settledAt: tx.createdAt,
    transaction: tx,
  };
};

const getRunningBalanceBadgeClass = (balance: number, creditLimit: number): string => {
  if (balance < 0) {
    return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  }
  if (balance === 0) {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
  if (creditLimit > 0 && balance > creditLimit) {
    return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  }
  return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
};

export const CustomerLedgerDetailView: React.FC<CustomerLedgerDetailViewProps> = ({
  customerId,
  initialSummary = null,
  refreshSignal,
  onBack,
  onOpenRecordPayment,
  onOpenAddCredit,
  onPreviewReceipt,
}) => {
  const { storeProfile, formatDate, language } = useSettings();
  const { showToast } = useToast();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  const [summary, setSummary] = useState<CustomerLedgerSummaryDto | null>(initialSummary);
  const [txPage, setTxPage] = useState<PagedResultDto<KhataTransactionDto> | null>(null);
  const [page, setPage] = useState(1);
  const [entryTypeFilter, setEntryTypeFilter] = useState<KhataEntryType | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [manualReloadCount, setManualReloadCount] = useState(0);

  const loadDetail = useCallback(() => {
    setManualReloadCount((c) => c + 1);
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      khataApi.getCustomerSummary(customerId),
      khataApi.getCustomerTransactions(customerId, {
        page,
        pageSize: PAGE_SIZE,
        entryType: entryTypeFilter,
      }),
    ])
      .then(([summaryRes, txRes]) => {
        if (!active) return;
        setSummary(summaryRes);
        setTxPage(txRes);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load customer ledger details.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [customerId, page, entryTypeFilter, refreshSignal, manualReloadCount]);

  const handleFilterChange = (next: KhataEntryType | 'ALL') => {
    setEntryTypeFilter(next);
    setPage(1);
  };

  const handleWhatsAppReminder = () => {
    if (!summary) return;
    const digits = summary.phone.replace(/\D/g, '');
    const cleanPhone = digits.length === 10 ? `977${digits}` : digits;
    const shopName = storeProfile?.storeName || 'HisabFlow';
    const msg =
      language === 'np'
        ? `नमस्ते ${summary.name} ज्यू, ${shopName} मा तपाईंको जम्मा बाँकी रकम ${cur} ${summary.currentBalance.toLocaleString()} छ। कृपया समयमै भुक्तानी गरिदिनुहुन अनुरोध छ। धन्यवाद!`
        : `Namaste ${summary.name}, your outstanding Khata balance at ${shopName} is ${cur} ${summary.currentBalance.toLocaleString()}. Please arrange settlement at your convenience. Thank you!`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    showToast({
      type: 'info',
      title: 'WhatsApp Reminder Opened',
      message: `Prepared balance reminder for ${summary.name}.`,
    });
  };

  if (isLoading && !summary) {
    return <PageLoader text="Loading customer ledger..." />;
  }

  if (error && !summary) {
    return <ErrorState title="Unable to load customer ledger" message={error} onRetry={loadDetail} />;
  }

  if (!summary) {
    return null;
  }

  const limitUsedPercent =
    summary.creditLimit > 0
      ? Math.min(100, Math.round((Math.max(0, summary.currentBalance) / summary.creditLimit) * 100))
      : 0;
  const transactions = txPage?.items ?? [];

  return (
    <div className="space-y-5 pb-10">
      {/* Top Action Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <button
              id="ledger-back-btn"
              type="button"
              onClick={onBack}
              className="mt-0.5 p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-400 transition-colors shrink-0"
              title="Back to Khata Overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-lg shrink-0">
              {summary.name.charAt(0).toUpperCase()}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black text-slate-100 truncate">
                  {summary.name}
                </h1>
                {summary.rfidTag ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono text-[11px] font-semibold">
                    <Radio className="w-3 h-3" />
                    {summary.rfidTag}
                  </span>
                ) : null}
                {summary.isOverLimit ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold">
                    <ShieldAlert className="w-3 h-3" />
                    Over Limit
                  </span>
                ) : null}
                {summary.currentBalance <= 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    {summary.currentBalance < 0 ? 'Advance Credit' : 'Settled'}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-3 flex-wrap text-xs text-slate-400 mt-1">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3 h-3 text-slate-500" />
                  {summary.phone}
                </span>
                {summary.address ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-500" />
                    {summary.address}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {summary.currentBalance > 0 ? (
              <button
                type="button"
                onClick={handleWhatsAppReminder}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                Remind
              </button>
            ) : null}

            <button
              id="detail-add-credit-btn"
              type="button"
              onClick={() => onOpenAddCredit(summary)}
              className="px-3.5 py-2 bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <ArrowUpRight className="w-4 h-4" />
              Add Credit
            </button>

            <button
              id="detail-record-payment-btn"
              type="button"
              onClick={() => onOpenRecordPayment(summary)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <ArrowDownLeft className="w-4 h-4" />
              Record Payment
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
          {/* Current Balance */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {summary.currentBalance < 0 ? 'Advance Credit' : 'Current Due Balance'}
            </span>
            <div
              className={`text-2xl font-black font-mono mt-1 ${
                summary.currentBalance > 0
                  ? 'text-rose-400'
                  : summary.currentBalance < 0
                  ? 'text-sky-400'
                  : 'text-emerald-400'
              }`}
            >
              {cur} {Math.abs(summary.currentBalance).toLocaleString()}
            </div>
            <span className="text-[11px] text-slate-500">
              {summary.transactionCount} immutable ledger entries
            </span>
          </div>

          {/* Credit Limit Utilization */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-slate-400">Credit Limit</span>
              <span className="font-mono font-bold text-slate-200">
                {cur} {summary.creditLimit.toLocaleString()}
              </span>
            </div>
            <div className="mt-2.5">
              <div className="w-full h-2 rounded-sm bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-sm transition-all duration-300 ${
                    summary.isOverLimit
                      ? 'bg-rose-500'
                      : limitUsedPercent > 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${limitUsedPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 mt-1 font-mono">
                <span>{limitUsedPercent}% used</span>
                <span>
                  {cur} {Math.max(0, summary.creditLimit - summary.currentBalance).toLocaleString()} avail
                </span>
              </div>
            </div>
          </div>

          {/* Lifetime Totals */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Lifetime Activity
            </span>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <span className="text-[10px] text-slate-500 block">Total Credit</span>
                <span className="text-sm font-bold font-mono text-rose-300">
                  {cur} {summary.totalCreditGiven.toLocaleString()}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 block">Total Paid</span>
                <span className="text-sm font-bold font-mono text-emerald-300">
                  {cur} {summary.totalPaymentsReceived.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Ledger Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'ALL', label: 'All Entries' },
              { id: 'CreditSale', label: 'Credit Sales' },
              { id: 'PaymentReceived', label: 'Payments' },
              { id: 'Adjustment', label: 'Adjustments' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleFilterChange(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                entryTypeFilter === tab.id
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={loadDetail}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : 'text-slate-400'}`} />
          Refresh
        </button>
      </div>

      {/* Transactions Content */}
      {isLoading && !txPage ? (
        <PageLoader text="Loading transaction history..." />
      ) : error ? (
        <ErrorState title="Failed to load transactions" message={error} onRetry={loadDetail} />
      ) : transactions.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
          <Receipt className="w-10 h-10 mx-auto mb-2 opacity-40" />
          <p className="text-sm font-semibold text-slate-200">No ledger transactions found</p>
          <p className="text-xs text-slate-500 mt-1">
            Use &quot;Add Credit&quot; or &quot;Record Payment&quot; above to append the first entry.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Ledger Cards */}
          <div className="md:hidden space-y-3">
            {transactions.map((tx) => {
              const isCredit = tx.entryType === 'CreditSale';
              const isPayment = tx.entryType === 'PaymentReceived';
              const balBadgeClass = getRunningBalanceBadgeClass(tx.balanceAfter, summary.creditLimit);

              return (
                <div
                  key={tx.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            isCredit
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/25'
                              : isPayment
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                              : 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : isPayment ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <SlidersHorizontal className="w-3 h-3" />
                          )}
                          {isCredit ? 'Credit Sale' : isPayment ? 'Payment' : 'Adjustment'}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">#{tx.ledgerSequence}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {formatDate(tx.createdAt)} • {formatLocalTime(tx.createdAt)}
                      </p>
                    </div>

                    <div className="text-right">
                      <div
                        className={`text-sm font-black font-mono ${
                          tx.signedDelta >= 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {tx.signedDelta >= 0 ? '+' : '-'} {cur} {Math.abs(tx.signedDelta).toLocaleString()}
                      </div>
                      <span
                        className={`inline-flex items-center mt-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${balBadgeClass}`}
                      >
                        Bal: {cur} {tx.balanceAfter.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {tx.notes || tx.referenceNumber ? (
                    <div className="text-xs text-slate-300 bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2">
                      {tx.notes ? <p>{tx.notes}</p> : null}
                      {tx.referenceNumber ? (
                        <span className="text-[10px] font-mono text-amber-400">Ref: {tx.referenceNumber}</span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/70 text-[11px] text-slate-400">
                    <span>
                      {tx.paymentMethod} • by {tx.createdBy}
                    </span>
                    {isPayment ? (
                      <button
                        type="button"
                        onClick={() => onPreviewReceipt(buildReceiptFromTransaction(tx))}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Receipt className="w-3 h-3" />
                        Receipt
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Ledger Table */}
          <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/90 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Seq &amp; Date</th>
                    <th className="py-3.5 px-4">Entry Type</th>
                    <th className="py-3.5 px-4">Notes &amp; Reference</th>
                    <th className="py-3.5 px-4 text-right">Amount Delta</th>
                    <th className="py-3.5 px-4 text-right">Running Balance</th>
                    <th className="py-3.5 px-4 text-center">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {transactions.map((tx) => {
                    const isCredit = tx.entryType === 'CreditSale';
                    const isPayment = tx.entryType === 'PaymentReceived';
                    const balBadgeClass = getRunningBalanceBadgeClass(tx.balanceAfter, summary.creditLimit);

                    return (
                      <tr key={tx.id} className="hover:bg-slate-800/35 transition-colors">
                        <td className="py-3.5 px-4 font-mono">
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                              #{tx.ledgerSequence}
                            </span>
                            <span className="text-slate-200">{formatDate(tx.createdAt)}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {formatLocalTime(tx.createdAt)} • {tx.createdBy}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-[11px] border ${
                              isCredit
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/25'
                                : isPayment
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : isPayment ? (
                              <ArrowDownLeft className="w-3 h-3" />
                            ) : (
                              <SlidersHorizontal className="w-3 h-3" />
                            )}
                            {isCredit ? 'CreditSale' : isPayment ? 'PaymentReceived' : 'Adjustment'}
                          </span>
                          <span className="block text-[10px] text-slate-400 mt-0.5">{tx.paymentMethod}</span>
                        </td>

                        <td className="py-3.5 px-4 max-w-xs">
                          <p className="text-slate-200 font-medium truncate">{tx.notes || '-'}</p>
                          {tx.referenceNumber ? (
                            <span className="text-[10px] font-mono text-amber-400">
                              Ref #{tx.referenceNumber}
                            </span>
                          ) : null}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono">
                          <span
                            className={`text-sm font-black ${
                              tx.signedDelta >= 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {tx.signedDelta >= 0 ? '+' : '-'} {cur}{' '}
                            {Math.abs(tx.signedDelta).toLocaleString()}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            prev: {cur} {tx.balanceBefore.toLocaleString()}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono font-bold text-xs border ${balBadgeClass}`}
                          >
                            {cur} {Math.abs(tx.balanceAfter).toLocaleString()}
                            {tx.balanceAfter === 0 ? ' (Settled)' : tx.balanceAfter < 0 ? ' (Adv)' : ''}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          {isPayment ? (
                            <button
                              type="button"
                              onClick={() => onPreviewReceipt(buildReceiptFromTransaction(tx))}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              Receipt
                            </button>
                          ) : (
                            <span className="text-slate-600 text-[11px]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          {txPage && txPage.totalPages > 1 ? (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
              <span>
                Page <strong className="text-slate-200">{txPage.page}</strong> of{' '}
                <strong className="text-slate-200">{txPage.totalPages}</strong> ({txPage.totalCount}{' '}
                entries)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!txPage.hasPreviousPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-40 hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!txPage.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-40 hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
