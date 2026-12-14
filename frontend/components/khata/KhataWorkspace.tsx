'use client';

import React, { useState, useEffect, useCallback, useDeferredValue } from 'react';
import {
  CustomerLedgerSummaryDto,
  KhataFilterMode,
  KhataOverviewResponseDto,
  KhataSettlementReceiptDto,
  KhataSortMode,
} from '@/types';
import { khataApi } from '@/lib/api';
import { useSettings } from '@/context/SettingsContext';
import { PageLoader, ErrorState } from '@/components/Loader';
import { AddCreditDrawer } from '@/components/khata/AddCreditDrawer';
import { RecordPaymentDrawer } from '@/components/khata/RecordPaymentDrawer';
import { SettlementReceiptPreview } from '@/components/khata/SettlementReceiptPreview';
import { CustomerLedgerDetailView } from '@/components/khata/CustomerLedgerDetailView';
import { AddKhataCustomerDrawer } from '@/components/khata/AddKhataCustomerDrawer';
import {
  Search,
  UserPlus,
  Phone,
  MapPin,
  Radio,
  ShieldAlert,
  CheckCircle2,
  Users,
  Wallet,
  FileText,
  MessageSquare,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

interface KhataWorkspaceProps {
  initialCustomerId?: string | null;
  onLedgerMutated?: () => void;
  onOpenExternalAddCustomer?: () => void;
  syncUrl?: boolean;
}

const OVERVIEW_PAGE_SIZE = 20;

export const KhataWorkspace: React.FC<KhataWorkspaceProps> = ({
  initialCustomerId = null,
  onLedgerMutated,
  onOpenExternalAddCustomer,
  syncUrl = true,
}) => {
  const { storeProfile, formatDate, language, t } = useSettings();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  const [overview, setOverview] = useState<KhataOverviewResponseDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const deferredSearch = useDeferredValue(searchInput);
  const [filterMode, setFilterMode] = useState<KhataFilterMode>('all');
  const [sortBy, setSortBy] = useState<KhataSortMode>('balance_desc');
  const [page, setPage] = useState(1);

  // Selected customer for ledger detail view
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(initialCustomerId);
  const [selectedCustomerCache, setSelectedCustomerCache] = useState<CustomerLedgerSummaryDto | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  // Quick drawers & receipt modal state
  const [isAddCreditOpen, setIsAddCreditOpen] = useState(false);
  const [addCreditCustomerId, setAddCreditCustomerId] = useState<string | undefined>(undefined);

  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [recordPaymentCustomerId, setRecordPaymentCustomerId] = useState<string | undefined>(undefined);

  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<KhataSettlementReceiptDto | null>(null);

  const [manualReloadCount, setManualReloadCount] = useState(0);

  const loadOverview = useCallback(() => {
    setManualReloadCount((c) => c + 1);
  }, []);

  useEffect(() => {
    let active = true;

    khataApi
      .getCustomersOverview({
        search: deferredSearch,
        filter: filterMode,
        sortBy,
        page,
        pageSize: OVERVIEW_PAGE_SIZE,
      })
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load Digital Khata overview.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [deferredSearch, filterMode, sortBy, page, refreshSignal, manualReloadCount]);

  // Keep URL ?customerId= synced when running on dedicated /khata route
  const selectCustomer = useCallback(
    (customer: CustomerLedgerSummaryDto | null) => {
      const nextId = customer?.customerId ?? null;
      setSelectedCustomerId(nextId);
      setSelectedCustomerCache(customer);

      if (syncUrl && typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (nextId) {
          url.searchParams.set('customerId', nextId);
        } else {
          url.searchParams.delete('customerId');
        }
        window.history.replaceState({}, '', url.toString());
      }
    },
    [syncUrl]
  );

  const triggerRefresh = useCallback(() => {
    setRefreshSignal((s) => s + 1);
    onLedgerMutated?.();
  }, [onLedgerMutated]);

  const handleOpenAddCredit = useCallback((customerId?: string) => {
    setAddCreditCustomerId(customerId);
    setIsAddCreditOpen(true);
  }, []);

  const handleOpenRecordPayment = useCallback((customerId?: string) => {
    setRecordPaymentCustomerId(customerId);
    setIsRecordPaymentOpen(true);
  }, []);

  const handleOpenNewCustomer = useCallback(() => {
    if (onOpenExternalAddCustomer) {
      onOpenExternalAddCustomer();
    } else {
      setIsAddCustomerOpen(true);
    }
  }, [onOpenExternalAddCustomer]);

  const handleWhatsAppReminder = (customer: CustomerLedgerSummaryDto) => {
    const digits = customer.phone.replace(/\D/g, '');
    const cleanPhone = digits.length === 10 ? `977${digits}` : digits;
    const shopName = storeProfile?.storeName || 'HisabFlow';
    const msg =
      language === 'np'
        ? `नमस्ते ${customer.name} ज्यू, ${shopName} मा तपाईंको कुल तिर्न बाँकी रकम (उदारो) ${cur} ${customer.currentBalance.toLocaleString()} छ। कृपया समयमै भुक्तानी गरिदिनुहुन अनुरोध गर्दछौं। धन्यवाद!`
        : `Namaste ${customer.name}, your total outstanding balance at ${shopName} is ${cur} ${customer.currentBalance.toLocaleString()}. Please arrange payment at your earliest convenience. Thank you!`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const drawerCustomers = overview?.customers.items ?? [];
  const drawerCustomerList =
    selectedCustomerCache && !drawerCustomers.some((c) => c.customerId === selectedCustomerCache.customerId)
      ? [selectedCustomerCache, ...drawerCustomers]
      : drawerCustomers;

  // Render Customer Ledger Detail View when a customer is selected
  if (selectedCustomerId) {
    return (
      <>
        <CustomerLedgerDetailView
          customerId={selectedCustomerId}
          initialSummary={selectedCustomerCache}
          refreshSignal={refreshSignal}
          onBack={() => selectCustomer(null)}
          onOpenRecordPayment={(customer) => {
            setSelectedCustomerCache(customer);
            handleOpenRecordPayment(customer.customerId);
          }}
          onOpenAddCredit={(customer) => {
            setSelectedCustomerCache(customer);
            handleOpenAddCredit(customer.customerId);
          }}
          onPreviewReceipt={(receipt) => setActiveReceipt(receipt)}
        />

        <AddCreditDrawer
          key={`detail-credit-${addCreditCustomerId || 'any'}-${isAddCreditOpen}`}
          isOpen={isAddCreditOpen}
          onClose={() => setIsAddCreditOpen(false)}
          customers={drawerCustomerList}
          defaultCustomerId={addCreditCustomerId}
          onSuccess={triggerRefresh}
        />

        <RecordPaymentDrawer
          key={`detail-payment-${recordPaymentCustomerId || 'any'}-${isRecordPaymentOpen}`}
          isOpen={isRecordPaymentOpen}
          onClose={() => setIsRecordPaymentOpen(false)}
          customers={drawerCustomerList}
          defaultCustomerId={recordPaymentCustomerId}
          onSettled={(receipt) => {
            triggerRefresh();
            setActiveReceipt(receipt);
          }}
        />

        <SettlementReceiptPreview
          receipt={activeReceipt}
          isOpen={!!activeReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      </>
    );
  }

  if (isLoading && !overview) {
    return <PageLoader text="Loading Digital Khata ledger..." />;
  }

  if (error && !overview) {
    return <ErrorState title="Unable to load Digital Khata" message={error} onRetry={loadOverview} />;
  }

  const customersPage = overview?.customers;
  const customers = customersPage?.items ?? [];

  return (
    <div className="space-y-6 pb-12">
      {/* Top KPI Summary Strip: Total Market Receivable + Supporting Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Primary Hero Card: Total Market Receivable */}
        <div className="lg:col-span-5 p-5 rounded-2xl bg-slate-900 border border-amber-500/35 shadow-lg flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider block">
              Total Market Receivable
            </span>
            <div
              id="khata-total-market-receivable"
              className="text-3xl sm:text-4xl font-extrabold font-mono text-amber-400 mt-1 truncate"
            >
              {cur} {(overview?.totalMarketReceivable ?? 0).toLocaleString()}
            </div>
            <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-400 flex-wrap">
              <span>{overview?.activeDebtorsCount ?? 0} customers with dues</span>
              {(overview?.totalAdvanceCredits ?? 0) > 0 ? (
                <span className="text-sky-400 font-mono">
                  • Advance: {cur} {(overview?.totalAdvanceCredits ?? 0).toLocaleString()}
                </span>
              ) : null}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
            <Wallet className="w-6 h-6" />
          </div>
        </div>

        {/* Supporting Metric: Accounts Overview */}
        <div className="lg:col-span-3 p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Khata Accounts
            </span>
            <div className="text-xl font-bold font-mono text-slate-100 mt-1">
              {overview?.totalCustomersCount ?? 0} {t('accounts')}
            </div>
            <div className="flex items-center gap-2 mt-1 text-[11px]">
              <span className="text-emerald-400">{overview?.settledCount ?? 0} settled</span>
              {(overview?.overLimitCount ?? 0) > 0 ? (
                <span className="text-rose-400 font-semibold">
                  • {overview?.overLimitCount} over limit
                </span>
              ) : null}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-800 text-slate-400 border border-slate-700/80">
            <Users className="w-5 h-5" />
          </div>
        </div>

        {/* Quick Actions Card */}
        <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Quick Ledger Actions
            </span>
            <button
              id="khata-add-customer-btn"
              type="button"
              onClick={handleOpenNewCustomer}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              New Customer
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              id="khata-quick-record-payment-btn"
              type="button"
              disabled={drawerCustomerList.length === 0}
              onClick={() => handleOpenRecordPayment()}
              className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Record Payment</span>
            </button>

            <button
              id="khata-quick-add-credit-btn"
              type="button"
              disabled={drawerCustomerList.length === 0}
              onClick={() => handleOpenAddCredit()}
              className="py-2.5 px-3 bg-rose-600/90 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Add Credit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search (Name, Phone, or RFID Tag) + Filter & Sort Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
        {/* Search Input */}
        <div className="relative flex-1 max-w-lg">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-500" />
          <input
            id="khata-customer-search"
            type="text"
            placeholder="Search by customer name, phone, or RFID tag..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-16 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-xs placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
          {searchInput ? (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setPage(1);
              }}
              className="absolute right-3 top-2 text-xs text-slate-400 hover:text-slate-100"
            >
              Clear
            </button>
          ) : (
            <span className="absolute right-3 top-2 inline-flex items-center gap-1 text-[10px] text-sky-400/80 font-mono pointer-events-none">
              <Radio className="w-3 h-3" />
              RFID
            </span>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `All (${overview?.totalCustomersCount ?? 0})`, activeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
              { id: 'due', label: `With Due (${overview?.activeDebtorsCount ?? 0})`, activeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/30' },
              { id: 'over_limit', label: `Over Limit (${overview?.overLimitCount ?? 0})`, activeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
              { id: 'settled', label: `Settled (${overview?.settledCount ?? 0})`, activeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              id={`khata-filter-${tab.id}`}
              type="button"
              onClick={() => {
                setFilterMode(tab.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterMode === tab.id
                  ? tab.activeClass
                  : 'text-slate-400 hover:text-slate-200 bg-slate-950 border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Sort & Refresh */}
        <div className="flex items-center gap-2">
          <select
            id="khata-sort-select"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as KhataSortMode);
              setPage(1);
            }}
            className="px-2.5 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
          >
            <option value="balance_desc">Highest Due First</option>
            <option value="balance_asc">Lowest Balance First</option>
            <option value="name">Name (A-Z)</option>
            <option value="recent">Recent Activity</option>
          </select>

          <button
            type="button"
            onClick={loadOverview}
            title="Refresh customer ledger"
            className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-amber-400 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Mobile Customer Cards */}
      <div className="md:hidden space-y-3">
        {customers.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-slate-500">
            <Users className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
            <p className="text-sm font-semibold text-slate-300">No matching customers found</p>
            <p className="text-xs text-slate-500 mt-1">Try searching by name, phone number, or RFID tag.</p>
          </div>
        ) : (
          customers.map((customer) => {
            const hasDue = customer.currentBalance > 0;
            const hasAdvance = customer.currentBalance < 0;

            return (
              <div
                key={customer.customerId}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => selectCustomer(customer)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-400 font-bold text-sm shrink-0">
                      {customer.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-100 truncate">{customer.name}</div>
                      <div className="text-xs text-slate-400 font-mono flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-500" />
                          {customer.phone}
                        </span>
                        {customer.rfidTag ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 text-[10px]">
                            <Radio className="w-2.5 h-2.5" />
                            {customer.rfidTag}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>

                  <div className="text-right shrink-0">
                    {hasDue ? (
                      <div>
                        <span className="text-sm font-black font-mono text-rose-400 block">
                          {cur} {customer.currentBalance.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {customer.isOverLimit ? 'Over Limit' : 'Due'}
                        </span>
                      </div>
                    ) : hasAdvance ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/25 rounded-md font-mono">
                        Adv {cur} {Math.abs(customer.currentBalance).toLocaleString()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-md">
                        Settled
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => handleOpenRecordPayment(customer.customerId)}
                    className="py-2 px-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-colors"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Pay</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenAddCredit(customer.customerId)}
                    className="py-2 px-2 bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1 transition-colors"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Credit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectCustomer(customer)}
                    className="py-2 px-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 flex items-center justify-center gap-1 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-amber-400" />
                    <span>Ledger</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Customer Directory Table */}
      <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-5">Customer</th>
                <th className="py-3.5 px-5">Phone / RFID Tag</th>
                <th className="py-3.5 px-5 text-right">Due Balance</th>
                <th className="py-3.5 px-5">Credit Limit Usage</th>
                <th className="py-3.5 px-5">Last Activity</th>
                <th className="py-3.5 px-5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                    <p className="text-sm font-semibold text-slate-300">No customers found</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Adjust search (name, phone, RFID tag) or register a new Khata customer.
                    </p>
                  </td>
                </tr>
              ) : (
                customers.map((customer) => {
                  const hasDue = customer.currentBalance > 0;
                  const hasAdvance = customer.currentBalance < 0;
                  const percentUsed =
                    customer.creditLimit > 0
                      ? Math.min(100, Math.round((Math.max(0, customer.currentBalance) / customer.creditLimit) * 100))
                      : 0;

                  return (
                    <tr
                      key={customer.customerId}
                      className="hover:bg-slate-800/40 transition-colors duration-150"
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700/80 flex items-center justify-center text-amber-400 font-bold text-sm shrink-0">
                            {customer.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => selectCustomer(customer)}
                              className="font-bold text-slate-100 hover:text-amber-400 text-left transition-colors text-sm"
                            >
                              {customer.name}
                            </button>
                            {customer.address ? (
                              <span className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5">
                                <MapPin className="w-3 h-3 text-slate-600 shrink-0" />
                                <span className="truncate max-w-[180px]">{customer.address}</span>
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-5">
                        <div className="space-y-1">
                          <span className="flex items-center gap-1.5 text-slate-200 font-mono">
                            <Phone className="w-3 h-3 text-slate-500" />
                            {customer.phone}
                          </span>
                          {customer.rfidTag ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/25 font-mono text-[10px] font-semibold">
                              <Radio className="w-3 h-3" />
                              {customer.rfidTag}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">No RFID tag</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right">
                        {hasDue ? (
                          <div>
                            <span className="text-sm font-black text-rose-400 block font-mono">
                              {cur} {customer.currentBalance.toLocaleString()}
                            </span>
                            {customer.isOverLimit ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 mt-0.5">
                                <ShieldAlert className="w-3 h-3" /> Over Limit
                              </span>
                            ) : null}
                          </div>
                        ) : hasAdvance ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/25 rounded-md font-mono">
                            Advance ({cur} {Math.abs(customer.currentBalance).toLocaleString()})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 rounded-md">
                            <CheckCircle2 className="w-3 h-3" /> Settled ({cur} 0)
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-5 min-w-[155px]">
                        <div className="flex justify-between text-[11px] font-semibold text-slate-400 mb-1">
                          <span>
                            Limit: {cur} {customer.creditLimit.toLocaleString()}
                          </span>
                          <span>{percentUsed}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                          <div
                            className={`h-full rounded-sm transition-all duration-200 ${
                              customer.isOverLimit
                                ? 'bg-rose-500'
                                : percentUsed > 75
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${percentUsed}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-4 px-5">
                        <span className="text-slate-300 font-mono block">
                          {formatDate(customer.lastTransactionAt || customer.updatedAt)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {customer.transactionCount} entries
                        </span>
                      </td>

                      <td className="py-4 px-5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {hasDue ? (
                            <button
                              type="button"
                              onClick={() => handleWhatsAppReminder(customer)}
                              className="h-8 px-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center"
                              title="Send WhatsApp Reminder"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                            </button>
                          ) : null}

                          <button
                            id={`khata-pay-${customer.customerId}`}
                            type="button"
                            onClick={() => handleOpenRecordPayment(customer.customerId)}
                            className="h-8 px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap"
                            title="Record Settlement Payment"
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                            <span>Pay</span>
                          </button>

                          <button
                            id={`khata-credit-${customer.customerId}`}
                            type="button"
                            onClick={() => handleOpenAddCredit(customer.customerId)}
                            className="h-8 px-2.5 bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap"
                            title="Add Credit Sale"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            <span>Credit</span>
                          </button>

                          <button
                            id={`khata-ledger-${customer.customerId}`}
                            type="button"
                            onClick={() => selectCustomer(customer)}
                            className="h-8 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold rounded-lg border border-slate-700 transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap"
                            title="Open Customer Ledger Detail"
                          >
                            <FileText className="w-3.5 h-3.5 text-amber-400" />
                            <span>Ledger</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer & Pagination */}
        <div className="px-5 py-3 border-t border-slate-800/80 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Showing {customers.length} of {customersPage?.totalCount ?? 0} matching accounts
          </span>

          {customersPage && customersPage.totalPages > 1 ? (
            <div className="flex items-center gap-2">
              <span>
                Page {customersPage.page} of {customersPage.totalPages}
              </span>
              <button
                type="button"
                disabled={!customersPage.hasPreviousPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40 hover:bg-slate-800 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={!customersPage.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 disabled:opacity-40 hover:bg-slate-800 inline-flex items-center gap-1"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span>Click any customer to inspect running balance ledger &amp; receipts</span>
          )}
        </div>
      </div>

      {/* Drawers & Receipt Preview */}
      <AddCreditDrawer
        key={`overview-credit-${addCreditCustomerId || 'any'}-${isAddCreditOpen}`}
        isOpen={isAddCreditOpen}
        onClose={() => setIsAddCreditOpen(false)}
        customers={drawerCustomerList}
        defaultCustomerId={addCreditCustomerId}
        onSuccess={triggerRefresh}
      />

      <RecordPaymentDrawer
        key={`overview-payment-${recordPaymentCustomerId || 'any'}-${isRecordPaymentOpen}`}
        isOpen={isRecordPaymentOpen}
        onClose={() => setIsRecordPaymentOpen(false)}
        customers={drawerCustomerList}
        defaultCustomerId={recordPaymentCustomerId}
        onSettled={(receipt) => {
          triggerRefresh();
          setActiveReceipt(receipt);
        }}
      />

      <AddKhataCustomerDrawer
        isOpen={isAddCustomerOpen}
        onClose={() => setIsAddCustomerOpen(false)}
        onCreated={triggerRefresh}
      />

      <SettlementReceiptPreview
        receipt={activeReceipt}
        isOpen={!!activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
