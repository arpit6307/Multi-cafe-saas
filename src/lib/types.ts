export type LanguageMode = "hinglish" | "en" | "hi";

export type KitchenStation = "coffee" | "cold" | "kitchen" | "bakery";

export type TableStatus = "idle" | "ordering" | "eating" | "bill" | "help";

export type OrderStatus =
  | "placed"
  | "confirmed"
  | "preparing"
  | "ready"
  | "served"
  | "paid"
  | "cancelled";

export type OrderItemStatus =
  | "placed"
  | "confirmed"
  | "preparing"
  | "ready"
  | "served"
  | "cancelled";

export type WaiterCallReason = "General" | "Water" | "Napkins" | "Bill";

export type WaiterCallStatus = "open" | "acked" | "resolved";

export type PaymentProvider = "upi_qr" | "cash" | "paytm_pg";

export type PaymentStatus =
  | "pending"
  | "awaiting_confirm"
  | "confirmed"
  | "rejected"
  | "expired"
  | "refund_noted";

export type StaffRole = "owner" | "waiter" | "kitchen";

export type SubscriptionPlanId = "starter" | "pro" | "annual";
export type SubscriptionStatus = "active" | "expired" | "suspended";

export interface PlatformPlan {
  id: SubscriptionPlanId;
  name: string;
  price_inr: number;
  duration_days: number;
  max_tables: number;
  max_staff: number;
  tagline: string;
  features: string[];
  popular?: boolean;
}

export interface PlatformBillingConfig {
  id: string; // "billing"
  platform_name: string;
  platform_upi_vpa: string;
  platform_upi_name: string;
  support_whatsapp: string;
  plans: PlatformPlan[];
  updated_at: string;
}

export interface SubscriptionRequest {
  id: string;
  cafe_id: string;
  owner_uid: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  cafe_name: string;
  cafe_tagline: string;
  cafe_upi_vpa: string;
  pin_hash: string;
  plan_id: SubscriptionPlanId;
  plan_name: string;
  amount: number;
  duration_days: number;
  utr_number: string;
  status: "pending" | "approved" | "rejected";
  rejection_reason?: string;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

export interface CafeConfig {
  id: string;
  name: string;
  tagline: string;
  logo_url: string;
  contact_email?: string;
  contact_phone?: string;
  location?: string;
  opening_hours?: string;
  gstin: string;
  gst_rate_pct: number;
  wifi_name: string;
  wifi_pass: string;
  instagram_handle: string;
  upi_vpa: string;
  upi_name: string;
  happy_hour_enabled: boolean;
  happy_hour_discount_pct: number;
  happy_hour_start: string; // HH:mm in IST
  happy_hour_end: string;   // HH:mm in IST
  owner_uid?: string;
  subscription_plan?: SubscriptionPlanId;
  subscription_status?: SubscriptionStatus;
  subscription_expires_at?: string | null;
  created_at?: string;
  updated_at: string;
}

export interface CafeTable {
  id: string;
  cafe_id: string;
  number: number;
  label: string;
  seats: number;
  qr_token: string;
  is_active: boolean;
  is_takeaway: boolean;
  status: TableStatus;
  active_order_id: string | null;
  active_guest_uid?: string | null;
  available_after?: string | null;
  updated_at: string;
}

export interface CafeSecurityConfig {
  id: string; // cafe_id
  cafe_id: string;
  anti_fake_order_enabled: boolean;
  dine_in_pin?: string;
  pin_version: number;
  geo_mode?: "gps_or_pin" | "strict_gps";
  cafe_lat?: number | null;
  cafe_lng?: number | null;
  geo_radius_m: number;
  updated_at: string;
}

export interface TableCheckin {
  id: string; // ${cafe_id}_${table_id}_${guest_uid}
  cafe_id: string;
  table_id: string;
  guest_uid: string;
  method: "gps" | "pin";
  pin_version: number;
  expires_at: string;
  created_at: string;
}

export interface MenuCategory {
  id: string;
  cafe_id?: string;
  name: string;
  name_hi: string;
  station: KitchenStation;
  sort_order: number;
}

export interface ItemOption {
  id: string;
  type: "size" | "milk" | "sugar" | "addon";
  label: string;
  label_hi: string;
  extra_price: number;
  is_default?: boolean;
}

export interface UpsellDeal {
  item_id: string;
  label: string;
  label_hi: string;
  deal_price: number;
}

export interface MenuItem {
  id: string;
  cafe_id?: string;
  category_id: string;
  station: KitchenStation;
  name: string;
  name_hi: string;
  desc: string;
  desc_hi: string;
  price: number;
  cost_price: number;
  happy_hour_eligible?: boolean;
  photo_url: string;
  illustration_type:
    | "cappuccino"
    | "cold-coffee"
    | "sandwich"
    | "brownie"
    | "matcha"
    | "flat-white"
    | "mango-shake"
    | "pasta"
    | "croissant"
    | "cookie";
  is_veg: boolean;
  allergens: string[];
  is_available: boolean;
  prep_minutes: number;
  upsell_deal: UpsellDeal | null;
  options: ItemOption[];
  sort_order?: number;
}

export interface OrderItem {
  id: string;
  item_id: string;
  name: string;
  name_hi: string;
  qty: number;
  options: {
    size?: string;
    milk?: string;
    sugar?: string;
    addons?: string[];
    extra_price: number;
  };
  unit_price: number;
  line_total: number;
  station: KitchenStation;
  status: OrderItemStatus;
  note?: string;
  is_deal?: boolean;
}

export interface Order {
  id: string;
  cafe_id?: string;
  cafe_name?: string;
  order_number: number;
  table_id: string;
  table_label: string;
  qr_token: string;
  is_takeaway: boolean;
  token_code: string | null;
  guest_uid: string;
  guest_name: string;
  guest_count: number;
  status: OrderStatus;
  note: string;
  idem_key: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  prep_eta_minutes: number;
  items: OrderItem[];
  placed_at: string;
  confirmed_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  paid_at: string | null;
  updated_at: string;
}

export interface WaiterCall {
  id: string;
  cafe_id?: string;
  table_id: string;
  table_label: string;
  guest_uid: string;
  reason: WaiterCallReason;
  status: WaiterCallStatus;
  created_at: string;
  acked_at: string | null;
  acked_by: string | null;
}

export interface BillSplitPayer {
  index: number;
  label: string;
  share_amount: number;
  tip_share: number;
  status: "unpaid" | "awaiting_confirm" | "paid";
  payment_id: string | null;
}

export interface Bill {
  id: string;
  cafe_id?: string;
  order_id: string;
  order_ids?: string[];
  table_id: string;
  table_label: string;
  guest_uid: string;
  invoice_no: string;
  subtotal: number;
  discount: number;
  tax: number;
  tip: number;
  total: number;
  paid_amount: number;
  loyalty_discount?: number;
  loyalty_points_used?: number;
  loyalty_points_awarded?: number;
  split_ways: 1 | 2 | 3;
  payers: BillSplitPayer[];
  status: "unpaid" | "partially_paid" | "paid";
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  cafe_id?: string;
  bill_id: string;
  order_id: string;
  order_number: number;
  table_id: string;
  table_label: string;
  guest_uid: string;
  payer_index: number;
  payer_label: string;
  amount: number;
  tip_amount: number;
  provider: PaymentProvider;
  upi_ref: string;
  upi_note: string;
  upi_url: string;
  status: PaymentStatus;
  utr_last6: string;
  idem_key: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface Review {
  id: string;
  cafe_id?: string;
  cafe_name?: string;
  order_id: string;
  order_number: number;
  table_label: string;
  guest_uid: string;
  guest_name: string;
  stars: number;
  comment: string;
  receipt_sent: boolean;
  loyalty_points_earned: number;
  created_at: string;
}

export interface StaffUser {
  id: string; // matches Firebase Auth uid when linked
  uid: string;
  cafe_id?: string;
  name: string;
  email: string;
  role: StaffRole;
  pin_hash: string;
  is_active: boolean;
  created_at: string;
}

export interface StaffInvite {
  id: string; // lowercased email
  cafe_id?: string;
  email: string;
  name: string;
  role: StaffRole;
  pin_hash: string;
  invited_by: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  cafe_id?: string;
  actor_uid: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string;
  meta: Record<string, unknown>;
  at: string;
}

export interface LoyaltyAccount {
  id: string;
  cafe_id?: string;
  guest_uid: string;
  guest_name: string;
  points: number;
  visits: number;
  last_order_id: string | null;
  updated_at: string;
}

export interface QuizQuestion {
  id: string;
  category?: string;
  question: string;
  question_hi: string;
  options: string[];
  correct_index: number;
  fact?: string;
  fact_hi?: string;
}

export interface QuizPlayerScore {
  name: string;
  score: number;
  last_answered_round: number;
}

export interface QuizSession {
  id: string; // table_id
  table_id: string;
  round: number;
  question_index: number;
  players: Record<string, QuizPlayerScore>;
  updated_at: string;
}

export interface ReconciliationRow {
  tx_id: string;
  upi_ref: string;
  amount: number;
  date: string;
  status: string;
}

export interface ReconciliationReport {
  id: string;
  cafe_id?: string;
  date: string;
  uploaded_by: string;
  total_paytm_rows: number;
  matched_count: number;
  paid_in_software_not_paytm: Array<{ payment_id: string; upi_ref: string; amount: number; table_label: string }>;
  paid_in_paytm_not_software: Array<{ tx_id: string; upi_ref: string; amount: number }>;
  created_at: string;
}

export interface CustomerProfile {
  id: string;
  uid: string;
  cafe_id?: string;
  cafe_name?: string;
  name: string;
  email: string;
  phone: string;
  photo_url: string;
  visits: number;
  total_orders: number;
  total_spent: number;
  loyalty_points: number;
  favorite_items: string[];
  notes: string;
  tags: string[];
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerOffer {
  id: string;
  cafe_id?: string;
  cafe_name?: string;
  customer_uid: string;
  customer_name: string;
  customer_phone: string;
  code: string;
  discount_label: string;
  message: string;
  sent_by: string;
  created_at: string;
}

export interface PublicTableSnapshot {
  id: string;
  cafe_id?: string;
  table_id: string;
  label: string;
  seats: number;
  is_takeaway: boolean;
  is_active: boolean;
  cafe_name: string;
  cafe_logo_url?: string;
  contact_email?: string;
  location?: string;
  tagline: string;
  happy_hour_enabled: boolean;
  happy_hour_discount_pct: number;
  happy_hour_start: string;
  happy_hour_end: string;
}
