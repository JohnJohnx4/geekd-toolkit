import type { CustomerBuyFileRecord, CustomerInterestFileRecord, CustomerPiiFileRecord, CustomerUploadBucket, LootBuyPhoto } from './types';
import { createStorageObjectPath, encodeStoragePath, getHeaders, publishableKey, requestJson, reservationsAccessToken, supabaseUrl } from './client';

export const getPublicStorageUrl = (
  bucket: CustomerUploadBucket,
  objectPath: string
) => {
  if (!supabaseUrl) {
    throw new Error("Supabase is not configured for storage.");
  }

  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${encodeStoragePath(
    objectPath
  )}`;
};

export const uploadStorageObject = async (
  bucket: CustomerUploadBucket,
  objectPath: string,
  file: File,
  options: { upsert?: boolean } = {}
) => {
  if (!supabaseUrl || !publishableKey) {
    throw new Error("Supabase is not configured for storage.");
  }

  const response = await fetch(
    `${supabaseUrl}/storage/v1/object/${bucket}/${encodeStoragePath(objectPath)}`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${reservationsAccessToken || publishableKey}`,
        "Content-Type": file.type || "application/octet-stream",
        ...(options.upsert ? { "x-upsert": "true" } : {}),
      },
      body: file,
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Supabase storage upload failed: ${response.status}`);
  }

  return {
    bucket,
    object_path: objectPath,
    original_filename: file.name,
    content_type: file.type || null,
    file_size: file.size,
  };
};

export const fetchLootBuyPhotos = (transactionId: string) => requestJson<LootBuyPhoto[]>(
  `loot_buy_photos?transaction_id=eq.${encodeURIComponent(transactionId)}&select=id,transaction_id,image_path,thumbnail_path&order=created_at.asc,id.asc`
);

const signed = new Map<string,{ url:string; until:number }>();
let signingSession = '';
export const signLootBuyPhoto = async (path: string, bucket = 'buy-transaction-images') => {
  if (/^https?:\/\//i.test(path)) return path;
  if (signingSession !== reservationsAccessToken) { signed.clear(); signingSession = reservationsAccessToken; }
  const session = signingSession;
  const key = bucket+'/'+path;
  const cached = signed.get(key);
  if (cached && cached.until>Date.now()) return cached.url;
  const response = await fetch(`${supabaseUrl}/storage/v1/object/sign/${bucket}/${encodeStoragePath(path)}`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!response.ok) throw new Error('Unable to load the buy photo.');
  const result = await response.json() as { signedURL: string };
  const url = `${supabaseUrl}/storage/v1${result.signedURL}`;
  if (session===signingSession) {
    if(signed.size>=500) signed.delete(signed.keys().next().value!);
    signed.set(key,{url,until:Date.now()+240000});
  }
  return url;
};

export const saveLootBuyPhotos = async (transactionId: string, photos: import('../../utils/buyPhotos').PendingBuyPhoto[]) => {
  const existing = await fetchLootBuyPhotos(transactionId);
  for (const photo of photos) {
    if (existing.some((row) => row.id === photo.id)) continue;
    const path = `${transactionId}/${photo.id}`;
    // Stable paths make a failed upload retry safe without duplicating the buy or its photos.
    await uploadStorageObject('buy-transaction-images', `${path}/image.jpg`, photo.image, { upsert: true });
    await uploadStorageObject('buy-transaction-images', `${path}/thumbnail.jpg`, photo.thumbnail, { upsert: true });
    await requestJson('loot_buy_photos?on_conflict=id', {
      method: 'POST', headers: getHeaders('resolution=ignore-duplicates'),
      body: JSON.stringify({ id: photo.id, transaction_id: transactionId, image_path: `${path}/image.jpg`, thumbnail_path: `${path}/thumbnail.jpg` }),
    });
  }
};

export const uploadCustomerBuyImage = async (
  submissionId: string,
  file: File,
  imageKind: CustomerBuyFileRecord["image_kind"] = "cards"
) => {
  const objectPath = createStorageObjectPath(
    "buy-submissions",
    submissionId,
    file.name
  );
  const upload = await uploadStorageObject(
    "customer-buy-images",
    objectPath,
    file
  );
  const rows = await requestJson<CustomerBuyFileRecord[]>(
    "loot_customer_buy_files",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        submission_id: submissionId,
        bucket: upload.bucket,
        object_path: upload.object_path,
        image_kind: imageKind,
        original_filename: upload.original_filename,
        content_type: upload.content_type,
        file_size: upload.file_size,
      }),
    }
  );

  return rows[0];
};

export const uploadCustomerInterestImage = async (
  submissionId: string,
  file: File,
  imageKind: CustomerInterestFileRecord["image_kind"] = "cards"
) => {
  const objectPath = createStorageObjectPath(
    "interest-submissions",
    submissionId,
    file.name
  );
  const upload = await uploadStorageObject(
    "customer-interest-images",
    objectPath,
    file
  );
  const rows = await requestJson<CustomerInterestFileRecord[]>(
    "loot_customer_interest_files",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        submission_id: submissionId,
        bucket: upload.bucket,
        object_path: upload.object_path,
        image_kind: imageKind,
        original_filename: upload.original_filename,
        content_type: upload.content_type,
        file_size: upload.file_size,
      }),
    }
  );

  return rows[0];
};

export const uploadCustomerPiiImage = async (
  input: {
    buySubmissionId?: string;
    interestSubmissionId?: string;
    piiType: CustomerPiiFileRecord["pii_type"];
  },
  file: File
) => {
  const ownerId = input.buySubmissionId ?? input.interestSubmissionId;

  if (!ownerId) {
    throw new Error("A customer submission id is required for PII uploads.");
  }

  const objectPath = createStorageObjectPath(
    input.buySubmissionId ? "buy-submissions" : "interest-submissions",
    ownerId,
    file.name
  );
  const upload = await uploadStorageObject("customer-pii", objectPath, file);
  const rows = await requestJson<CustomerPiiFileRecord[]>(
    "loot_customer_pii_files",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        buy_submission_id: input.buySubmissionId ?? null,
        interest_submission_id: input.interestSubmissionId ?? null,
        bucket: upload.bucket,
        object_path: upload.object_path,
        pii_type: input.piiType,
        original_filename: upload.original_filename,
        content_type: upload.content_type,
        file_size: upload.file_size,
      }),
    }
  );

  return rows[0];
};
