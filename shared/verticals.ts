// Stable identifiers travel through the registry, SQLite, search, presets and chat.
export const verticals = ['jobs', 'freelance'] as const
export type Vertical = (typeof verticals)[number]
export const contacts = ['Email', 'Message', 'Reply', 'Form', 'Platform'] as const
export type Contact = (typeof contacts)[number]
export const contactLabels: Record<Contact, string> = {
  Email: 'Email',
  Message: 'Direct message',
  Reply: 'Public reply',
  Form: 'Client form',
  Platform: 'Platform proposal',
}
export const contactHints: Record<Contact, string> = {
  Email:
    'Use the email instructions in the original post. Check the requested subject line and portfolio format.',
  Message:
    'Open the original post and follow the author’s instructions for a private message. An account may be required.',
  Reply:
    'Reply to the author in the original thread. You may need an account. Keep private details out of public replies.',
  Platform:
    'Send a proposal through the original platform. Check account, residency, bid limits and fees. Keep communication and payment on the platform as required.',
  Form: 'Use the client’s submission form linked in the original brief. Check the required fields and terms before sending.',
}
