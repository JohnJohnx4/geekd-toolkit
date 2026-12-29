import { createStorageObjectPath, encodeFilter, getHeaders, requestJson } from './client';
import type { LootBuyCategoryRecord } from './types';
import { uploadStorageObject } from './photos';

export const fetchLootBuyCategories = () =>
  requestJson<LootBuyCategoryRecord[]>(
    "loot_buy_categories?select=*&order=sort_order.asc,name.asc"
  );

export const archiveLootBuyCategory = (id: string) =>
  requestJson<void>('rpc/archive_loot_buy_category', {
    method:'POST', headers:getHeaders(), body:JSON.stringify({p_id:id}),
  });

export const fetchActiveLootBuyCategories = () =>
  requestJson<LootBuyCategoryRecord[]>(
    "loot_buy_categories?is_active=eq.true&is_buying=eq.true&slug=neq.sealed-product&select=*&order=sort_order.asc,name.asc"
  );

export const slugifyBuyCategory = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const createLootBuyCategory = async (category: {
  bulk_rate_per_1000?: number | null;
  name: string;
  is_active: boolean;
  is_buying: boolean;
  sort_order: number;
}) => {
  const name = category.name.trim();

  if (!name) {
    throw new Error("TCG name is required.");
  }

  const rows = await requestJson<LootBuyCategoryRecord[]>(
    "loot_buy_categories",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        ...category,
        name,
        slug: slugifyBuyCategory(name),
        is_buying: category.is_active && category.is_buying,
      }),
    }
  );

  return rows[0];
};

export const updateLootBuyCategory = async (
  id: string,
  category: Partial<
    Pick<
      LootBuyCategoryRecord,
      | "name"
      | "is_active"
      | "is_buying"
      | "sort_order"
      | "bulk_rate_per_1000"
      | "logo_bucket"
      | "logo_path"
      | "logo_updated_at"
    >
  >
) => {
  const body =
    typeof category.name === "string"
      ? {
        ...category,
        name: category.name.trim(),
        slug: slugifyBuyCategory(category.name),
      }
      : category;

  const rows = await requestJson<LootBuyCategoryRecord[]>(
    `loot_buy_categories?id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(body),
    }
  );

  return rows[0];
};

export const uploadLootBuyCategoryLogo = async (
  categoryId: string,
  file: File
) => {
  const objectPath = createStorageObjectPath("tcg-logos", categoryId, file.name);
  await uploadStorageObject("tcg-logos", objectPath, file);

  return updateLootBuyCategory(categoryId, {
    logo_bucket: "tcg-logos",
    logo_path: objectPath,
    logo_updated_at: new Date().toISOString(),
  });
};
