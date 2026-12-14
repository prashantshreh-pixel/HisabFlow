'use client';

import React from 'react';
import Link from 'next/link';
import { useKhata } from '@/context/KhataContext';
import { KhataWorkspace } from '@/components/khata/KhataWorkspace';
import { ExternalLink } from 'lucide-react';

interface KhataViewProps {
  onOpenAddCustomer: () => void;
  onOpenRecordTransaction: (customerId?: string, type?: 'PAYMENT_RECEIVED' | 'CREDIT_PURCHASE') => void;
  onSelectCustomer: (customerId: string) => void;
}

export const KhataView: React.FC<KhataViewProps> = ({ onOpenAddCustomer }) => {
  const { refreshData } = useKhata();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-100">
            Digital Khata &amp; Settlement
          </h2>
          <p className="text-xs text-slate-400">
            Live receivable tracking, RFID lookup, immutable ledger rows &amp; settlement receipts
          </p>
        </div>

        <Link
          href="/khata"
          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-amber-400 inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <span>Full Page</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      <KhataWorkspace
        syncUrl={false}
        onOpenExternalAddCustomer={onOpenAddCustomer}
        onLedgerMutated={refreshData}
      />
    </div>
  );
};
