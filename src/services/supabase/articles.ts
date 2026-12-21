import { encodeFilter, getHeaders, requestJson } from './client';
import type { InfoArticleInput, InfoArticleRecord } from './types';

export const fetchInfoArticles = (includeDrafts = false) => {
  const draftFilter = includeDrafts ? "" : "&is_published=eq.true";
  return requestJson<InfoArticleRecord[]>(
    `info_articles?select=*&order=sort_order.asc,updated_at.desc${draftFilter}`
  );
};

export const createInfoArticle = async (article: InfoArticleInput) => {
  const rows = await requestJson<InfoArticleRecord[]>("info_articles", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify(article),
  });

  return rows[0];
};

export const updateInfoArticle = async (
  id: string,
  article: Partial<InfoArticleInput>
) => {
  const rows = await requestJson<InfoArticleRecord[]>(
    `info_articles?id=eq.${encodeFilter(id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        ...article,
        updated_at: new Date().toISOString(),
      }),
    }
  );

  return rows[0];
};

export const deleteInfoArticle = async (id: string) => {
  await requestJson<void>(`info_articles?id=eq.${encodeFilter(id)}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
};
