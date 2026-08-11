export type Role = 'ADMIN' | 'SALES';

export interface AuthUser {
  id: string;
  username: string;
  role: Role;
  name: string;
}

export interface Category {
  id: string;
  name: string;
}

/** The API still calls this resource `parts`; the product language is ours. */
export interface Product {
  id: string;
  sku: string;
  name: string;
  description?: string | null;
  categoryId?: string | null;
  category?: Category | null;
  costPrice?: string;
  sellPrice: string;
  quantity: number;
  reorderLevel?: number;
  unit: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type MovementType = 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'SALE_VOID';

export interface StockMovement {
  id: string;
  partId: string;
  type: MovementType;
  quantityChange: number;
  note?: string | null;
  createdAt: string;
  /** Snapshot of who made the change — survives that staff account being deleted. */
  userName: string;
  user?: { name: string } | null;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  note?: string | null;
  createdAt: string;
}

/** A row in the customers list — money figures come from the server as
    exact decimal strings, never floats. */
export interface CustomerAccount extends Customer {
  totalBought: string;
  owed: string;
  saleCount: number;
}

export interface CustomerPayment {
  id: string;
  customerId: string;
  amount: string;
  method: string;
  note?: string | null;
  receivedByName: string;
  createdAt: string;
}

/** A sale as shown on a customer's account, with how much of it is still
    unpaid after their payments are applied oldest-first. */
export interface CustomerAccountSale extends Sale {
  remaining: string;
}

export interface CustomerAccountDetail extends CustomerAccount {
  /** Left over after every debt is cleared — happens when a paid-for credit
      sale is later voided. Shown as credit the shop owes them. */
  creditInHand: string;
  sales: CustomerAccountSale[];
  payments: CustomerPayment[];
}

export type SaleStatus = 'COMPLETED' | 'VOID';

export interface SaleItem {
  id: string;
  partId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  part?: { name: string; sku: string };
}

export type PaymentMethod = 'CASH' | 'CREDIT';

export interface Sale {
  id: string;
  receiptNo: number;
  customerId?: string | null;
  customerName?: string | null;
  customer?: Customer | null;
  cashierId?: string | null;
  /** Snapshot of who served — survives that staff account being deleted. */
  cashierName: string;
  cashier?: { name: string } | null;
  subtotal: string;
  discount: string;
  total: string;
  paymentMethod: PaymentMethod;
  /** Handed over at the till. On a cash sale this equals total. */
  amountPaid: string;
  status: SaleStatus;
  createdAt: string;
  items: SaleItem[];
}

export interface AuditLog {
  id: string;
  userId?: string | null;
  /** Snapshot of who acted — survives that staff account being deleted. */
  userName: string;
  user?: { name: string; username: string } | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  createdAt: string;
}

export interface DashboardSummary {
  todaySalesTotal: string | number;
  todaySalesCount: number;
  lowStockParts: { id: string; name: string; sku: string; quantity: number; reorderLevel: number }[];
  totalActiveParts: number;
  inventoryCostValue: string;
  /** Total still owed across all customers on credit. */
  customerCreditOwed: string;
  customersOwingCount: number;
}

export interface BackupFile {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

export interface DatabaseConnectionInfo {
  host: string;
  port: string;
  user: string;
  database: string;
}

export interface BackupsInfo {
  directory: string;
  pgRestorePath: string;
  database: DatabaseConnectionInfo | null;
  files: BackupFile[];
}

export interface ShopSettings {
  id: number;
  name: string;
  phone: string | null;
  updatedAt: string;
}

export interface Paginated {
  total: number;
  page: number;
  pageSize: number;
}

export interface PaginatedSales extends Paginated {
  sales: Sale[];
}

export interface PaginatedAudit extends Paginated {
  logs: AuditLog[];
}

export interface User {
  id: string;
  name: string;
  username: string;
  role: Role;
  active: boolean;
  createdAt: string;
}
