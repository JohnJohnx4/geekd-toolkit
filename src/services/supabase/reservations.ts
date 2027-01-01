import { encodeFilter, getHeaders, requestJson } from './client';
import type { ReleaseInput, ReleaseProductCreateInput, ReleaseProductInput, ReleaseProductRecord, ReleaseRecord, ReservationInput, ReservationProductRecord, ReservationProductStatus, ReservationRecord } from './types';

export const cancelOwnReservation = (id: string) => requestJson<void>('rpc/cancel_own_reservation', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_reservation_id: id }),
});

export const deleteArchivedRelease = (id: string, confirmation: string) => requestJson<void>('rpc/delete_archived_release', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_release_id: id, p_confirmation: confirmation }),
});

export const fetchReleases = (includeInactive = false) => {
  const activeFilter = includeInactive ? "" : "&is_active=eq.true";
  return requestJson<ReleaseRecord[]>(
    `releases?select=*&order=release_date.asc.nullslast,created_at.asc${activeFilter}`
  );
};

export const createRelease = async (release: ReleaseInput) => {
  const rows = await requestJson<ReleaseRecord[]>("releases", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify(release),
  });

  return rows[0];
};

export const createReleaseProducts = async (
  releaseId: string,
  productItems: ReleaseProductCreateInput[],
  startOrder = 0
) => {
  const products = productItems
    .map((product) => ({
      name: product.name.trim(),
      release_date: product.release_date || null,
    }))
    .filter((product) => product.name)
    .map((product, index) => ({
      release_id: releaseId,
      name: product.name,
      release_date: product.release_date,
      sort_order: startOrder + index,
      is_active: true,
    }));

  if (!products.length) {
    return [];
  }

  return requestJson<ReleaseProductRecord[]>("release_products", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify(products),
  });
};

export const createReleaseWithProducts = async (
  release: ReleaseInput,
  productItems: ReleaseProductCreateInput[]
) => {
  const createdRelease = await createRelease(release);
  const createdProducts = await createReleaseProducts(
    createdRelease.id,
    productItems
  );
  await ensureOwnerReservationProducts(
    createdRelease.id,
    createdRelease.game,
    createdProducts.map((product) => product.id)
  );

  return createdRelease;
};

export const updateRelease = async (
  id: string,
  release: Partial<ReleaseInput>
) => {
  const rows = await requestJson<ReleaseRecord[]>(
    `releases?id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(release),
    }
  );

  return rows[0];
};

export const fetchReleaseProducts = () =>
  requestJson<ReleaseProductRecord[]>(
    "release_products?select=*&order=release_date.asc.nullslast,sort_order.asc,created_at.asc"
  );

export const updateReleaseProduct = async (
  id: string,
  product: ReleaseProductInput
) => {
  const rows = await requestJson<ReleaseProductRecord[]>(
    `release_products?id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(product),
    }
  );

  return rows[0];
};

export const fetchReservations = () =>
  requestJson<ReservationRecord[]>(
    "reservations?select=*&order=created_at.asc"
  );

export const fetchReservationProducts = () =>
  requestJson<ReservationProductRecord[]>(
    "reservation_products?select=*&order=created_at.asc"
  );

export const ensureAutomaticReservation = async (
  releaseId: string,
  productIds: string[],
  name: string,
  quantity: number
) => {
  const uniqueProductIds = [...new Set(productIds)].filter(Boolean);

  if (!uniqueProductIds.length) return null;

  const ownerRows = await requestJson<ReservationRecord[]>(
    `reservations?release_id=eq.${encodeFilter(
      releaseId
    )}&employee_name=eq.${encodeFilter(name)}&user_id=is.null&employee_contact=is.null&select=*`
  );

  let ownerReservation = ownerRows[0];

  if (!ownerReservation) {
    const createdRows = await requestJson<ReservationRecord[]>("reservations", {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        user_id: null,
        release_id: releaseId,
        employee_name: name,
        employee_contact: null,
        notes: name === "Linda" ? "Automatically reserved for the owner." : "Automatic product reservation.",
      }),
    });

    ownerReservation = createdRows[0];
  }

  const existingProducts = await requestJson<ReservationProductRecord[]>(
    `reservation_products?reservation_id=eq.${encodeFilter(
      ownerReservation.id
    )}&select=*`
  );
  const existingProductIds = new Set(
    existingProducts.map((product) => product.product_id)
  );
  const productsToAdd = uniqueProductIds.filter(
    (productId) => !existingProductIds.has(productId)
  );

  if (productsToAdd.length) {
    await requestJson<ReservationProductRecord[]>("reservation_products", {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(
        productsToAdd.map((productId) => ({
          reservation_id: ownerReservation.id,
          product_id: productId,
          status: "pending",
          ...(quantity > 1 && { quantity }),
        }))
      ),
    });
  }

  return ownerReservation;
};

export const ensureOwnerReservationProducts = async (
  releaseId: string,
  releaseGame: string,
  productIds: string[],
  newProductIds = productIds
) => {
  const game = releaseGame.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (game === "pokemon") {
    await ensureAutomaticReservation(releaseId, productIds, "Linda", 1);
    await ensureAutomaticReservation(releaseId, newProductIds, "Nicole", 1);
  } else if (game === "union arena") {
    await ensureAutomaticReservation(releaseId, newProductIds, "John", 2);
  }
};

export const createReservation = async (reservation: ReservationInput) => {
  const rows = await requestJson<ReservationRecord[]>("reservations", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify({
      user_id: reservation.user_id,
      release_id: reservation.release_id,
      employee_name: reservation.employee_name,
      employee_contact: reservation.employee_contact,
      notes: reservation.notes,
    }),
  });

  const createdReservation = rows[0];

  await requestJson<ReservationProductRecord[]>("reservation_products", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify(
      reservation.product_ids.map((productId) => ({
        reservation_id: createdReservation.id,
        product_id: productId,
        status: "pending",
      }))
    ),
  });

  return createdReservation;
};

export const updateReservation = async (
  id: string,
  reservation: Omit<ReservationInput, "release_id" | "user_id">
) => {
  const rows = await requestJson<ReservationRecord[]>(
    `reservations?id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        employee_name: reservation.employee_name,
        employee_contact: reservation.employee_contact,
        notes: reservation.notes,
      }),
    }
  );

  const existingProducts = await requestJson<ReservationProductRecord[]>(
    `reservation_products?reservation_id=eq.${encodeFilter(id)}&select=*`
  );
  const existingByProductId = new Map(
    existingProducts.map((product) => [product.product_id, product])
  );

  await requestJson<void>(
    `reservation_products?reservation_id=eq.${encodeFilter(id)}`,
    {
      method: "DELETE",
      headers: getHeaders(),
    }
  );

  if (reservation.product_ids.length) {
    await requestJson<ReservationProductRecord[]>("reservation_products", {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(
        reservation.product_ids.map((productId) => ({
          reservation_id: id,
          product_id: productId,
          status: existingByProductId.get(productId)?.status ?? "pending",
          quantity: existingByProductId.get(productId)?.quantity ?? 1,
          ...(existingByProductId.get(productId)?.created_at ? { created_at: existingByProductId.get(productId)!.created_at } : {}),
        }))
      ),
    });
  }

  return rows[0];
};

export const updateReservationProductStatus = async (
  reservationId: string,
  productId: string,
  status: ReservationProductStatus
) => {
  const rows = await requestJson<ReservationProductRecord[]>(
    `reservation_products?reservation_id=eq.${encodeFilter(
      reservationId
    )}&product_id=eq.${encodeFilter(productId)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({ status }),
    }
  );

  return rows[0];
};
