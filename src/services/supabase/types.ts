import type { SavedBuyGameSelection } from '../../utils/buyTypes';

export type ReleaseRecord = {
  id: string;
  title: string;
  game: string;
  release_date: string | null;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
};

export type ReleaseProductRecord = {
  id: string;
  release_id: string;
  name: string;
  description: string | null;
  release_date: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type ReservationProductStatus =
  | "pending"
  | "set_aside"
  | "picked_up"
  | "skipped"
  | "canceled"
  | "denied";

export type ReservationRecord = {
  id: string;
  user_id: string | null;
  release_id: string;
  employee_name: string;
  employee_contact: string | null;
  notes: string | null;
  created_at: string;
};

export type ReservationProductRecord = {
  quantity?: number;
  reservation_id: string;
  product_id: string;
  status: ReservationProductStatus;
  created_at: string;
};

export type ReservationProfileRecord = {
  id: string;
  display_name: string;
  contact: string | null;
  is_admin: boolean;
  staff_profile_id: string | null;
  role: EmployeeRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type EmployeeRole =
  | "guest"
  | "staff"
  | "lead"
  | "card_supervisor"
  | "manager"
  | "owner"
  | "super_admin";

export type LootStaffProfileRecord = {
  id: string;
  user_id: string | null;
  display_name: string;
  role: EmployeeRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type LootBuyCategoryRecord = {
  archived_at?: string | null;
  bulk_rate_per_1000?: number | null;
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  is_buying: boolean;
  sort_order: number;
  logo_bucket: string;
  logo_path: string | null;
  logo_updated_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LootCustomerRecord = {
  id: string;
  name: string;
  phone: string | null;
  government_id_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type LootCustomerSummaryRecord = LootCustomerRecord & {
  buy_count: number;
  open_buy_count: number;
  total_paid?: number;
  total_value?: number;
  latest_buy_date: string | null;
};

export type LootBuyTransactionRecord = {
  id: string;
  customer_id: string;
  transaction_date: string;
  submitted_at: string;
  buy_type: string;
  buy_items: SavedBuyGameSelection[];
  number_of_items: number | null;
  container: string | null;
  appraised_value: number;
  cash_offer: number;
  bulk_appraised_value: number;
  bulk_cash_offer: number;
  bulk_lots?: import('../../utils/bulkPricing').BulkLot[] | null;
  check_number: string | null;
  notes: string | null;
  priced_card_count: number;
  pricing_notes: string | null;
  is_in_progress: boolean;
  cash_ready: boolean;
  contact_status:
  | "not_contacted"
  | "contacted_awaiting_pickup"
  | "no_answer"
  | "picked_up";
  customer_decision: "accepted" | "declined" | null;
  intake_completed_at: string | null;
  pricing_completed_at: string | null;
  decision_recorded_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  total_appraised_value: number;
  total_cash_offer: number;
  store_margin: number;
  payout_percentage: number;
};

export type LootBuyLogRecord = Pick<
  LootBuyTransactionRecord,
  | "id"
  | "transaction_date"
  | "submitted_at"
  | "buy_type"
  | "buy_items"
  | "number_of_items"
  | "container"
  | "appraised_value"
  | "cash_offer"
  | "bulk_appraised_value"
  | "bulk_cash_offer"
  | "bulk_lots"
  | "total_appraised_value"
  | "total_cash_offer"
  | "payout_percentage"
  | "store_margin"
  | "check_number"
  | "notes"
  | "priced_card_count"
  | "pricing_notes"
  | "is_in_progress"
  | "cash_ready"
  | "contact_status"
  | "customer_decision"
  | "intake_completed_at"
  | "pricing_completed_at"
  | "decision_recorded_at"
> & {
  passed_on?: boolean;
  legacy_accepted_by?: string | null;
  legacy_supervisor?: string | null;
  payment_review?: boolean;
  updated_at?: string;
  card_review_note?: string | null;
  highest_card_price?: number | null;
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
  customer_id_number: string | null;
  accepted_by_staff_ids: string[];
  priced_by_staff_ids: string[];
  purchaser_staff_ids: string[];
  photo_urls: string[];
};

export type CustomerBuySubmissionRecord = {
  id: string;
  customer_name: string;
  phone: string;
  buy_categories: string[];
  description: string;
  government_id_type: string | null;
  government_id_issuing_state: string | null;
  government_id_number: string | null;
  consent_to_store_id: boolean;
  notes: string | null;
  status:
  | "submitted"
  | "reviewing"
  | "offer_ready"
  | "accepted"
  | "declined"
  | "complete"
  | "canceled";
  created_at: string;
  updated_at: string;
};

export type CustomerInterestSubmissionRecord = {
  id: string;
  customer_name: string;
  email: string;
  phone: string | null;
  description: string;
  notes: string | null;
  status:
  | "submitted"
  | "reviewing"
  | "interested"
  | "not_interested"
  | "complete"
  | "canceled";
  created_at: string;
  updated_at: string;
};

export type CustomerUploadBucket =
  | "tracker-images"
  | "buy-transaction-images"
  | "tcg-logos"
  | "customer-buy-images"
  | "customer-interest-images"
  | "customer-pii";

export type CustomerBuyFileRecord = {
  id: string;
  submission_id: string;
  bucket: "customer-buy-images";
  object_path: string;
  image_kind: "cards" | "sealed_product" | "collection" | "other";
  original_filename: string | null;
  content_type: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
};

export type CustomerInterestFileRecord = {
  id: string;
  submission_id: string;
  bucket: "customer-interest-images";
  object_path: string;
  image_kind: "cards" | "sealed_product" | "collection" | "other";
  original_filename: string | null;
  content_type: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
};

export type CustomerPiiFileRecord = {
  id: string;
  buy_submission_id: string | null;
  interest_submission_id: string | null;
  bucket: "customer-pii";
  object_path: string;
  pii_type:
  | "drivers_license_photo"
  | "state_id_photo"
  | "passport_photo"
  | "military_id_photo"
  | "other_id_photo";
  original_filename: string | null;
  content_type: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type LootCheckEntryRecord = {
  id: string;
  buy_transaction_id: string;
  check_number: string;
  payee: string;
  amount: number;
  status: "prepared" | "collected" | "returned";
  prepared_by: string | null;
  prepared_at: string;
  collected_by: string | null;
  collected_at: string | null;
};

export type LootSafeCashEntryRecord = {
  cash_source?: 'register' | 'buy' | 'show' | 'coins';
  transfer_id?: string | null;
  coin_denomination?: number | null;
  coin_rolls?: number | null;
  id: string;
  buy_transaction_id: string | null;
  staff_id: string | null;
  staff_label: string | null;
  entry_at: string;
  direction: "in" | "out";
  amount: number;
  reason: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type LootActivityEventRecord = {
  id: string;
  action: string;
  description: string;
  actor_user_id: string | null;
  actor_label: string | null;
  customer_id: string | null;
  customer_name: string | null;
  buy_transaction_id: string | null;
  card_show_transaction_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type ReservationAuthSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: {
    id: string;
    email?: string;
  };
};

export type ReservationAuthUser = ReservationAuthSession["user"];

export type InfoArticleRecord = {
  id: string;
  title: string;
  summary: string | null;
  url: string | null;
  content_html: string;
  is_published: boolean;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ReleaseInput = {
  title: string;
  game: string;
  release_date: string | null;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
};

export type ReservationInput = {
  user_id: string;
  release_id: string;
  employee_name: string;
  employee_contact: string | null;
  notes: string | null;
  product_ids: string[];
};

export type ReservationProfileInput = {
  id: string;
  display_name: string;
  contact: string | null;
  role?: EmployeeRole;
  is_active?: boolean;
};

export type ReleaseProductInput = {
  name?: string;
  release_date?: string | null;
  sort_order?: number;
  is_active?: boolean;
};

export type ReleaseProductCreateInput = {
  name: string;
  release_date: string | null;
};

export type InfoArticleInput = {
  title: string;
  summary: string | null;
  url: string | null;
  content_html: string;
  is_published: boolean;
  sort_order: number;
};

export type ReservationEmployeeCreateInput = {
  email: string;
  password: string;
  display_name: string;
  is_admin: boolean;
  role: EmployeeRole;
  is_active: boolean;
};

export type ReservationProfileRow = Omit<
  ReservationProfileRecord,
  "staff_profile_id" | "role" | "is_active"
>;

export type SupabaseAuthResponse = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  user: {
    id: string;
    email?: string;
  };
};

export type SupabaseAuthUserResponse = {
  id: string;
  email?: string;
};

export type CustomerPortalData = {
  customers: Array<{ id: string; name: string; phone: string | null }>;
  buys: Array<{ id: string; submitted_at: string; buy_type: string; market_value: number; offer_amount: number; status: string; queue_position: number | null }>;
  queue_count: number; turnaround_sample_count: number; recent_median_minutes: number | null;
};

export type EmployeeRolePermission = { role: string; label: string; admin_access: boolean; high_value_approval: boolean; manage_authority: boolean };

export type EmployeeApprovalRule = { action: string; threshold: number };

export type BuyApprovalStatus = { threshold: number; required: boolean; approved: boolean; can_approve: boolean; can_adjust?: boolean; review_note?: string | null; version?: string };

export type BuyParticipant = { participant_id: string; display_name: string };

export type BuyWorkflowAction = 'start' | 'resume' | 'reopen' | 'finish_pricing' | 'cancel' | 'cards_returned';

export type BuyPaymentSummary = { cash_amount: number; checks: LootCheckEntryRecord[]; cards_returned_at: string | null; reconciliation_required: boolean };

export type LootBuyPhoto = { id: string; transaction_id: string; image_path: string; thumbnail_path: string };
