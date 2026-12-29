import type { Message } from './providers'

export type Delivery = {
  userId: string
  to: string
  locale: 'en' | 'zh-CN'
} & ({ kind: 'test' } | { kind: 'reset'; url: string })

export function renderMessage(input: Delivery): Message {
  const { to } = input
  const zh = input.locale === 'zh-CN'
  if (input.kind === 'test') {
    const text = zh
      ? '这是一封来自 Pesto 的测试邮件。'
      : 'This is a test email from Pesto.'
    return {
      to,
      subject: zh ? 'Pesto 测试邮件' : 'Pesto test email',
      text,
      html: '<p>' + text + '</p>'
    }
  }
  const subject = zh ? '重置 Pesto 密码' : 'Reset your Pesto password'
  const intro = zh
    ? '你申请了重置 Pesto 账号密码。'
    : 'You requested a password reset for your Pesto account.'
  const button = zh ? '重置密码' : 'Reset password'
  const hint = zh
    ? '链接将在 15 分钟后失效。如非本人操作，请忽略此邮件。'
    : 'This link expires in 15 minutes. If you did not request this, ignore this email.'
  const href = input.url
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return {
    to,
    subject,
    text: [intro, input.url, hint].join('\n\n'),
    html: `<p>${intro}</p><p><a href="${href}">${button}</a></p><p>${hint}</p>`
  }
}
