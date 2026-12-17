'use client';

import React from 'react';
import { PosInvoiceDto, DEFAULT_STORE_PROFILE } from '@/types';
import { useSettings } from '@/context/SettingsContext';
import { formatLocalTime } from '@/lib/utils';
import {
  X,
  Printer,
  CheckCircle2,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';

interface PosThermalReceipt58mmProps {
  invoice: PosInvoiceDto | null;
  isOpen: boolean;
  onClose: () => void;
}

export const PosThermalReceipt58mm: React.FC<PosThermalReceipt58mmProps> = ({
  invoice,
  isOpen,
  onClose,
}) => {
  const { storeProfile, formatDate, language } = useSettings();

  if (!isOpen || !invoice) return null;

  const profile = storeProfile || DEFAULT_STORE_PROFILE;
  const cur = profile.currencySymbol || 'Rs.';
  const dateStr = formatDate(invoice.createdAt);
  const timeStr = formatLocalTime(invoice.createdAt);

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsAppShare = () => {
    const rawPhone = invoice.customerPhone || '';
    const digits = rawPhone.replace(/\D/g, '');
    const lines = invoice.items
      .map(
        (i, idx) =>
          `${idx + 1}. ${i.productName} (${i.quantity} x ${cur}${i.unitPrice}${i.discount > 0 ? ` -${cur}${i.discount}` : ''}) = *${cur}${i.lineTotal.toLocaleString()}*`
      )
      .join('\n');

    const msg =
      language === 'np'
        ? `*${profile.storeName}*
बिल नं: ${invoice.invoiceNumber}
मिति: ${dateStr} (${timeStr})
----------------
${lines}
----------------
*कुल जम्मा: ${cur} ${invoice.grandTotal.toLocaleString()}*
भुक्तानी: ${invoice.paymentMethod}${invoice.customerBalanceAfter !== null ? `
नयाँ खाता बाँकी: ${cur} ${invoice.customerBalanceAfter.toLocaleString()}` : ''}
_${profile.receiptFooter}_`
        : `*${profile.storeName}*
Bill #: ${invoice.invoiceNumber}
Date: ${dateStr} (${timeStr})
----------------
${lines}
----------------
*Grand Total: ${cur} ${invoice.grandTotal.toLocaleString()}*
Mode: ${invoice.paymentMethod}${invoice.customerBalanceAfter !== null ? `
Khata Balance After: ${cur} ${invoice.customerBalanceAfter.toLocaleString()}` : ''}
_${profile.receiptFooter}_`;

    const target = digits.length === 10 ? `977${digits}` : digits;
    const url = target
      ? `https://wa.me/${target}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      {/* Dedicated 58mm Thermal Receipt Print Stylesheet (@media print width: 58mm) */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page {
                size: 58mm auto;
                margin: 0mm;
              }
              html, body {
                width: 58mm !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body * {
                visibility: hidden !important;
              }
              #pos-thermal-58mm-receipt,
              #pos-thermal-58mm-receipt * {
                visibility: visible !important;
              }
              #pos-thermal-58mm-receipt {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 58mm !important;
                max-width: 58mm !important;
                margin: 0 !important;
                padding: 2mm !important;
                background: #ffffff !important;
                color: #000000 !important;
                box-shadow: none !important;
                border: none !important;
                border-radius: 0 !important;
              }
            }
          `,
        }}
      />

      <div
        id="pos-receipt-58mm-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150 print:p-0 print:bg-white print:block"
      >
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] print:border-none print:shadow-none print:bg-white print:max-w-none print:max-h-none">
          {/* Screen Modal Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950 print:hidden">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 hf-check-circle">
                <CheckCircle2 className="w-4.5 h-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-100">Checkout Complete</h3>
                <p className="text-[11px] font-mono text-slate-400">58mm Thermal Receipt</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close receipt"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* 58mm Paper Preview & Printable Node */}
          <div className="flex-1 overflow-y-auto p-5 bg-slate-950/60 print:p-0 print:bg-white custom-scrollbar">
            <div
              id="pos-thermal-58mm-receipt"
              className="w-[58mm] max-w-[58mm] mx-auto bg-white text-black p-3 rounded-sm shadow-2xl font-mono text-[10px] leading-tight uppercase space-y-2"
            >
              {/* Store Header */}
              <div className="text-center pb-2 border-b border-dashed border-black space-y-0.5">
                <div className="text-xs font-black tracking-tight">{profile.storeName}</div>
                {profile.tagline ? (
                  <div className="text-[8.5px] italic">{profile.tagline}</div>
                ) : null}
                {profile.address ? <div className="text-[9px]">{profile.address}</div> : null}
                {profile.phone ? <div className="text-[9px]">TEL: {profile.phone}</div> : null}
                {profile.panNumber ? (
                  <div className="text-[9px] font-bold">PAN: {profile.panNumber}</div>
                ) : null}
                <div className="text-[9px] font-bold pt-1">
                  {invoice.taxAmount > 0 ? '** TAX INVOICE **' : '** RETAIL CASH / POS BILL **'}
                </div>
              </div>

              {/* Bill Meta */}
              <div className="space-y-0.5 text-[9px] pb-2 border-b border-dashed border-black">
                <div className="flex justify-between">
                  <span>BILL #:</span>
                  <span className="font-bold">{invoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>DATE:</span>
                  <span>
                    {dateStr} {timeStr}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>CASHIER:</span>
                  <span>{invoice.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span>CUSTOMER:</span>
                  <span className="truncate max-w-[115px] font-bold">
                    {invoice.customerName || 'WALK-IN'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>PAYMENT:</span>
                  <span className="font-bold">{invoice.paymentMethod}</span>
                </div>
              </div>

              {/* Line Items */}
              <div className="text-[9px]">
                <div className="flex justify-between font-bold pb-1 mb-1 border-b border-dashed border-black">
                  <span className="flex-1">ITEM</span>
                  <span className="w-8 text-right">QTY</span>
                  <span className="w-11 text-right">RATE</span>
                  <span className="w-13 text-right">AMT</span>
                </div>
                <div className="space-y-1 pb-2 border-b border-dashed border-black">
                  {invoice.items.map((item, idx) => (
                    <div key={item.id}>
                      <div className="flex justify-between items-start">
                        <span className="flex-1 pr-1 truncate">
                          {idx + 1}. {item.productName}
                        </span>
                        <span className="w-8 text-right">{item.quantity}</span>
                        <span className="w-11 text-right">{item.unitPrice.toFixed(0)}</span>
                        <span className="w-13 text-right font-bold">
                          {item.lineTotal.toFixed(2)}
                        </span>
                      </div>
                      {item.discount > 0 ? (
                        <div className="text-[8px] text-right opacity-80">
                          (LINE DISC: -{cur} {item.discount.toFixed(2)})
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals Breakdown */}
              <div className="space-y-0.5 text-[9.5px] pb-2 border-b border-dashed border-black">
                <div className="flex justify-between">
                  <span>SUBTOTAL:</span>
                  <span>
                    {cur} {invoice.grossSubtotal.toFixed(2)}
                  </span>
                </div>
                {invoice.totalDiscount > 0 ? (
                  <div className="flex justify-between">
                    <span>DISCOUNT:</span>
                    <span>
                      - {cur} {invoice.totalDiscount.toFixed(2)}
                    </span>
                  </div>
                ) : null}
                {invoice.taxAmount > 0 ? (
                  <div className="flex justify-between">
                    <span>VAT / TAX:</span>
                    <span>
                      {cur} {invoice.taxAmount.toFixed(2)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between font-black text-[11px] pt-1 border-t border-dashed border-black">
                  <span>GRAND TOTAL:</span>
                  <span>
                    {cur} {invoice.grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Payment & Khata Ledger Footer */}
              <div className="space-y-0.5 text-[9px] pb-2 border-b border-dashed border-black">
                {invoice.paymentMethod === 'Cash' ? (
                  <>
                    <div className="flex justify-between">
                      <span>CASH TENDERED:</span>
                      <span>
                        {cur} {invoice.amountTendered.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>CHANGE DUE:</span>
                      <span>
                        {cur} {invoice.changeDue.toFixed(2)}
                      </span>
                    </div>
                  </>
                ) : null}

                {invoice.paymentMethod === 'QR' ? (
                  <div className="flex justify-between font-bold">
                    <span>QR PAID:</span>
                    <span>
                      {cur} {invoice.grandTotal.toFixed(2)}
                    </span>
                  </div>
                ) : null}

                {invoice.paymentMethod === 'Khata' ? (
                  <>
                    {invoice.customerPreviousBalance !== null ? (
                      <div className="flex justify-between">
                        <span>PREV KHATA DUE:</span>
                        <span>
                          {cur} {invoice.customerPreviousBalance.toFixed(2)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex justify-between font-bold">
                      <span>ADDED TO KHATA:</span>
                      <span>
                        + {cur} {invoice.grandTotal.toFixed(2)}
                      </span>
                    </div>
                    {invoice.customerBalanceAfter !== null ? (
                      <div className="flex justify-between font-black pt-0.5">
                        <span>NEW KHATA DUE:</span>
                        <span>
                          {cur} {invoice.customerBalanceAfter.toFixed(2)}
                        </span>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>

              {/* Footer */}
              <div className="text-center text-[8.5px] space-y-0.5 pt-0.5">
                <div className="font-bold">{profile.receiptFooter}</div>
                <div>*** THANK YOU • VISIT AGAIN ***</div>
              </div>
            </div>
          </div>

          {/* Screen Action Buttons */}
          <div className="p-4 border-t border-slate-800 bg-slate-950 space-y-2 print:hidden">
            <div className="grid grid-cols-2 gap-2">
              <button
                id="print-58mm-receipt-btn"
                type="button"
                onClick={handlePrint}
                className="py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                <Printer className="w-4 h-4" />
                Print 58mm
              </button>

              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                WhatsApp
              </button>
            </div>

            <button
              id="new-pos-sale-btn"
              type="button"
              onClick={onClose}
              className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              Start Next Sale
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
