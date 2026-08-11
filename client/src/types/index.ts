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
  user: { name: string };
}

export interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  createdAt: string;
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

export interface Sale {
  id: string;
  receiptNo: number;
  customerId?: string | null;
  customer?: Customer | null;
  cashierId: string;
  cashier?: { name: string };
  subtotal: string;
  discount: string;
  total: string;
  status: SaleStatus;
  createdAt: string;
  items: SaleItem[];
}

export interface AuditLog {
  id: string;
  userId: string;
  user: { name: string; username: string };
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
