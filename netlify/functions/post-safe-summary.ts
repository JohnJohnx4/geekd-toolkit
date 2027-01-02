import { dailyEmbed, type Summary } from '../../src/utils/dailySummary';
const response = (statusCode: number, data: object) => ({
  statusCode,
  body: JSON.stringify(data),
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
type RequestEvent = { httpMethod: string; headers: Record<string, string | undefined> };
export const handler = (event: RequestEvent) => postSummary(event, process.env);
export async function postSummary(event: RequestEvent, env: Record<string, string | undefined>) {
  if (event.httpMethod !== 'POST') return response(405, { error: 'POST required.' });
  const authorization = event.headers.authorization || event.headers.Authorization;
  if (!authorization?.startsWith('Bearer ')) return response(401, { error: 'Sign in again.' });
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: apikey, DISCORD_SAFE_WEBHOOK_URL: webhook } = env;
  if (!url || !apikey || !webhook)
    return response(503, { error: 'Configure the safe webhook and Supabase server settings first.' });
  try {
    // Use the caller's session, never a service key or client-provided cash figures.
    const result = await fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/tracker_daily_summary', {
      method: 'POST',
      headers: { apikey, authorization, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20000),
    });
    if (!result.ok)
      return response(result.status, { error: 'Unable to read the safe summary. Check staff access.' });
    const data: Summary = await result.json();
    if (!data.has_count) return response(409, { error: 'Count Buy Cash before posting the summary.' });
    const posted = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [dailyEmbed(data)], allowed_mentions: { parse: [] } }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (!posted.ok) return response(502, { error: 'Discord rejected the summary (' + posted.status + ').' });
    return response(200, data);
  } catch {
    return response(502, { error: 'Summary delivery uncertain. Check Discord before retrying.' });
  }
}
