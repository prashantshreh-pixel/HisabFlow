'use client';

import React, { useState } from 'react';
import { PosProductLookupDto, ProductUnit } from '@/types';
import { posApi } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { useSettings } from '@/context/SettingsContext';
import { ButtonSpinner } from '@/components/Loader';
import { playPosSound, sanitizeInput } from '@/lib/utils';
import {
  X,
  PackagePlus,
  ScanBarcode,
  Tag,
  Boxes,
  Layers,
} from 'lucide-react';

interface QuickAddBarcodeProductModalProps {
  isOpen: boolean;
  scannedBarcode: string;
  onClose: () => void;
  onCreatedAndAddToCart: (product: PosProductLookupDto) => void;
}

const POS_CATEGORIES = [
  'Packaged Foods & Snacks',
  'Grains & Rice',
  'Oils & Ghee',
  'Staples & Spices',
  'Dairy',
  'Beverages',
  'Household & Cleaning',
  'General',
];

const POS_UNITS: ProductUnit[] = ['pcs', 'pkt', 'kg', 'ltr', 'box', 'dz', 'gm', 'bag'];

export const QuickAddBarcodeProductModal: React.FC<QuickAddBarcodeProductModalProps> = ({
  isOpen,
  scannedBarcode,
  onClose,
  onCreatedAndAddToCart,
}) => {
  const { showToast } = useToast();
  const { storeProfile } = useSettings();
  const cur = storeProfile?.currencySymbol || 'Rs.';

  const [barcode, setBarcode] = useState(scannedBarcode);
  const [name, setName] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('10');
  const [category, setCategory] = useState(POS_CATEGORIES[0]);
  const [unit, setUnit] = useState<ProductUnit>('pcs');
  const [brand, setBrand] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanName = sanitizeInput(name, 200);
    const cleanBarcode = sanitizeInput(barcode, 50);
    const priceNum = parseFloat(sellingPrice);
    const costNum = costPrice ? parseFloat(costPrice) : 0;
    const stockNum = stockQuantity ? parseFloat(stockQuantity) : 1;

    if (!cleanName) {
      setError('Product name is required.');
      return;
    }
    if (!cleanBarcode) {
      setError('Barcode is required.');
      return;
    }
    if (isNaN(priceNum) || priceNum <= 0) {
      setError('Enter a valid selling price greater than zero.');
      return;
    }
    if (isNaN(costNum) || costNum < 0) {
      setError('Cost price cannot be negative.');
      return;
    }
    if (isNaN(stockNum) || stockNum < 1) {
      setError('Initial stock must be at least 1 to add to current cart.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      const created = await posApi.quickCreateProduct({
        name: cleanName,
        barcode: cleanBarcode,
        sellingPrice: priceNum,
        costPrice: costNum,
        stockQuantity: stockNum,
        category,
        unit,
        minStockAlert: 5,
        brand: sanitizeInput(brand, 100) || null,
      });

      playPosSound('beep');
      showToast({
        type: 'success',
        title: 'Product Registered & Added',
        message: `${created.name} (${created.barcode}) saved and added to cart.`,
      });

      onCreatedAndAddToCart(created);
      onClose();
    } catch (err: unknown) {
      playPosSound('error');
      const msg = err instanceof Error ? err.message : 'Failed to create product.';
      setError(msg);
      showToast({ type: 'error', title: 'Quick Add Failed', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="quick-add-barcode-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        id="quick-add-barcode-modal-panel"
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-100 truncate">
                New Barcode Detected — Quick Add Product
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Register item once and add immediately to active POS cart
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form id="quick-add-barcode-form" onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Scanned Barcode Badge / Field */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ScanBarcode className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                  Scanned Barcode
                </span>
                <input
                  id="quick-add-barcode-input"
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="bg-transparent text-sm font-mono font-black text-slate-100 focus:outline-none w-full"
                />
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
              Unregistered
            </span>
          </div>

          {/* Product Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-amber-400" />
              Product Name <span className="text-rose-400">*</span>
            </label>
            <input
              id="quick-add-name-input"
              type="text"
              autoFocus
              required
              placeholder="e.g. Wai Wai Instant Noodles 75g"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          {/* Pricing & Initial Stock */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Selling ({cur}) <span className="text-rose-400">*</span>
              </label>
              <input
                id="quick-add-price-input"
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="25"
                value={sellingPrice}
                onChange={(e) => {
                  setSellingPrice(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Cost ({cur})
              </label>
              <input
                id="quick-add-cost-input"
                type="number"
                min="0"
                step="0.01"
                placeholder="20"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <Boxes className="w-3 h-3 text-emerald-400" />
                Stock Qty
              </label>
              <input
                id="quick-add-stock-input"
                type="number"
                min="1"
                step="1"
                required
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>
          </div>

          {/* Category, Unit, Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                <Layers className="w-3 h-3 text-amber-400" />
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              >
                {POS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ProductUnit)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              >
                {POS_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Brand (Opt)
              </label>
              <input
                type="text"
                placeholder="e.g. CG Foods"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>
          </div>

          {error ? <p className="text-xs text-rose-400 font-medium">{error}</p> : null}

          <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              id="submit-quick-add-product-btn"
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl shadow-sm transition-colors flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <ButtonSpinner className="w-4 h-4 text-slate-950" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <PackagePlus className="w-4 h-4" />
                  <span>Save &amp; Add to Cart</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
