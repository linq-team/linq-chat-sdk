---
"@linqapp/chat-sdk-adapter": patch
---

Move to @linqapp/sdk 0.90.1.

Voice call events are renamed from `call.*` to `call_voice.*`, and the SDK now
leaves them out of `WebhookEventType`, so the coverage record is keyed by every
`event_type` in `UnwrapWebhookEvent` instead. Adds coverage entries for the new
phone number, contact card and account administration events, all ignored.
Handled events are unchanged.
