export type KhataEntryType = 'CreditSale' | 'PaymentReceived' | 'Adjustment';

export type KhataPaymentMethod = 'Cash' | 'QrPayment' | 'BankTransfer' | 'CreditNote';

export type KhataFilterMode = 'all' | 'due' | 'over_limit' | 'settled';

export type KhataSortMode = 'balance_desc' | 'balance_asc' | 'name' | 'recent';

export interface CreateKhataEntryRequest {
  customerId: string;
  entryType: KhataEntryType;
  amount: number;
  paymentMethod?: KhataPaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface SettleKhataPaymentRequest {
  customerId: string;
  amount: number;
  paymentMethod?: KhataPaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface CustomerLedgerSummaryDto {
  customerId: string;
  name: string;
  phone: string;
  address: string | null;
  rfidTag: string | null;
  creditLimit: number;
  currentBalance: number;
  totalCreditGiven: number;
  totalPaymentsReceived: number;
  transactionCount: number;
  isOverLimit: boolean;
  lastTransactionAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KhataTransactionDto {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerRfidTag: string | null;
  entryType: KhataEntryType;
  amount: number;
  signedDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  ledgerSequence: number;
  paymentMethod: KhataPaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
}

export interface KhataSettlementReceiptDto {
  receiptNumber: string;
  transactionId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerRfidTag: string | null;
  previousBalance: number;
  amountPaid: number;
  remainingBalance: number;
  isFullySettled: boolean;
  paymentMethod: KhataPaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  recordedBy: string;
  settledAt: string;
  transaction: KhataTransactionDto;
}

export interface PagedResultDto<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface KhataOverviewResponseDto {
  totalMarketReceivable: number;
  totalAdvanceCredits: number;
  activeDebtorsCount: number;
  overLimitCount: number;
  settledCount: number;
  totalCustomersCount: number;
  customers: PagedResultDto<CustomerLedgerSummaryDto>;
}
