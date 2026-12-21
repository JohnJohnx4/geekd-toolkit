// Compatibility entry point. New backend code lives in domain-specific services.

export type {
  ReleaseRecord,
  ReleaseProductRecord,
  ReservationStatus,
  ReservationProductStatus,
  ReservationRecord,
  ReservationProductRecord,
  ReservationProfileRecord,
  EmployeeRole,
  LootStaffProfileRecord,
  LootBuyCategoryRecord,
  LootCustomerRecord,
  LootCustomerSummaryRecord,
  LootBuyTransactionRecord,
  LootBuyLogRecord,
  CustomerBuySubmissionRecord,
  CustomerInterestSubmissionRecord,
  CustomerUploadBucket,
  CustomerBuyFileRecord,
  CustomerInterestFileRecord,
  CustomerPiiFileRecord,
  LootCheckEntryRecord,
  LootSafeCashEntryRecord,
  LootActivityEventRecord,
  ReservationAuthSession,
  ReservationAuthUser,
  InfoArticleRecord,
  ReleaseProductCreateInput,
  InfoArticleInput,
  ReservationEmployeeCreateInput,
  CustomerPortalData,
  EmployeeRolePermission,
  EmployeeApprovalRule,
  BuyApprovalStatus,
  BuyParticipant,
  BuyWorkflowAction,
  BuyPaymentSummary,
  LootBuyPhoto,
} from '../services/supabase/types';

export {
  completeLootBuyPaymentPlan,
  fetchLootCheckEntries,
  fetchLootChecksForBuy,
  prepareLootBuyCheck,
  authorizeLootBuy,
  fetchBuyApprovalStatus,
  fetchLootSafeCashEntries,
  fetchLootCashEntryForBuy,
  linkLootBuyCashEntry,
  createLootSafeCashEntry,
  deleteLootSafeCashEntry,
  fetchBuyPaymentSummary,
  prepareBuyPayment,
  saveAdjustedBuyPayment,
  returnBuyPayment,
  retainCollectedBuyPayment,
} from '../services/supabase/payments';

export {
  EMPLOYEE_ROLE_OPTIONS,
  fetchLootStaffProfiles,
  fetchLootStaffProfileForUser,
  fetchReservationProfile,
  fetchReservationProfiles,
  upsertLootStaffProfile,
  upsertReservationProfile,
  updateEmployeeProfileAccess,
  updateReservationProfileAdmin,
  fetchEmployeeRolePermissions,
  fetchEmployeeApprovalRules,
  updateEmployeeRolePermissions,
  hasEmployeePermission,
  updateEmployeeApprovalThreshold,
  createReservationEmployeeAccount,
} from '../services/supabase/employees';

export {
  isReservationsConfigured,
  setReservationsAccessToken,
} from '../services/supabase/client';

export {
  getPublicStorageUrl,
  uploadStorageObject,
  fetchLootBuyPhotos,
  signLootBuyPhoto,
  saveLootBuyPhotos,
  uploadCustomerBuyImage,
  uploadCustomerInterestImage,
  uploadCustomerPiiImage,
} from '../services/supabase/photos';

export {
  createReservationsSession,
  fetchReservationsAuthUser,
  signInReservationsUser,
  sendUnifiedLoginCode,
  verifyUnifiedLoginCode,
  verifyReservationsPassword,
  sendReservationsPasswordReset,
  updateReservationsPassword,
  refreshReservationsSession,
  signOutReservationsUser,
} from '../services/supabase/auth';

export {
  fetchCustomerPortal,
  linkLootCustomerAccount,
  fetchLootCustomerSummary,
  fetchLootCustomerByPhone,
  updateLootCustomerWithEvent,
  createCustomerBuySubmission,
  createCustomerInterestSubmission,
} from '../services/supabase/customers';

export {
  fetchLootBuyCategories,
  fetchActiveLootBuyCategories,
  createLootBuyCategory,
  updateLootBuyCategory,
  uploadLootBuyCategoryLogo,
} from '../services/supabase/catalog';

export {
  fetchLootBuyLog,
  fetchLootBuyLogRecord,
  updateLootPickupWorkflow,
  completeLootBuyPickup,
  fetchLootBuyAcceptedBy,
  transitionLootBuy,
  assignLootBuyForPricing,
  updateLootBuyPricingProgress,
  completeLootBuyPricing,
  notifyLootBuyCustomerPlaceholder,
  createLootBuyEntry,
  updateLootBuyTransactionWithEvent,
} from '../services/supabase/buys';

export {
  ACTIVITY_PAGE_SIZE,
  fetchLootActivityEvents,
  BUY_HISTORY_PAGE_SIZE,
  fetchBuyParticipants,
  fetchLootBuyActivityEvents,
} from '../services/supabase/activity';

export {
  fetchReleases,
  createRelease,
  createReleaseProducts,
  createReleaseWithProducts,
  updateRelease,
  fetchReleaseProducts,
  updateReleaseProduct,
  fetchReservations,
  fetchReservationProducts,
  ensureOwnerReservationProducts,
  createReservation,
  updateReservation,
  updateReservationProductStatus,
  updateReservationStatus,
} from '../services/supabase/reservations';

export {
  fetchInfoArticles,
  createInfoArticle,
  updateInfoArticle,
  deleteInfoArticle,
} from '../services/supabase/articles';
