import type { LinqAPIV3 } from "@linqapp/sdk";

/**
 * Every `event_type` a Linq webhook can carry: the SDK's `WebhookEventType`
 * plus the early-access `call_voice.*` events, which the SDK types on their
 * payloads but leaves out of `WebhookEventType`.
 */
export type LinqWebhookEventType = LinqAPIV3.UnwrapWebhookEvent["event_type"];

/**
 * How this adapter treats each Linq webhook event.
 *
 * The key type is derived from the SDK's own webhook event union, so this
 * record must name every event Linq can send. When an `@linqapp/sdk` upgrade
 * adds one, the record is missing a key and **typecheck fails** — the drift
 * surfaces on the bump's own pull request rather than as silence in production.
 *
 * That matters: `@linqapp/sdk` went from 25 event types in 0.22.1 to 44 in
 * 0.40.0. Nineteen events appeared in a single upgrade and nothing noticed.
 *
 * `"handled"` means the adapter acts on the event. `{ ignored }` records a
 * deliberate decision and why, so an unhandled event is a documented choice
 * rather than an oversight.
 */
export type WebhookEventDisposition = "handled" | { readonly ignored: string };

const CHAT_SDK_HAS_NO_PRIMITIVE =
  "No Chat SDK primitive. Reach it through the concrete adapter with " +
  'bot.getAdapter("linq") when needed.';

const NOT_YET_IMPLEMENTED = "Supported by Linq, not yet mapped by this adapter.";

export const WEBHOOK_EVENT_COVERAGE: Record<LinqWebhookEventType, WebhookEventDisposition> = {
  // Inbound conversation — the adapter's core path.
  "message.received": "handled",
  "reaction.added": "handled",
  "reaction.removed": "handled",

  // Message lifecycle. Chat SDK has no delivery-status dispatch, so these
  // surface on the adapter through `onDeliveryStatus`.
  "message.sent": "handled",
  "message.delivered": "handled",
  "message.read": "handled",
  "message.failed": "handled",
  "message.edited": { ignored: NOT_YET_IMPLEMENTED },

  // Membership. `participant.added` maps to ChatInstance.processMemberJoinedChannel.
  "participant.added": { ignored: NOT_YET_IMPLEMENTED },
  "participant.removed": { ignored: NOT_YET_IMPLEMENTED },

  // Chat metadata.
  "chat.created": { ignored: NOT_YET_IMPLEMENTED },
  "chat.group_name_updated": { ignored: NOT_YET_IMPLEMENTED },
  "chat.group_icon_updated": { ignored: NOT_YET_IMPLEMENTED },
  "chat.group_name_update_failed": { ignored: NOT_YET_IMPLEMENTED },
  "chat.group_icon_update_failed": { ignored: NOT_YET_IMPLEMENTED },
  "chat.background_updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "chat.background_update_failed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "chat.typing_indicator.started": { ignored: NOT_YET_IMPLEMENTED },
  "chat.typing_indicator.stopped": { ignored: NOT_YET_IMPLEMENTED },

  // Line health and provisioning. Relevant to send gating, but not
  // conversation events.
  "phone_number.status_updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "phone_number.assigned": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "phone_number.released": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "phone_number.line_type_updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "phone_number.forwarding_updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "environment.line_moved": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Polls. Linq has a full poll API; Chat SDK has no poll primitive.
  "poll.received": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.sent": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.delivered": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.read": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.failed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.vote.added": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.vote.removed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "poll.reaction.added": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Payments. A Linq capability with no messaging-abstraction equivalent.
  "payment.succeeded": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "payment.authorized": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "payment.declined": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "payment.canceled": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "payment.expired": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "connection.created": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "connection.revoked": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Contact sharing. Scoped to a line rather than a chat, so it has no thread
  // to dispatch against even if Chat SDK grew a contact primitive.
  "contact_card.received": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "contact_card.created": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "contact_card.updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "contact_card.deleted": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Location sharing.
  "location.sharing.started": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "location.sharing.stopped": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Voice calls. Not messaging, and only on the early-access API.
  "call_voice.initiated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.ringing": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.answered": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.ended": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.failed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.declined": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "call_voice.no_answer": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },

  // Account administration. About the Linq account itself, not a conversation.
  "zero_day_retention.updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.created": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.renamed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.expiry_scheduled": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.expired": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.activated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "api_token.deleted": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "environment.created": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "environment.renamed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "environment.deleted": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.created": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.deleted": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.target_url_changed": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.enabled": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.disabled": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.events.updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.phone_numbers.updated": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.routing_headers_set": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "webhook_subscription.routing_headers_cleared": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "team_member.added": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "team_member.signed_in": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
  "team_member.signed_out": { ignored: CHAT_SDK_HAS_NO_PRIMITIVE },
};

/** Every event this adapter acts on. */
export function handledWebhookEvents(): LinqWebhookEventType[] {
  return (
    Object.entries(WEBHOOK_EVENT_COVERAGE) as [LinqWebhookEventType, WebhookEventDisposition][]
  )
    .filter(([, disposition]) => disposition === "handled")
    .map(([event]) => event);
}
