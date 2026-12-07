// Telegram notifications to the owner's phone.
// Secrets (set with `supabase secrets set`): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
// TELEGRAM_CHAT_ID may hold several ids, comma-separated, to alert several people.
// Optional: ADMIN_URL, e.g. https://rossviecode.github.io/portfolio-site/admin.html
// Missing secrets = notifications are skipped silently, everything else works.

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

export async function sendTelegram(html: string, projectId?: string): Promise<void> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chatIds = (Deno.env.get('TELEGRAM_CHAT_ID') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!token || !chatIds.length) return;

  const adminUrl = Deno.env.get('ADMIN_URL');
  const text = adminUrl && projectId
    ? `${html}\n<a href="${esc(adminUrl)}#insights=${esc(projectId)}">Open insights</a>`
    : html;

  await Promise.all(chatIds.map(async (chatId) => {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      if (!res.ok) console.error('telegram', chatId, res.status, await res.text());
    } catch (e) {
      console.error('telegram', chatId, e);
    }
  }));
}
