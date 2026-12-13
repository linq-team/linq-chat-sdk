---
"@linqapp/chat-sdk-adapter": patch
---

`markRead` on a pending `openDM` thread now throws the same "has no chat yet" error as other chat operations, instead of calling `chats.markAsRead` with an empty chat ID.
