export type SlotStatus = "PENDING" | "CONFIRMED" | "PLAYING";

export interface ShopSettings {
  shopName: string;
  pricePerHour: number;
  promptPayId: string;
  promptPayName: string;
  autoApprove: boolean;
  pendingTimeoutMinutes: number;
  notice: string;
}

export interface CatalogHost {
  hostId: number;
  name: string;
}

export interface CatalogGame {
  hostId: number;
  appId: number;
  title: string;
  hostName: string;
}

export interface GameCatalog {
  hosts: CatalogHost[];
  games: CatalogGame[];
  defaultHostId: number | null;
  defaultAppId: number | null;
  defaultGameTitle: string;
}

export interface BookingSlot {
  bookingId: string;
  memberId: string | null;
  ticketId: string;
  clientTicketId?: string;
  playerName: string;
  email: string;
  contact: string;
  date: string; // YYYY-MM-DD (Bangkok UTC+7)
  hour: number; // 0..23
  status: SlotStatus;
  amount: number;
  hoursCount: number;
  paymentMethod?: string;
  loyaltyAwarded?: boolean;
  hasSlip?: boolean;
  slipDataUrl?: string | null;
  ohnpayTransactionId?: string | null;
  ohnpayPaymentUrl?: string | null;
  ohnpayStatus?: string | null;
  ohnpayReference?: string | null;
  ohnpaySenderName?: string | null;
  ohnpayPaidAmount?: string | null;
  gameTitle: string;
  couponCode?: string | null;
  discountAmount?: number;
  reminder10mSent?: boolean;
  adminReminder10mSent?: boolean;
  customerReminder10mSent?: boolean;
  createdAt: number;
  expiresAt: number | null;
  lastHeartbeat: number;
}

export interface MemberHistoryEntry {
  bookingId: string;
  date: string;
  hours: number[];
  hoursCount: number;
  amount: number;
  discountAmount?: number;
  couponCode?: string | null;
  paymentMethod?: string;
  gameTitle: string;
  status: "PENDING" | "CONFIRMED" | "PLAYING" | "REJECTED" | "CANCELLED";
  createdAt: number;
  updatedAt: number;
}

export type CouponDiscountType = "FIXED" | "PERCENT";

export interface CouponRecord {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  maxDiscount: number; // 0 = no cap
  minSpend: number;
  minHours: number;
  maxHours?: number; // 0 or undefined = unlimited hours per booking
  maxHoursPerMember?: number; // 0 or undefined = unlimited cumulative hours per member
  usageLimit: number; // 0 = unlimited
  usedCount: number;
  perMemberLimit: number; // 0 = unlimited
  firstTimeOnly: boolean;
  active: boolean;
  expiresAt: number | null;
  note: string;
  createdAt: number;
  usedBy: Record<string, number>;
  usedHoursBy?: Record<string, number>;
}

export interface CouponValidationResult {
  valid: boolean;
  reason?: string;
  code?: string;
  discountAmount: number;
  finalTotal: number;
  coupon?: {
    code: string;
    discountType: CouponDiscountType;
    discountValue: number;
    note: string;
  };
}

export interface MemberUser {
  id: string;
  email: string;
  phone: string;
  displayName: string;
  passHash: string;
  passSalt: string;
  verified: boolean;
  createdAt: number;
  lastLoginAt: number;
  totalBookings: number;
  totalSpent: number;
  loyaltyHours: number;
  freeHours: number;
}

export interface PublicMember {
  id: string;
  email: string;
  phone: string;
  displayName: string;
  loyaltyHours: number;
  freeHours: number;
}

export interface MailConfig {
  enabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  fromName: string;
  mockOtp: boolean;
}

export interface NotifyConfig {
  emailEnabled: boolean;
  adminEmail: string;
  ntfyEnabled: boolean;
  ntfyServer: string;
  ntfyTopic: string;
  telegramEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  discordEnabled: boolean;
  discordWebhookUrl: string;
}

export interface OhnPayConfig {
  enabled: boolean;
  mode: "live" | "test";
  apiKey: string;
  secretKey: string;
  webhookSecret: string;
  paymentMethods: string[];
}

export interface ActiveStreamItem {
  id: string;
  displayName: string;
  gameTitle: string;
  bookingDate: string;
  bookingHour: number;
  bookingId?: string | null;
  startedAt: number;
}

export interface HostStatus {
  online: boolean;
  lastSeen: number;
  hostUrl: string;
  activeStreams: ActiveStreamItem[];
}

export interface PackagePricing {
  hours: number;
  total: number;
  effectiveRate: number;
  regularTotal: number;
  savings: number;
  bonusFreeHours: number;
  tierLabel: string;
}

export interface PendingBookingSummary {
  bookingId: string;
  playerName: string;
  email: string;
  contact: string;
  date: string;
  hours: number[];
  hoursCount: number;
  amount: number;
  hasSlip: boolean;
  slipDataUrl: string | null;
  paymentMethod?: string;
  ohnpayTransactionId?: string | null;
  ohnpayStatus?: string | null;
  ohnpayReference?: string | null;
  ohnpaySenderName?: string | null;
  ohnpayPaidAmount?: string | null;
  createdAt: number;
  expiresAt: number | null;
}

export interface OtpChallenge {
  id: string;
  purpose: "register" | "login" | "reset";
  code: string;
  memberId?: string;
  email: string;
  displayName: string;
  phone?: string;
  passHash?: string;
  passSalt?: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
}

export interface AdminSession {
  token: string;
  username: string;
  createdAt: number;
}

export interface KickRequest {
  streamPassId?: string;
  bookingId?: string;
  createdAt: number;
}
