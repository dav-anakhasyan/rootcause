/**
 * Sends email through Resend when RESEND_API_KEY is set. Without the key nothing is sent,
 * and the teacher page says so, so the rest of the site keeps working.
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY)
}

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('Email is not set up yet.')
  const from = process.env.RESET_FROM || 'RootCause <onboarding@resend.dev>'
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text }),
  })
  if (!res.ok) {
    // Resend explains the refusal (for example: sender domain not verified). The key is never included.
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    console.error('Resend refused the email', res.status, detail)
    throw new Error(`Email could not be sent (${res.status}): ${detail}`)
  }
}
