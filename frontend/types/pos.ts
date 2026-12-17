export type PosPaymentMethod = 'Cash' | 'QR' | 'Khata';

export interface PosCheckoutItemRequest {
  productId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export interface PosCheckoutRequest {
  paymentMethod: PosPaymentMethod;
  customerId?: string | null;
  items: PosCheckoutItemRequest[];
  orderDiscount?: number;
  taxAmount?: number;
  amountTendered?: number | null;
  notes?: string | null;
}

export interface PosInvoiceItemDto {
  id: string;
  productId: string;
  productName: string;
  barcode: string | null;
  unit: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
  stockRemaining: number;
}

export interface PosInvoiceDto {
  id: string;
  invoiceNumber: string;
  paymentMethod: PosPaymentMethod;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  grossSubtotal: number;
  itemDiscountTotal: number;
  orderDiscount: number;
  totalDiscount: number;
  taxAmount: number;
  grandTotal: number;
  amountTendered: number;
  changeDue: number;
  customerPreviousBalance: number | null;
  customerBalanceAfter: number | null;
  khataTransactionId: string | null;
  notes: string | null;
  cashierName: string;
  createdAt: string;
  items: PosInvoiceItemDto[];
}

export interface PosProductLookupDto {
  id: string;
  name: string;
  barcode: string;
  category: string;
  unit: string;
  sellingPrice: number;
  stockQuantity: number;
  minStockAlert: number;
  brand: string | null;
  imageUrl: string | null;
}

export interface QuickCreatePosProductRequest {
  name: string;
  barcode: string;
  sellingPrice: number;
  costPrice?: number;
  stockQuantity?: number;
  category?: string;
  unit?: string;
  minStockAlert?: number;
  brand?: string | null;
}

export interface PosCartLine {
  productId: string;
  name: string;
  barcode: string | null;
  unit: string;
  unitPrice: number;
  quantity: number;
  discount: number;
  availableStock: number;
  minStockAlert: number;
}
