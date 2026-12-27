---
"@linqapp/chat-sdk-adapter": patch
---

Stop a lost answer from sending the same text twice. The SDK repeats a send when it gets no answer, and without an idempotency key Linq delivered both. Every send now carries its own key. Pass `idempotencyKey` to cover your own retries too.
