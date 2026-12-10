// Sending email. Production sends through Resend (RESEND_API_KEY and EMAIL_FROM, a sender on a domain verified in
// Resend). Without a key, for local work, the email is written to the server log instead, so links can be copied.
// Callers never wait on the result to decide what to tell the person, so an answer never depends on whether a
// message went out.

export interface Email { to: string; subject: string; text: string; html: string }
export interface Mailer { send(m: Email): Promise<void> }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * A branded email in the app's own look: navy band with the logo, white card on the grey page colour, the accent blue
 * button. Text and HTML carry the same words. `base` (the site address) makes the logo and the button work; without it
 * the band shows the name as text. Table layout and inline styles, because mail clients ignore most CSS.
 */
export interface EmailBody {
  heading: string; lines: string[]; button?: { label: string; url: string }; footer?: string;
  /** A highlighted box of label and value pairs, e.g. the credential ID. */
  facts?: [string, string][];
  /** The grey preview text some mail apps show next to the subject. */
  preheader?: string;
  /** The site address, for the logo image. Defaults to APP_URL. */
  base?: string;
}
const SANS = "Inter,'Segoe UI',Helvetica,Arial,sans-serif";
const HEAD = "Poppins,'Segoe UI',Helvetica,Arial,sans-serif";
export function layout(p: EmailBody): { text: string; html: string } {
  const text = [p.heading, '', ...p.lines.flatMap((l) => [l, '']), ...(p.facts ?? []).map(([k, v]) => `${k}: ${v}`), ...(p.facts?.length ? [''] : []), ...(p.button ? [`${p.button.label}: ${p.button.url}`, ''] : []), p.footer ?? 'Concretio Academy'].join('\n');
  const base = (p.base ?? process.env.APP_URL ?? '').replace(/\/+$/, '');
  const brand = base
    ? `<img src="${esc(base)}/brand/concretio-logo-white.png" alt="Concretio Academy" width="150" style="display:block;border:0;height:auto;max-width:150px;color:#ffffff;font:600 16px ${HEAD}">`
    : `<span style="font:600 16px ${HEAD};color:#ffffff">Concretio Academy</span>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(p.heading)}</title></head>
<body style="margin:0;padding:0;background:#eceef1">
${p.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(p.preheader)}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eceef1"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #dfe3e8;border-radius:12px">
<tr><td style="background:#0f172a;background-image:linear-gradient(100deg,#0f172a,#172a4a);border-radius:12px 12px 0 0;padding:22px 32px">${brand}</td></tr>
<tr><td style="padding:32px 32px 8px;font-family:${SANS};font-size:15px;line-height:1.6;color:#334155">
<h1 style="margin:0 0 16px;font-family:${HEAD};font-size:22px;line-height:1.3;font-weight:600;color:#0f172a">${esc(p.heading)}</h1>
${p.lines.map((l) => `<p style="margin:0 0 14px">${esc(l)}</p>`).join('\n')}
${p.facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;background:#f1f6fd;border-left:4px solid #1565c0;border-radius:8px"><tr><td style="padding:10px 16px 2px;font-size:14px;line-height:1.5">${p.facts.map(([k, v]) => `<div style="margin:2px 0 8px"><span style="color:#5b6677;font-size:13px">${esc(k)}</span><br><b style="color:#0f172a;font-size:15px">${esc(v)}</b></div>`).join('')}</td></tr></table>` : ''}
${p.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="background:#1565c0;border-radius:10px"><a href="${esc(p.button.url)}" style="display:inline-block;padding:12px 24px;font-family:${SANS};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${esc(p.button.label)}</a></td></tr></table>
<p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#5b6677">If the button does not work, copy this link into your browser:<br><a href="${esc(p.button.url)}" style="color:#1565c0;word-break:break-all">${esc(p.button.url)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #eceef1;font-family:${SANS};font-size:12px;line-height:1.5;color:#5b6677">${esc(p.footer ?? 'Concretio Academy')}<br>You get this email because you have a Concretio Academy account.</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

const resend = (key: string, from: string): Mailer => ({
  async send(m) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    });
    if (!r.ok) throw new Error(`Resend refused the email (${r.status}): ${(await r.text()).slice(0, 300)}`);
  },
});

const logOnly: Mailer = {
  async send(m) { console.log(`[email] (not sent: RESEND_API_KEY is not set)\n  to: ${m.to}\n  subject: ${m.subject}\n${m.text.split('\n').map((l) => '  ' + l).join('\n')}`); },
};

export const emailConfigured = () => !!process.env.RESEND_API_KEY;

/** The mailer for this server: Resend when configured, else the log. */
export function defaultMailer(): Mailer {
  const key = process.env.RESEND_API_KEY;
  if (!key) return logOnly;
  return resend(key, process.env.EMAIL_FROM || 'Concretio Academy <academy@concret.io>');
}
