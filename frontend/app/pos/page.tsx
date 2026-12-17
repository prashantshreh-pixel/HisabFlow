'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ToastProvider } from '@/context/ToastContext';
import { SettingsProvider, useSettings } from '@/context/SettingsContext';
import { ToastContainer } from '@/components/ToastContainer';
import { LoginView } from '@/components/LoginView';
import { FastPosTerminal } from '@/components/pos/FastPosTerminal';
import { checkIsAuthenticated } from '@/lib/auth';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Languages,
  ScanBarcode,
  Store,
} from 'lucide-react';

const subscribeNoop = () => () => {};

function PosPageShell() {
  const { storeProfile, calendarMode, language, toggleCalendarMode, toggleLanguage } = useSettings();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-amber-500 selection:text-slate-950 flex flex-col">
      {/* Top POS Terminal Header (hidden during 58mm thermal printing) */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/80 pt-safe print:hidden">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-400 transition-colors shrink-0"
              title="Back to HisabFlow Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <ScanBarcode className="w-4.5 h-4.5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-100 truncate">
                  Fast Barcode POS Terminal
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400">
                  58mm Ready
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                <Store className="w-3 h-3 text-slate-500 shrink-0" />
                {storeProfile?.storeName || 'HisabFlow'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/khata"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-800 text-xs font-bold rounded-xl transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Digital Khata
            </Link>

            <button
              type="button"
              onClick={toggleCalendarMode}
              title={`Active Calendar: ${calendarMode === 'BS' ? 'Bikram Sambat (B.S.)' : 'Gregorian (A.D.)'}`}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5"
            >
              <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono font-semibold text-slate-200">
                {calendarMode === 'BS' ? (language === 'np' ? 'वि.सं.' : 'B.S.') : 'A.D.'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              title={`Active Language: ${language === 'en' ? 'English' : 'Nepali'}`}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5"
            >
              <Languages className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-semibold text-slate-200">{language === 'en' ? 'EN' : 'ने'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main POS Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 print:p-0 print:max-w-none">
        <FastPosTerminal />
      </main>

      <ToastContainer />
    </div>
  );
}

export default function PosPage() {
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
  const [authOverride, setAuthOverride] = useState<boolean | null>(null);

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-amber-400 font-bold text-sm">
        Initializing POS Terminal...
      </div>
    );
  }

  let authenticated = authOverride ?? false;
  if (authOverride === null) {
    try {
      authenticated = checkIsAuthenticated();
    } catch {
      authenticated = false;
    }
  }

  if (!authenticated) {
    return <LoginView onLoginSuccess={() => setAuthOverride(true)} />;
  }

  return (
    <ToastProvider>
      <SettingsProvider>
        <PosPageShell />
      </SettingsProvider>
    </ToastProvider>
  );
}
