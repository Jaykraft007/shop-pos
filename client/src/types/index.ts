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
  /** What a tailor pays. Null means tailors pay the ordinary price. */
  tailorPrice?: string | null;
  /** A number, not a decimal string: quantities are small enough to be exact
      in JSON. Whole for pieces, fractional for anything cut off a roll. */
  quantity: number;
  reorderLevel?: number;
  unit: string;
  /** Smallest amount sellable — 1 for pieces, 0.5 for cloth cut in halves. */
  saleStep?: number;
  /** Lowest price this user may agree to. Sent only while haggling is on;
      it is 0 for an owner, who is not limited. */
  minPrice?: string;
  /** The same floor measured from the tailor price, for a tailor's sale. */
  tailorMinPrice?: string;
  /** Present only for fabrics, and only while the fabric module is on. */
  fabric?: FabricDetail | null;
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
  /** Buys at trade prices. Only an owner can set this. */
  isTailor?: boolean;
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
  note?: string | null;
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
  /** Can be fractional — 1.5 yards is one line, not two. */
  quantity: number;
  /** What the shop was asking. Above unitPrice when the price was haggled. */
  listPrice: string;
  /** What was actually charged. */
  unitPrice: string;
  lineTotal: string;
  part?: { name: string; sku?: string; unit?: string };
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
  /** Knocked off by haggling on individual items, across the whole sale. */
  negotiatedOff: string;
  /** Rung up at trade prices. A snapshot — true even if that customer is no
      longer a tailor. */
  pricedAsTailor: boolean;
  createdAt: string;
  items: SaleItem[];
}

/** Who is giving away how much — the owner's view of negotiated prices. */
export interface NegotiationReport {
  cashiers: {
    cashierName: string;
    saleCount: number;
    sold: string;
    negotiatedOff: string;
    discounted: string;
    /** Given away as a share of what they would have taken at asking price. */
    percentOfAsking: number;
  }[];
  totalNegotiatedOff: string;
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
  lowStockParts: { id: string; name: string; sku: string; quantity: number; reorderLevel: number; unit?: string }[];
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
  /** The fabric module's switch. Off for an ordinary retail shop. */
  fabricEnabled: boolean;
  /** Whether staff may agree a lower price on an item. */
  negotiationEnabled: boolean;
  /** How far below the asking price staff may go. The owner is not limited. */
  maxNegotiationPercent: string;
  /** How many fabrics exist, so the Settings page can say exactly what
      switching the module off would hide. */
  fabricProductCount?: number;
  updatedAt: string;
}

/* ------------------------------------------------------------ Fabric module */

/** One colour of one cloth. Its presence is what makes a product cloth. */
export interface FabricDetail {
  partId: string;
  designId: string;
  /** Present when the caller asked for the design too. */
  designName?: string;
  colorName: string;
  /** A hex value, or the literal "multi" for prints of many colours. */
  colorHex: string;
}

/** The cloth itself — the setup every colour of it shares. */
export interface FabricDesign {
  id: string;
  name: string;
  unit: string;
  /** Smallest piece the shop will cut: 1, 0.5 or 0.25. */
  saleStep: number;
  /** What a tailor pays for this cloth, in any colour. */
  tailorPrice: string | null;
  /** What one bundle is expected to hold, in `unit`. */
  nominalPerBundle: number;
  expectedMin: number;
  expectedMax: number;
  /** Warn once this many unopened bundles or fewer are left, per colour. */
  lowBundleLevel: number;
}

/** One colour as it appears on the Fabric page, with its own stock. */
export interface FabricColour {
  partId: string;
  sku: string;
  name: string;
  colorName: string;
  colorHex: string;
  sellPrice: string;
  costPrice?: string;
  summary: FabricSummary;
}

export interface FabricDesignDetail extends FabricDesign {
  colours: FabricColour[];
  /** Everything across every colour of this cloth. */
  onHand: number;
  colourCount: number;
  needsAttentionCount: number;
}

export type FabricBundleStatus = 'SEALED' | 'OPEN' | 'FINISHED';

export interface FabricBundle {
  id: string;
  partId: string;
  /** Running number within the product — "bundle 14". */
  code: number;
  status: FabricBundleStatus;
  nominalUnits: number;
  expectedMin: number;
  expectedMax: number;
  /** What we still believe is on it. */
  remaining: number;
  /** What has actually come off it. Once finished, this is its true yield. */
  dispensed: number;
  costPerUnit: string | null;
  supplier: string | null;
  note: string | null;
  /** A placeholder for stock the product already had, not a real bundle —
      kept out of the yield average. */
  openingStock: boolean;
  receivedAt: string;
  finishedAt: string | null;
}

/** The rolled-up state of one fabric — what the Fabric page reads. */
export interface FabricSummary {
  onHand: number;
  sealedCount: number;
  openCount: number;
  finishedCount: number;
  /** What this shop's bundles really hold on average, once a few have run
      out. Null until the first bundle finishes. */
  averageYield: number | null;
  yieldSampleSize: number;
  openBundle: {
    id: string;
    code: number;
    remaining: number;
    dispensed: number;
    nominalUnits: number;
    expectedMin: number;
    expectedMax: number;
    /** What's left if this bundle proves to be at the bottom of its range. */
    leastLikelyLeft: number;
  } | null;
  /** Reach for the next roll. */
  openBundleFinishing: boolean;
  /** Reorder from the supplier. */
  lowOnBundles: boolean;
  stockValue: string;
}

export interface FabricBundlesResponse {
  part: {
    id: string;
    name: string;
    sku: string;
    unit: string;
    saleStep: number;
    colorName: string;
    colorHex: string;
  };
  design: FabricDesign;
  summary: FabricSummary;
  bundles: FabricBundle[];
}

export interface FabricDashboardSummary {
  designCount: number;
  colourCount: number;
  totalBundles: number;
  needsAttention: (FabricSummary & {
    partId: string;
    designId: string;
    designName: string;
    colorName: string;
    colorHex: string;
    unit: string;
  })[];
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
