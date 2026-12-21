import type { EmployeeApprovalRule, EmployeeRole, EmployeeRolePermission, LootStaffProfileRecord, ReservationEmployeeCreateInput, ReservationProfileInput, ReservationProfileRecord, ReservationProfileRow } from './types';
import { encodeFilter, getHeaders, requestJson, reservationsAccessToken } from './client';

export const EMPLOYEE_ROLE_OPTIONS: Array<{
  value: EmployeeRole;
  label: string;
}> = [
    { value: "guest", label: "Guest" },
    { value: "staff", label: "Retail Staff" },
    { value: "lead", label: "Lead" },
    { value: "card_supervisor", label: "Card Supervisor" },
    { value: "manager", label: "Manager" },
    { value: "owner", label: "Owner" },
    { value: "super_admin", label: "Super Admin" },
  ];

export const getDefaultEmployeeRole = (isAdmin?: boolean): EmployeeRole =>
  isAdmin ? "manager" : "staff";

export const mergeEmployeeProfile = (
  reservationProfile: ReservationProfileRow | null,
  staffProfile: LootStaffProfileRecord | null,
  userId: string
): ReservationProfileRecord | null => {
  if (!reservationProfile && !staffProfile) return null;

  const isAdmin = Boolean(reservationProfile?.is_admin && (staffProfile?.is_active ?? true));
  const createdAt =
    reservationProfile?.created_at ?? staffProfile?.created_at ?? new Date().toISOString();
  const updatedAt =
    reservationProfile?.updated_at ?? staffProfile?.updated_at ?? createdAt;

  return {
    id: userId,
    display_name:
      staffProfile?.display_name ?? reservationProfile?.display_name ?? "Employee",
    contact: reservationProfile?.contact ?? null,
    is_admin: isAdmin,
    staff_profile_id: staffProfile?.id ?? null,
    role: staffProfile?.role ?? getDefaultEmployeeRole(isAdmin),
    is_active: staffProfile?.is_active ?? true,
    created_at: createdAt,
    updated_at: updatedAt,
  };
};

export const mergeEmployeeProfiles = (
  reservationProfiles: ReservationProfileRow[],
  staffProfiles: LootStaffProfileRecord[]
) => {
  const reservationsById = new Map(
    reservationProfiles.map((profile) => [profile.id, profile])
  );
  const staffByUserId = new Map(
    staffProfiles
      .filter((profile) => profile.user_id)
      .map((profile) => [profile.user_id as string, profile])
  );
  const userIds = new Set<string>([
    ...reservationProfiles.map((profile) => profile.id),
    ...staffProfiles
      .map((profile) => profile.user_id)
      .filter((userId): userId is string => Boolean(userId)),
  ]);

  return [...userIds]
    .map((userId) =>
      mergeEmployeeProfile(
        reservationsById.get(userId) ?? null,
        staffByUserId.get(userId) ?? null,
        userId
      )
    )
    .filter((profile): profile is ReservationProfileRecord => Boolean(profile))
    .sort((left, right) => left.display_name.localeCompare(right.display_name));
};

export const fetchLootStaffProfiles = () =>
  requestJson<LootStaffProfileRecord[]>(
    "loot_staff_profiles?select=*&order=display_name.asc,created_at.asc"
  );

export const fetchLootStaffProfileForUser = async (userId: string) => {
  const rows = await requestJson<LootStaffProfileRecord[]>(
    `loot_staff_profiles?user_id=eq.${encodeFilter(userId)}&select=*`
  );

  return rows[0] ?? null;
};

export const fetchReservationProfile = async (userId: string) => {
  const [reservationRows, staffProfile] = await Promise.all([
    requestJson<ReservationProfileRow[]>(
      `reservation_profiles?id=eq.${encodeFilter(userId)}&select=*`
    ),
    fetchLootStaffProfileForUser(userId),
  ]);

  return mergeEmployeeProfile(reservationRows[0] ?? null, staffProfile, userId);
};

export const fetchReservationProfiles = async () => {
  const [reservationProfiles, staffProfiles] = await Promise.all([
    requestJson<ReservationProfileRow[]>(
      "reservation_profiles?select=*&order=display_name.asc,created_at.asc"
    ),
    fetchLootStaffProfiles(),
  ]);

  return mergeEmployeeProfiles(reservationProfiles, staffProfiles);
};

export const upsertLootStaffProfile = async (
  profile: {
    user_id: string;
    display_name: string;
    role: EmployeeRole;
    is_active: boolean;
  }
) => {
  const rows = await requestJson<LootStaffProfileRecord[]>(
    "loot_staff_profiles?on_conflict=user_id",
    {
      method: "POST",
      headers: getHeaders("resolution=merge-duplicates,return=representation"),
      body: JSON.stringify(profile),
    }
  );

  return rows[0];
};

export const upsertReservationProfile = async (
  profile: ReservationProfileInput
) => {
  const rows = await requestJson<ReservationProfileRow[]>(
    "reservation_profiles?on_conflict=id",
    {
      method: "POST",
      headers: getHeaders("resolution=merge-duplicates,return=representation"),
      body: JSON.stringify({
        id: profile.id,
        display_name: profile.display_name,
        contact: profile.contact,
      }),
    }
  );
  const reservationProfile = rows[0];
  const role = profile.role ?? getDefaultEmployeeRole(reservationProfile.is_admin);
  const staffProfile = await upsertLootStaffProfile({
    user_id: profile.id,
    display_name: profile.display_name,
    role,
    is_active: profile.is_active ?? true,
  });
  const mergedProfile = mergeEmployeeProfile(
    reservationProfile,
    staffProfile,
    profile.id
  );

  if (!mergedProfile) {
    throw new Error("Unable to save employee profile.");
  }

  return mergedProfile;
};

export const updateEmployeeProfileAccess = async (
  id: string,
  input: {
    is_admin: boolean;
    role: EmployeeRole;
    is_active: boolean;
  }
) => {
  const profiles = await requestJson<ReservationProfileRow[]>(`reservation_profiles?id=eq.${encodeFilter(id)}&select=*`);
  const reservationProfile = profiles[0];
  await upsertLootStaffProfile({
    user_id: id,
    display_name: reservationProfile.display_name,
    role: input.role,
    is_active: input.is_active,
  });
  const mergedProfile = await fetchReservationProfile(id);

  if (!mergedProfile) {
    throw new Error("Unable to update employee profile.");
  }

  return mergedProfile;
};

export const updateReservationProfileAdmin = (id: string, isAdmin: boolean) =>
  updateEmployeeProfileAccess(id, {
    is_admin: isAdmin,
    role: getDefaultEmployeeRole(isAdmin),
    is_active: true,
  });

export const fetchEmployeeRolePermissions = () => requestJson<EmployeeRolePermission[]>("employee_role_permissions?select=*&order=role");

export const fetchEmployeeApprovalRules = () => requestJson<EmployeeApprovalRule[]>("employee_approval_rules?select=*&order=action");

export const updateEmployeeRolePermissions = (role: EmployeeRolePermission) => requestJson<void>(`employee_role_permissions?role=eq.${encodeFilter(role.role)}`, { method: "PATCH", headers: getHeaders(), body: JSON.stringify({ admin_access: role.admin_access, high_value_approval: role.high_value_approval, manage_authority: role.manage_authority }) });

export const hasEmployeePermission = (permission: string) => requestJson<boolean>("rpc/has_employee_permission", { method: "POST", headers: getHeaders(), body: JSON.stringify({ p_permission: permission }) });

export const updateEmployeeApprovalThreshold = (action: string, threshold: number) => requestJson<void>(`employee_approval_rules?action=eq.${encodeFilter(action)}`, { method: "PATCH", headers: getHeaders(), body: JSON.stringify({ threshold }) });

export const createReservationEmployeeAccount = async (
  input: ReservationEmployeeCreateInput
) => {
  if (!reservationsAccessToken) {
    throw new Error("Log in as an admin before creating users.");
  }

  const response = await fetch("/.netlify/functions/create-reservation-user", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${reservationsAccessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Unable to create user: ${response.status}`);
  }

  return response.json() as Promise<ReservationProfileRecord>;
};
