'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  CustomerLedgerSummaryDto,
  PosCartLine,
  PosInvoiceDto,
  PosPaymentMethod,
  PosProductLookupDto,
} from '@/types';
import { khataApi, posApi, productsApi } from '@/lib/api';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { useToast } from '@/context/ToastContext';
import { useSettings } from '@/context/SettingsContext';
import { ButtonSpinner } from '@/components/Loader';
import { formatLocalTime, playPosSound, sanitizeInput } from '@/lib/utils';
import { QuickAddBarcodeProductModal } from '@/components/pos/QuickAddBarcodeProductModal';
import { PosThermalReceipt58mm } from '@/components/pos/PosThermalReceipt58mm';
import {
  ScanBarcode,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Banknote,
  QrCode,
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  Printer,
  History,
  Boxes,
  RefreshCw,
  Radio,
  Sparkles,
} from 'lucide-react';

interface ScanBannerState {
  tone: 'success' | 'warning' | 'error';
  message: string;
  barcode?: string;
}

export const FastPosTerminal: React.FC = () => {
  const { showToast } = useToast();
  const { storeProfile, formatDate } = useSettings();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  // Catalog, Khata customers & recent POS invoices
  const [catalog, setCatalog] = useState<PosProductLookupDto[]>([]);
  const [customers, setCustomers] = useState<CustomerLedgerSummaryDto[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<PosInvoiceDto[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [reloadCount, setReloadCount] = useState(0);

  // Active View Tab
  const [subTab, setSubTab] = useState<'BILLING' | 'RECENT'>('BILLING');

  // Search & manual barcode bar
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [manualBarcodeInput, setManualBarcodeInput] = useState('');
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false);

  // Cart & Checkout state
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('Cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [orderDiscountInput, setOrderDiscountInput] = useState('');
  const [applyVat, setApplyVat] = useState(false);
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [notes, setNotes] = useState('');
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // Feedback banner, Unknown-Barcode Quick Add Modal, and 58mm Receipt Preview
  const [scanBanner, setScanBanner] = useState<ScanBannerState | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [activeReceiptInvoice, setActiveReceiptInvoice] = useState<PosInvoiceDto | null>(null);

  const flashBanner = useCallback((next: ScanBannerState) => {
    setScanBanner(next);
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = setTimeout(() => {
      setScanBanner(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // Parallel load of catalog, Khata customers, and recent POS invoices
  useEffect(() => {
    let active = true;

    Promise.all([
      productsApi.getAll(),
      khataApi.getCustomersOverview({ page: 1, pageSize: 100, sortBy: 'name' }),
      posApi.getRecentInvoices(20),
    ])
      .then(([rawProducts, khataOverview, invoices]) => {
        if (!active) return;
        const mappedProducts: PosProductLookupDto[] = rawProducts.map((p) => ({
          id: p.id,
          name: p.name,
          barcode: p.barcode || '',
          category: p.category,
          unit: p.unit || 'pcs',
          sellingPrice: p.sellingPrice,
          stockQuantity: p.stockQuantity,
          minStockAlert: p.minStockAlert,
          brand: p.brand || null,
          imageUrl: p.imageUrl || null,
        }));
        setCatalog(mappedProducts);
        setCustomers(khataOverview.customers.items);
        setRecentInvoices(invoices);
      })
      .catch((err: unknown) => {
        if (!active) return;
        showToast({
          type: 'error',
          title: 'POS Sync Warning',
          message: err instanceof Error ? err.message : 'Unable to load POS catalog.',
        });
      })
      .finally(() => {
        if (active) setIsLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [reloadCount, showToast]);

  const addOrIncrementProductInCart = useCallback(
    (product: PosProductLookupDto) => {
      let stockBlocked = false;
      let nextQtyForBanner = 1;

      setCart((prev) => {
        const existingIdx = prev.findIndex((item) => item.productId === product.id);
        const existingQty = existingIdx >= 0 ? prev[existingIdx].quantity : 0;
        const desiredQty = existingQty + 1;

        if (product.stockQuantity < desiredQty) {
          stockBlocked = true;
          return prev;
        }

        nextQtyForBanner = desiredQty;

        if (existingIdx >= 0) {
          return prev.map((line, idx) =>
            idx === existingIdx
              ? {
                  ...line,
                  quantity: desiredQty,
                  availableStock: product.stockQuantity,
                }
              : line
          );
        }

        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            barcode: product.barcode || null,
            unit: product.unit || 'pcs',
            unitPrice: product.sellingPrice,
            quantity: 1,
            discount: 0,
            availableStock: product.stockQuantity,
            minStockAlert: product.minStockAlert,
          },
        ];
      });

      if (stockBlocked) {
        playPosSound('error');
        const msg =
          product.stockQuantity <= 0
            ? `'${product.name}' is OUT OF STOCK (0 ${product.unit} available).`
            : `Insufficient stock for '${product.name}' — only ${product.stockQuantity} ${product.unit} available.`;
        flashBanner({ tone: 'warning', message: msg, barcode: product.barcode || undefined });
        showToast({ type: 'warning', title: 'Insufficient Stock', message: msg });
        return;
      }

      playPosSound('beep');
      flashBanner({
        tone: 'success',
        message: `Scanned: ${product.name} — Qty ${nextQtyForBanner} (${cur} ${product.sellingPrice.toLocaleString()})`,
        barcode: product.barcode || undefined,
      });
    },
    [cur, flashBanner, showToast]
  );

  // Core barcode scan handler invoked by both global <40ms keyboard-wedge hook and manual barcode submit
  const handleBarcodeScan = useCallback(
    async (rawBarcode: string) => {
      const clean = rawBarcode.trim();
      if (!clean) return;

      setIsLookingUpBarcode(true);
      try {
        const found = await posApi.getProductByBarcode(clean);
        if (found) {
          // Refresh local catalog entry with latest DB stock/price
          setCatalog((prev) => {
            const exists = prev.some((p) => p.id === found.id);
            return exists ? prev.map((p) => (p.id === found.id ? found : p)) : [found, ...prev];
          });
          addOrIncrementProductInCart(found);
        } else {
          // Unknown barcode -> trigger Quick Add Product modal pre-filled with scanned barcode!
          playPosSound('error');
          flashBanner({
            tone: 'error',
            message: `Unknown barcode '${clean}' — opening Quick Add Product modal.`,
            barcode: clean,
          });
          setUnknownBarcode(clean);
        }
      } catch (err: unknown) {
        playPosSound('error');
        const msg = err instanceof Error ? err.message : 'Barcode lookup failed.';
        flashBanner({ tone: 'error', message: msg, barcode: clean });
        showToast({ type: 'error', title: 'Scanner Lookup Error', message: msg });
      } finally {
        setIsLookingUpBarcode(false);
      }
    },
    [addOrIncrementProductInCart, flashBanner, showToast]
  );

  // Global <40ms keyboard-wedge scanner hook (works anywhere on screen without focusing an input!)
  const isAnyModalOpen = !!unknownBarcode || !!activeReceiptInvoice;
  useBarcodeScanner({
    onScan: handleBarcodeScan,
    enabled: !isAnyModalOpen && subTab === 'BILLING',
    maxKeystrokeIntervalMs: 40,
    minLength: 3,
  });

  const handleManualBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBarcodeInput.trim()) return;
    const code = manualBarcodeInput.trim();
    setManualBarcodeInput('');
    await handleBarcodeScan(code);
  };

  // Cart item mutations
  const updateCartQuantity = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.productId !== productId));
      return;
    }

    const line = cart.find((l) => l.productId === productId);
    if (!line) return;

    if (nextQty > line.availableStock) {
      playPosSound('error');
      const msg = `Insufficient stock for '${line.name}'. Max available: ${line.availableStock} ${line.unit}.`;
      flashBanner({ tone: 'warning', message: msg });
      showToast({ type: 'warning', title: 'Stock Limit Reached', message: msg });
      return;
    }

    setCart((prev) =>
      prev.map((l) => {
        if (l.productId !== productId) return l;
        const maxDisc = nextQty * l.unitPrice;
        return {
          ...l,
          quantity: nextQty,
          discount: Math.min(l.discount, maxDisc),
        };
      })
    );
  };

  const updateCartUnitPrice = (productId: string, rawVal: string) => {
    const num = parseFloat(rawVal);
    const safePrice = isNaN(num) || num < 0 ? 0 : num;
    setCart((prev) =>
      prev.map((l) => {
        if (l.productId !== productId) return l;
        const maxDisc = l.quantity * safePrice;
        return {
          ...l,
          unitPrice: safePrice,
          discount: Math.min(l.discount, maxDisc),
        };
      })
    );
  };

  const updateCartDiscount = (productId: string, rawVal: string) => {
    const num = parseFloat(rawVal);
    setCart((prev) =>
      prev.map((l) => {
        if (l.productId !== productId) return l;
        const lineGross = l.quantity * l.unitPrice;
        const safeDisc = isNaN(num) || num < 0 ? 0 : Math.min(num, lineGross);
        return { ...l, discount: safeDisc };
      })
    );
  };

  const removeCartLine = (productId: string) => {
    setCart((prev) => prev.filter((l) => l.productId !== productId));
  };

  // Derived Totals
  const totals = useMemo(() => {
    const grossSubtotal = cart.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    const itemDiscountTotal = cart.reduce((sum, l) => sum + l.discount, 0);
    const netAfterItemDiscount = Math.max(0, grossSubtotal - itemDiscountTotal);
    const parsedOrderDisc = parseFloat(orderDiscountInput);
    const orderDiscount =
      isNaN(parsedOrderDisc) || parsedOrderDisc < 0
        ? 0
        : Math.min(parsedOrderDisc, netAfterItemDiscount);
    const totalDiscount = itemDiscountTotal + orderDiscount;
    const taxableAmount = Math.max(0, grossSubtotal - totalDiscount);
    const taxAmount = applyVat ? Math.round(taxableAmount * 0.13 * 100) / 100 : 0;
    const grandTotal = Math.round((taxableAmount + taxAmount) * 100) / 100;
    const totalUnits = cart.reduce((sum, l) => sum + l.quantity, 0);

    return {
      grossSubtotal,
      itemDiscountTotal,
      orderDiscount,
      totalDiscount,
      taxAmount,
      grandTotal,
      totalUnits,
    };
  }, [cart, orderDiscountInput, applyVat]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.customerId === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const projectedKhataBalance = selectedCustomer
    ? selectedCustomer.currentBalance + totals.grandTotal
    : totals.grandTotal;
  const isKhataOverLimit =
    paymentMethod === 'Khata' &&
    selectedCustomer !== null &&
    selectedCustomer.creditLimit > 0 &&
    projectedKhataBalance > selectedCustomer.creditLimit;

  const parsedTendered = parseFloat(cashTenderedInput);
  const effectiveCashTendered =
    !isNaN(parsedTendered) && parsedTendered > 0 ? parsedTendered : totals.grandTotal;
  const cashChangeDue = Math.max(0, effectiveCashTendered - totals.grandTotal);
  const isCashShort =
    paymentMethod === 'Cash' &&
    cashTenderedInput.trim() !== '' &&
    !isNaN(parsedTendered) &&
    parsedTendered < totals.grandTotal;

  // Categories & Filtered Catalog
  const categories = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalog.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q))
      );
    });
  }, [catalog, catalogSearch, selectedCategory]);

  // Checkout Handler -> POST /api/pos/checkout
  const handleCheckout = async () => {
    if (cart.length === 0) {
      showToast({ type: 'warning', title: 'Empty Cart', message: 'Scan or add at least one item first.' });
      return;
    }

    if (paymentMethod === 'Khata' && !selectedCustomerId) {
      playPosSound('error');
      showToast({
        type: 'error',
        title: 'Customer Required',
        message: 'Select a Khata customer before completing a credit sale.',
      });
      return;
    }

    if (isKhataOverLimit && selectedCustomer) {
      playPosSound('error');
      showToast({
        type: 'error',
        title: 'Credit Limit Exceeded',
        message: `${selectedCustomer.name}'s projected balance (${cur} ${projectedKhataBalance.toLocaleString()}) exceeds limit (${cur} ${selectedCustomer.creditLimit.toLocaleString()}).`,
      });
      return;
    }

    if (isCashShort) {
      playPosSound('error');
      showToast({
        type: 'error',
        title: 'Insufficient Cash Tendered',
        message: `Cash received (${cur} ${parsedTendered}) is less than Grand Total (${cur} ${totals.grandTotal}).`,
      });
      return;
    }

    try {
      setIsCheckingOut(true);

      const invoice = await posApi.checkout({
        paymentMethod,
        customerId: selectedCustomerId || null,
        items: cart.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discount: line.discount,
        })),
        orderDiscount: totals.orderDiscount,
        taxAmount: totals.taxAmount,
        amountTendered: paymentMethod === 'Cash' ? effectiveCashTendered : totals.grandTotal,
        notes: sanitizeInput(notes, 500) || null,
      });

      playPosSound('checkout');
      showToast({
        type: 'success',
        title: `Invoice ${invoice.invoiceNumber} Created`,
        message: `${cur} ${invoice.grandTotal.toLocaleString()} paid via ${invoice.paymentMethod}.`,
      });

      // Reset active cart & open 58mm thermal receipt preview immediately
      setCart([]);
      setOrderDiscountInput('');
      setCashTenderedInput('');
      setNotes('');
      setActiveReceiptInvoice(invoice);
      setReloadCount((c) => c + 1);
    } catch (err: unknown) {
      playPosSound('error');
      const msg = err instanceof Error ? err.message : 'POS checkout failed.';
      flashBanner({ tone: 'error', message: msg });
      showToast({ type: 'error', title: 'Checkout Failed', message: msg });
    } finally {
      setIsCheckingOut(false);
    }
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Top Status & Mode Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Sub-tab Switcher */}
          <div className="flex items-center p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              id="pos-tab-billing"
              type="button"
              onClick={() => setSubTab('BILLING')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                subTab === 'BILLING'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              Billing Counter
            </button>
            <button
              id="pos-tab-recent"
              type="button"
              onClick={() => setSubTab('RECENT')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                subTab === 'RECENT'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Recent Bills ({recentInvoices.length})
            </button>
          </div>

          {/* Hardware Wedge Scanner Status Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold">Wedge Scanner Ready</span>
            <span className="text-[10px] font-mono text-emerald-400/80 hidden sm:inline">
              (&lt;40ms Hands-Free)
            </span>
          </div>
        </div>

        {/* Direct Barcode Scan / Entry Input (for manual barcode testing or paste) */}
        <form onSubmit={handleManualBarcodeSubmit} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <ScanBarcode className="absolute left-3 top-2.5 w-4 h-4 text-amber-400" />
            <input
              id="pos-manual-barcode-input"
              type="text"
              placeholder="Scan or type barcode & press Enter..."
              value={manualBarcodeInput}
              onChange={(e) => setManualBarcodeInput(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700/90 rounded-xl text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>
          <button
            id="pos-manual-barcode-btn"
            type="submit"
            disabled={isLookingUpBarcode || !manualBarcodeInput.trim()}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold rounded-xl transition-colors shrink-0"
          >
            {isLookingUpBarcode ? '...' : 'Lookup'}
          </button>
          <button
            type="button"
            onClick={() => setReloadCount((c) => c + 1)}
            title="Refresh inventory & customers"
            className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-amber-400 transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </form>
      </div>

      {/* Live Scan / Stock Warning Banner */}
      {scanBanner ? (
        <div
          id="pos-scan-feedback-banner"
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 animate-in fade-in duration-150 ${
            scanBanner.tone === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200'
              : scanBanner.tone === 'warning'
              ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {scanBanner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="truncate">{scanBanner.message}</span>
          </div>
          {scanBanner.barcode ? (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950/60 border border-white/10 shrink-0">
              {scanBanner.barcode}
            </span>
          ) : null}
        </div>
      ) : null}

      {subTab === 'RECENT' ? (
        /* Recent POS Invoices Table */
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-100">Recent POS Checkout Invoices</h3>
            <span className="text-xs text-slate-400">Click Receipt to preview or print 58mm bill</span>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-semibold text-slate-300">No recent POS invoices yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Mode</th>
                    <th className="py-3 px-4 text-right">Grand Total</th>
                    <th className="py-3 px-4 text-center">58mm Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-amber-400">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300">
                        {formatDate(inv.createdAt)} • {formatLocalTime(inv.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-200">
                        {inv.customerName || 'Walk-in Customer'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            inv.paymentMethod === 'Khata'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : inv.paymentMethod === 'QR'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {inv.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-slate-100">
                        {cur} {inv.grandTotal.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setActiveReceiptInvoice(inv)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Two-Column POS Billing Counter */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLUMNS: Product Catalog Grid & Quick Search */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-500" />
                <input
                  id="pos-catalog-search"
                  type="text"
                  placeholder="Filter catalog by product name, brand, or barcode..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <button
                type="button"
                onClick={() => setUnknownBarcode('')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-400 inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Quick Product
              </button>
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                    selectedCategory === cat
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Product Tiles */}
            {filteredCatalog.length === 0 ? (
              <div className="py-14 text-center text-slate-500 space-y-2">
                <Boxes className="w-9 h-9 mx-auto opacity-40" />
                <p className="text-sm font-semibold text-slate-300">No matching products</p>
                <p className="text-xs text-slate-500">
                  Scan any new barcode to auto-open the Quick Add Product modal.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[64vh] overflow-y-auto pr-1 custom-scrollbar">
                {filteredCatalog.map((prod) => {
                  const inCart = cart.find((c) => c.productId === prod.id);
                  const isOut = prod.stockQuantity <= 0;
                  const isLow = !isOut && prod.stockQuantity <= prod.minStockAlert;

                  return (
                    <button
                      key={prod.id}
                      id={`pos-tile-${prod.id}`}
                      type="button"
                      onClick={() => addOrIncrementProductInCart(prod)}
                      className={`p-3.5 rounded-xl border text-left flex flex-col justify-between gap-2.5 transition-all relative ${
                        isOut
                          ? 'bg-slate-950/50 border-rose-500/25 opacity-65 hover:border-rose-500/50'
                          : inCart
                          ? 'bg-amber-500/10 border-amber-500/50 shadow-sm'
                          : 'bg-slate-950/90 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-100 line-clamp-2 leading-snug">
                            {prod.name}
                          </span>
                          {inCart ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 font-mono font-black text-[10px] shrink-0">
                              x{inCart.quantity}
                            </span>
                          ) : null}
                        </div>

                        {prod.barcode ? (
                          <span className="block text-[10px] font-mono text-slate-500 truncate">
                            {prod.barcode}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-end justify-between gap-1 pt-2 border-t border-slate-800/70">
                        <div>
                          <span className="text-sm font-black font-mono text-amber-400">
                            {cur} {prod.sellingPrice.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-500">/{prod.unit}</span>
                        </div>

                        <span
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                            isOut
                              ? 'bg-rose-500/15 text-rose-300'
                              : isLow
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-emerald-500/10 text-emerald-400'
                          }`}
                        >
                          {isOut ? 'Out' : `${prod.stockQuantity} ${prod.unit}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT 5 COLUMNS: Active POS Cart & Checkout Payment Panel */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden">
            {/* Cart Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-extrabold text-slate-100">
                  Current Bill ({cart.length} {cart.length === 1 ? 'item' : 'items'})
                </h3>
              </div>

              {cart.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300 transition-colors"
                >
                  Clear Cart
                </button>
              ) : null}
            </div>

            {/* Cart Items List */}
            <div className="p-4 space-y-2.5 max-h-[38vh] overflow-y-auto custom-scrollbar">
              {cart.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-slate-500">
                  <ScanBarcode className="w-9 h-9 mx-auto text-slate-600" />
                  <p className="text-xs font-semibold text-slate-300">Ready to scan</p>
                  <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                    Scan any product barcode with your USB/Bluetooth scanner — no need to click an input box.
                  </p>
                </div>
              ) : (
                cart.map((line) => {
                  const lineGross = line.quantity * line.unitPrice;
                  const lineNet = Math.max(0, lineGross - line.discount);
                  const atMaxStock = line.quantity >= line.availableStock;

                  return (
                    <div
                      key={line.productId}
                      className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">{line.name}</div>
                          <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2">
                            {line.barcode ? <span>#{line.barcode}</span> : null}
                            <span className={atMaxStock ? 'text-amber-400 font-semibold' : ''}>
                              Stock: {line.availableStock} {line.unit}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-black font-mono text-slate-100">
                            {cur} {lineNet.toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCartLine(line.productId)}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                            aria-label={`Remove ${line.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Qty Stepper + Unit Price + Line Discount */}
                      <div className="grid grid-cols-3 gap-2 items-center pt-1 border-t border-slate-800/60">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(line.productId, line.quantity - 1)}
                            className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-mono font-bold text-xs text-slate-100">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(line.productId, line.quantity + 1)}
                            className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div>
                          <label className="text-[9px] uppercase text-slate-500 block">Rate ({cur})</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={line.unitPrice}
                            onChange={(e) => updateCartUnitPrice(line.productId, e.target.value)}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-800 rounded-md font-mono text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="text-[9px] uppercase text-slate-500 block">Disc ({cur})</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={line.discount || ''}
                            placeholder="0"
                            onChange={(e) => updateCartDiscount(line.productId, e.target.value)}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-800 rounded-md font-mono text-xs text-emerald-300 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totals & Payment Selector */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-3.5">
              {/* Order Discount & VAT Toggle */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Bill Disc ({cur}):</span>
                  <input
                    id="pos-order-discount-input"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={orderDiscountInput}
                    onChange={(e) => setOrderDiscountInput(e.target.value)}
                    className="w-20 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded-lg font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-300">
                  <input
                    type="checkbox"
                    checked={applyVat}
                    onChange={(e) => setApplyVat(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span>+13% VAT</span>
                </label>
              </div>

              {/* Financial Summary Box */}
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs font-mono">
                <div className="flex justify-between text-slate-400">
                  <span className="font-sans">Subtotal ({totals.totalUnits} units)</span>
                  <span>
                    {cur} {totals.grossSubtotal.toLocaleString()}
                  </span>
                </div>
                {totals.totalDiscount > 0 ? (
                  <div className="flex justify-between text-emerald-400">
                    <span className="font-sans">Total Discount</span>
                    <span>
                      - {cur} {totals.totalDiscount.toLocaleString()}
                    </span>
                  </div>
                ) : null}
                {totals.taxAmount > 0 ? (
                  <div className="flex justify-between text-slate-300">
                    <span className="font-sans">VAT (13%)</span>
                    <span>
                      {cur} {totals.taxAmount.toLocaleString()}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between items-baseline pt-2 border-t border-slate-800">
                  <span className="font-sans text-xs font-extrabold uppercase text-amber-400">
                    Payable Total
                  </span>
                  <span id="pos-grand-total" className="text-2xl font-black text-amber-400">
                    {cur} {totals.grandTotal.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Payment Mode Selector: Cash | QR | Khata */}
              <div>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Payment Method
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'Cash', label: 'Cash', icon: Banknote, active: 'bg-emerald-500/20 border-emerald-500 text-emerald-300' },
                      { id: 'QR', label: 'QR Pay', icon: QrCode, active: 'bg-sky-500/20 border-sky-500 text-sky-300' },
                      { id: 'Khata', label: 'Khata Credit', icon: BookOpen, active: 'bg-rose-500/20 border-rose-500 text-rose-300' },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const isSelected = paymentMethod === mode.id;
                    return (
                      <button
                        key={mode.id}
                        id={`pos-pay-mode-${mode.id.toLowerCase()}`}
                        type="button"
                        onClick={() => setPaymentMethod(mode.id)}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-colors ${
                          isSelected
                            ? mode.active
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Payment Mode Specific Controls */}
              {paymentMethod === 'Cash' ? (
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-300">
                      Cash Received ({cur})
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCashTenderedInput(String(totals.grandTotal))}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-amber-300"
                      >
                        Exact
                      </button>
                      {[500, 1000].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          onClick={() => setCashTenderedInput(String(bill))}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300"
                        >
                          {bill}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    id="pos-cash-tendered-input"
                    type="number"
                    min="0"
                    step="1"
                    placeholder={totals.grandTotal > 0 ? String(totals.grandTotal) : '0'}
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg font-mono font-bold text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400 font-sans">Change Return Due:</span>
                    <span className={isCashShort ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                      {isCashShort
                        ? `Short ${cur} ${(totals.grandTotal - parsedTendered).toLocaleString()}`
                        : `${cur} ${cashChangeDue.toLocaleString()}`}
                    </span>
                  </div>
                </div>
              ) : null}

              {paymentMethod === 'QR' ? (
                <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-sky-300 block">
                      {storeProfile?.qrBankName || 'FonePay / NepalPay QR'}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      Merchant: {storeProfile?.qrAccountName || storeProfile?.storeName}
                    </span>
                  </div>
                  <span className="font-mono font-black text-sky-300 text-sm">
                    {cur} {totals.grandTotal.toLocaleString()}
                  </span>
                </div>
              ) : null}

              {/* Customer Selector (Required for Khata, Optional for Cash/QR) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Customer {paymentMethod === 'Khata' ? <span className="text-rose-400">*</span> : '(Optional)'}
                  </label>
                  <Link
                    href="/khata"
                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                  >
                    Manage Khata →
                  </Link>
                </div>

                <select
                  id="pos-customer-select"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className={`w-full px-3 py-2 bg-slate-900 border rounded-xl text-xs text-slate-100 focus:outline-none ${
                    paymentMethod === 'Khata' && !selectedCustomerId
                      ? 'border-rose-500/60'
                      : 'border-slate-700'
                  }`}
                >
                  <option value="">
                    {paymentMethod === 'Khata'
                      ? '-- Select Khata Customer (Required) --'
                      : 'Walk-in Customer (Direct)'}
                  </option>
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.name} ({c.phone}){c.rfidTag ? ` [${c.rfidTag}]` : ''} • Due: {cur}{' '}
                      {c.currentBalance.toLocaleString()}
                    </option>
                  ))}
                </select>

                {paymentMethod === 'Khata' && selectedCustomer ? (
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Current Khata Due:</span>
                      <span className="font-mono font-bold text-slate-200">
                        {cur} {selectedCustomer.currentBalance.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300 font-semibold">New Balance After Bill:</span>
                      <span
                        className={`font-mono font-black ${
                          isKhataOverLimit ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      >
                        {cur} {projectedKhataBalance.toLocaleString()}
                      </span>
                    </div>
                    {selectedCustomer.rfidTag ? (
                      <div className="flex items-center gap-1 text-[10px] font-mono text-sky-300">
                        <Radio className="w-3 h-3" />
                        RFID: {selectedCustomer.rfidTag}
                      </div>
                    ) : null}
                    {isKhataOverLimit ? (
                      <div className="flex items-center gap-1.5 text-[11px] text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-2.5 py-1.5 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Exceeds credit limit ({cur} {selectedCustomer.creditLimit.toLocaleString()})
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Submit Checkout CTA */}
              <button
                id="pos-complete-checkout-btn"
                type="button"
                disabled={
                  isCheckingOut ||
                  cart.length === 0 ||
                  (paymentMethod === 'Khata' && (!selectedCustomerId || isKhataOverLimit)) ||
                  isCashShort
                }
                onClick={handleCheckout}
                className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/15 transition-colors flex items-center justify-center gap-2"
              >
                {isCheckingOut ? (
                  <>
                    <ButtonSpinner className="w-4 h-4 text-slate-950" />
                    <span>Processing Checkout...</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-4 h-4" />
                    <span>
                      Complete {paymentMethod} Sale • {cur} {totals.grandTotal.toLocaleString()}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unknown Barcode -> Quick Add Product Modal (pre-filled with scanned barcode) */}
      <QuickAddBarcodeProductModal
        key={`quick-add-${unknownBarcode ?? 'closed'}`}
        isOpen={unknownBarcode !== null}
        scannedBarcode={unknownBarcode ?? ''}
        onClose={() => setUnknownBarcode(null)}
        onCreatedAndAddToCart={(createdProduct) => {
          setCatalog((prev) => [createdProduct, ...prev]);
          addOrIncrementProductInCart(createdProduct);
        }}
      />

      {/* 58mm Thermal Receipt Print Preview */}
      <PosThermalReceipt58mm
        invoice={activeReceiptInvoice}
        isOpen={!!activeReceiptInvoice}
        onClose={() => setActiveReceiptInvoice(null)}
      />
    </div>
  );
};
