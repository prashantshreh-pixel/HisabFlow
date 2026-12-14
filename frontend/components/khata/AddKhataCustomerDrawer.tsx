'use client';

import React, { useState } from 'react';
import { customersApi } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { ButtonSpinner } from '@/components/Loader';
import { sanitizeInput } from '@/lib/utils';
import { X, UserPlus, Phone, MapPin, ShieldCheck, Wallet, UserCheck, Radio } from 'lucide-react';

interface AddKhataCustomerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (customerId: string) => void;
}

export const AddKhataCustomerDrawer: React.FC<AddKhataCustomerDrawerProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [rfidTag, setRfidTag] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('10000');
  const [initialBalance, setInitialBalance] = useState('');
  const [initialNote, setInitialNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeInput(name, 100);
    const cleanPhone = sanitizeInput(phone, 20);

    if (!cleanName) {
      setError('Customer name is required.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number (at least 7 digits).');
      return;
    }

    const limitNum = parseFloat(creditLimit);
    if (isNaN(limitNum) || limitNum < 0) {
      setError('Enter a valid credit limit.');
      return;
    }

    const balNum = initialBalance ? parseFloat(initialBalance) : 0;
    if (isNaN(balNum) || balNum < 0) {
      setError('Opening balance cannot be negative.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      const created = await customersApi.create({
        name: cleanName,
        phone: cleanPhone,
        address: sanitizeInput(address, 500) || null,
        rfidTag: sanitizeInput(rfidTag, 64) || null,
        creditLimit: limitNum,
        initialBalance: balNum,
        initialNote: sanitizeInput(initialNote, 500) || null,
      });

      showToast({
        type: 'success',
        title: 'Khata Account Created',
        message: `${created.name} registered in Digital Khata.`,
      });

      setName('');
      setPhone('');
      setRfidTag('');
      setAddress('');
      setCreditLimit('10000');
      setInitialBalance('');
      setInitialNote('');
      onCreated(created.id);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to register customer.';
      setError(msg);
      showToast({ type: 'error', title: 'Customer Creation Failed', message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="add-khata-customer-backdrop"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-lg h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col overflow-hidden text-slate-100">
        <div className="flex-none flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-100 truncate">New Khata Customer</h3>
              <p className="text-[11px] text-slate-400 truncate">
                Create a credit ledger profile with optional RFID tag
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form id="add-khata-customer-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-amber-400" />
              Customer Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Ramesh Adhikari"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-amber-400" />
                Phone <span className="text-rose-400">*</span>
              </label>
              <input
                type="tel"
                required
                placeholder="98XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-sky-400" />
                RFID / Loyalty Tag
              </label>
              <input
                type="text"
                placeholder="e.g. RFID-0098"
                value={rfidTag}
                onChange={(e) => setRfidTag(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                Credit Limit (Rs.)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                Address
              </label>
              <input
                type="text"
                placeholder="e.g. Patan Durbar Sq."
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-amber-400" />
              Opening Credit Balance (Optional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                min="0"
                step="10"
                placeholder="Rs. 0"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
              <input
                type="text"
                placeholder="Opening note (e.g. Paper khata carry)"
                value={initialNote}
                onChange={(e) => setInitialNote(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>
          </div>

          {error ? <p className="text-xs text-rose-400 font-medium">{error}</p> : null}
        </form>

        <div className="flex-none p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-3 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            form="add-khata-customer-form"
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm rounded-xl transition-colors flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <ButtonSpinner className="w-4 h-4 text-slate-950" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" />
                <span>Create Customer</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
