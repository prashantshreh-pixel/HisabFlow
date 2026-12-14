'use client';

import React, { useState } from 'react';
import { KhataSettlementReceiptDto, KhataPaymentMethod, DEFAULT_STORE_PROFILE } from '@/types';
import { useSettings } from '@/context/SettingsContext';
import { useToast } from '@/context/ToastContext';
import { escapeHtml, formatLocalTime } from '@/lib/utils';
import {
  X,
  CheckCircle2,
  Printer,
  Copy,
  MessageSquare,
  Smartphone,
  Receipt,
  Phone,
  Radio,
  ArrowRight,
  Clock,
  ShieldCheck,
} from 'lucide-react';

interface SettlementReceiptPreviewProps {
  receipt: KhataSettlementReceiptDto | null;
  isOpen: boolean;
  onClose: () => void;
}

const formatPaymentMethod = (method: KhataPaymentMethod | string): string => {
  switch (method) {
    case 'QrPayment':
      return 'FonePay / QR';
    case 'BankTransfer':
      return 'Bank Transfer';
    case 'CreditNote':
      return 'Credit Note';
    case 'Cash':
    default:
      return 'Cash';
  }
};

export const SettlementReceiptPreview: React.FC<SettlementReceiptPreviewProps> = ({
  receipt,
  isOpen,
  onClose,
}) => {
  const { storeProfile, formatDate, language } = useSettings();
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'mobile' | 'thermal'>('mobile');
  const [copied, setCopied] = useState(false);

  if (!isOpen || !receipt) return null;

  const profile = storeProfile || DEFAULT_STORE_PROFILE;
  const cur = profile.currencySymbol || 'Rs.';
  const dateText = formatDate(receipt.settledAt);
  const timeText = formatLocalTime(receipt.settledAt);
  const methodLabel = formatPaymentMethod(receipt.paymentMethod);

  const shareText =
    language === 'np'
      ? `*${profile.storeName}*
*खाता भुक्तानी रसिद*
रसिद नं: ${receipt.receiptNumber}
मिति: ${dateText} (${timeText})
ग्राहक: ${receipt.customerName} (${receipt.customerPhone})${receipt.customerRfidTag ? `
RFID: ${receipt.customerRfidTag}` : ''}
----------------
अघिल्लो बाँकी: ${cur} ${receipt.previousBalance.toLocaleString()}
प्राप्त रकम: ${cur} ${receipt.amountPaid.toLocaleString()} (${methodLabel})
बाँकी रकम: ${cur} ${Math.max(0, receipt.remainingBalance).toLocaleString()}${receipt.isFullySettled ? ' (चुक्ता)' : ''}
${receipt.notes ? `कैफियत: ${receipt.notes}
` : ''}
_${profile.receiptFooter}_`
      : `*${profile.storeName}*
*KHATA SETTLEMENT RECEIPT*
Receipt #: ${receipt.receiptNumber}
Date: ${dateText} (${timeText})
Customer: ${receipt.customerName} (${receipt.customerPhone})${receipt.customerRfidTag ? `
RFID Tag: ${receipt.customerRfidTag}` : ''}
----------------
Previous Due: ${cur} ${receipt.previousBalance.toLocaleString()}
Amount Paid: ${cur} ${receipt.amountPaid.toLocaleString()} (${methodLabel})
Remaining Balance: ${receipt.remainingBalance < 0 ? `${cur} ${Math.abs(receipt.remainingBalance).toLocaleString()} (Advance)` : `${cur} ${receipt.remainingBalance.toLocaleString()}`}${receipt.isFullySettled ? ' - SETTLED' : ''}
${receipt.notes ? `Notes: ${receipt.notes}
` : ''}
_${profile.receiptFooter}_`;

  const handleWhatsAppShare = () => {
    const digits = receipt.customerPhone.replace(/\D/g, '');
    const target = digits.length === 10 ? `977${digits}` : digits;
    window.open(
      `https://wa.me/${target}?text=${encodeURIComponent(shareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    showToast({
      type: 'info',
      title: 'Receipt Copied',
      message: `Settlement receipt ${receipt.receiptNumber} copied to clipboard.`,
    });
  };

  const handlePrint = () => {
    const oldIframe = document.getElementById('hisabflow-khata-print-frame');
    if (oldIframe) oldIframe.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'hisabflow-khata-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }

    const remainingDisplay =
      receipt.remainingBalance < 0
        ? `${cur} ${Math.abs(receipt.remainingBalance).toLocaleString()} (ADVANCE)`
        : `${cur} ${receipt.remainingBalance.toLocaleString()}`;

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(receipt.receiptNumber)} - Settlement Receipt</title>
          <style>
            @page { size: portrait; margin: 2mm; }
            body {
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              width: 58mm;
              margin: 0 auto;
              padding: 4px;
              color: #000;
              background: #fff;
              font-size: 11px;
            }
            .center { text-align: center; }
            .bold { font-weight: 700; }
            .divider { border-top: 1px dashed #000; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; margin: 3px 0; }
            .badge {
              display: inline-block;
              border: 1px solid #000;
              padding: 2px 6px;
              font-weight: 700;
              margin-top: 4px;
              font-size: 10px;
            }
          </style>
        </head>
        <body>
          <div class="center">
            <div class="bold" style="font-size:13px">${escapeHtml(profile.storeName)}</div>
            ${profile.address ? `<div>${escapeHtml(profile.address)}</div>` : ''}
            ${profile.phone ? `<div>Tel: ${escapeHtml(profile.phone)}</div>` : ''}
            <div class="badge">KHATA PAYMENT RECEIPT</div>
          </div>
          <div class="divider"></div>
          <div class="row"><span>RECEIPT:</span><span class="bold">${escapeHtml(receipt.receiptNumber)}</span></div>
          <div class="row"><span>DATE:</span><span>${escapeHtml(dateText)} ${escapeHtml(timeText)}</span></div>
          <div class="row"><span>CUSTOMER:</span><span class="bold">${escapeHtml(receipt.customerName)}</span></div>
          <div class="row"><span>PHONE:</span><span>${escapeHtml(receipt.customerPhone)}</span></div>
          ${receipt.customerRfidTag ? `<div class="row"><span>RFID TAG:</span><span>${escapeHtml(receipt.customerRfidTag)}</span></div>` : ''}
          <div class="row"><span>MODE:</span><span>${escapeHtml(methodLabel)}</span></div>
          ${receipt.referenceNumber ? `<div class="row"><span>REF #:</span><span>${escapeHtml(receipt.referenceNumber)}</span></div>` : ''}
          <div class="divider"></div>
          <div class="row"><span>PREVIOUS DUE:</span><span>${escapeHtml(cur)} ${receipt.previousBalance.toLocaleString()}</span></div>
          <div class="row bold"><span>AMOUNT PAID:</span><span>- ${escapeHtml(cur)} ${receipt.amountPaid.toLocaleString()}</span></div>
          <div class="divider"></div>
          <div class="row bold" style="font-size:12px"><span>BALANCE AFTER:</span><span>${escapeHtml(remainingDisplay)}</span></div>
          <div class="center" style="margin-top:6px">
            <span class="badge">${receipt.isFullySettled ? 'ACCOUNT SETTLED' : 'PARTIAL SETTLEMENT'}</span>
          </div>
          ${receipt.notes ? `<div class="divider"></div><div>Note: ${escapeHtml(receipt.notes)}</div>` : ''}
          <div class="divider"></div>
          <div class="center" style="font-size:10px">
            <div>Recorded by: ${escapeHtml(receipt.recordedBy)}</div>
            <div style="margin-top:4px">${escapeHtml(profile.receiptFooter)}</div>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
    }, 180);
  };

  return (
    <div
      id="khata-settlement-receipt-backdrop"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        id="khata-settlement-receipt-panel"
        className="w-full sm:max-w-md max-h-[94vh] bg-slate-900 border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 hf-check-circle">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-100 truncate">
                Settlement Receipt Preview
              </h3>
              <p className="text-[11px] text-slate-400 font-mono truncate">{receipt.receiptNumber}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('mobile')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                  viewMode === 'mobile'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                Slip
              </button>
              <button
                type="button"
                onClick={() => setViewMode('thermal')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                  viewMode === 'thermal'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Receipt className="w-3 h-3" />
                58mm
              </button>
            </div>

            <button
              id="close-settlement-receipt-btn"
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close receipt preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Receipt Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar">
          {viewMode === 'mobile' ? (
            <div className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden shadow-xl">
              {/* Mobile Slip Header Banner */}
              <div className="px-5 py-5 bg-gradient-to-br from-emerald-500/15 via-slate-950 to-slate-950 border-b border-dashed border-slate-800 text-center space-y-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                    receipt.isFullySettled
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {receipt.isFullySettled ? 'Account Fully Settled' : 'Partial Settlement Recorded'}
                </span>

                <div className="text-3xl font-black font-mono text-emerald-400 tracking-tight">
                  {cur} {receipt.amountPaid.toLocaleString()}
                </div>
                <p className="text-xs text-slate-400">
                  Paid via <strong className="text-slate-200">{methodLabel}</strong>
                </p>
              </div>

              {/* Balance Transition Strip */}
              <div className="px-5 py-4 bg-slate-900/50 border-b border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-center">
                  <div className="flex-1 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Previous Due
                    </span>
                    <span className="text-sm font-bold font-mono text-slate-200 mt-0.5 block">
                      {cur} {receipt.previousBalance.toLocaleString()}
                    </span>
                  </div>

                  <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />

                  <div className="flex-1 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      {receipt.remainingBalance < 0 ? 'Advance Credit' : 'Remaining Due'}
                    </span>
                    <span
                      className={`text-sm font-black font-mono mt-0.5 block ${
                        receipt.remainingBalance <= 0 ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {cur} {Math.abs(receipt.remainingBalance).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="px-5 py-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Store</span>
                  <span className="font-semibold text-slate-100 text-right">{profile.storeName}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Customer</span>
                  <span className="font-semibold text-slate-100 text-right">{receipt.customerName}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Phone</span>
                  <span className="font-mono text-slate-200 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-500" />
                    {receipt.customerPhone}
                  </span>
                </div>
                {receipt.customerRfidTag ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400">RFID Tag</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono text-[11px]">
                      <Radio className="w-3 h-3" />
                      {receipt.customerRfidTag}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Settled On</span>
                  <span className="font-mono text-slate-300 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" />
                    {dateText} • {timeText}
                  </span>
                </div>
                {receipt.referenceNumber ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400">Reference #</span>
                    <span className="font-mono text-amber-300">{receipt.referenceNumber}</span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Ledger Seq</span>
                  <span className="font-mono text-slate-300">#{receipt.transaction.ledgerSequence}</span>
                </div>
                {receipt.notes ? (
                  <div className="pt-2 border-t border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block mb-0.5">Notes</span>
                    <p className="text-slate-200 leading-relaxed">{receipt.notes}</p>
                  </div>
                ) : null}
              </div>

              <div className="px-5 py-3 bg-slate-900/60 border-t border-dashed border-slate-800 text-center text-[11px] text-slate-400">
                {profile.receiptFooter}
              </div>
            </div>
          ) : (
            /* 58mm Thermal Paper Simulation */
            <div className="w-[58mm] max-w-full mx-auto bg-white text-black rounded-sm shadow-2xl p-3.5 font-mono text-[10px] space-y-2.5 uppercase">
              <div className="text-center pb-2 border-b border-dashed border-black space-y-0.5">
                <div className="text-xs font-black">{profile.storeName}</div>
                {profile.address ? <div className="text-[9px]">{profile.address}</div> : null}
                {profile.phone ? <div className="text-[9px]">TEL: {profile.phone}</div> : null}
                <div className="font-bold pt-1">** KHATA RECEIPT **</div>
              </div>

              <div className="space-y-0.5 pb-2 border-b border-dashed border-black">
                <div className="flex justify-between">
                  <span>RCPT:</span>
                  <span className="font-bold">{receipt.receiptNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>DATE:</span>
                  <span>{dateText}</span>
                </div>
                <div className="flex justify-between">
                  <span>CUST:</span>
                  <span className="font-bold truncate max-w-[110px]">{receipt.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span>PHONE:</span>
                  <span>{receipt.customerPhone}</span>
                </div>
                {receipt.customerRfidTag ? (
                  <div className="flex justify-between">
                    <span>RFID:</span>
                    <span>{receipt.customerRfidTag}</span>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span>MODE:</span>
                  <span>{methodLabel}</span>
                </div>
              </div>

              <div className="space-y-1 pb-2 border-b border-dashed border-black">
                <div className="flex justify-between">
                  <span>PREV DUE:</span>
                  <span>
                    {cur} {receipt.previousBalance.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>PAID NOW:</span>
                  <span>
                    - {cur} {receipt.amountPaid.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-black text-[11px] pt-1 border-t border-dashed border-black">
                  <span>BALANCE:</span>
                  <span>
                    {cur} {Math.abs(receipt.remainingBalance).toLocaleString()}
                    {receipt.remainingBalance < 0 ? ' ADV' : ''}
                  </span>
                </div>
              </div>

              <div className="text-center text-[9px] space-y-0.5">
                <div className="font-bold">
                  {receipt.isFullySettled ? '*** FULLY SETTLED ***' : '*** PARTIAL PAYMENT ***'}
                </div>
                <div>{profile.receiptFooter}</div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile-Friendly Action Bar */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 space-y-2.5 shrink-0 pb-safe">
          <div className="grid grid-cols-3 gap-2">
            <button
              id="receipt-whatsapp-btn"
              type="button"
              onClick={handleWhatsAppShare}
              className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp
            </button>
            <button
              id="receipt-copy-btn"
              type="button"
              onClick={handleCopy}
              className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-amber-400" />
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              id="receipt-print-btn"
              type="button"
              onClick={handlePrint}
              className="py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-slate-100 rounded-xl transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
