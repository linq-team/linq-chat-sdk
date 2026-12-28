// Uses the features that the README's quick start doesn't: photos, reactions and groups.
import { createHash } from "node:crypto";
import { createMemoryState } from "@chat-adapter/state-memory";
import { createLinqAdapter } from "@linqapp/chat-sdk-adapter";
import { Chat, emoji } from "chat";

const { LINQ_API_KEY: apiKey, LINQ_WEBHOOK_SECRET: signingSecret } = process.env;
const linq = createLinqAdapter({ apiKey, signingSecret });
const chat = new Chat({ userName: "echo", adapters: { linq }, state: createMemoryState() });

// Sends the photos back, with a hash of what arrived.
chat.onDirectMessage(async (thread, message) => {
  await linq.markRead(thread.id, message.id);
  await thread.startTyping();
  await linq.addReaction(thread.id, message.id, emoji.heart);
  const files = await Promise.all(
    message.attachments.map(async ({ name, mimeType, fetchData }) => ({
      filename: name ?? "photo.png",
      mimeType,
      data: await fetchData(),
    })),
  );
  const hashes = files.map(({ data }) => createHash("sha256").update(data).digest("hex"));
  await thread.post({ markdown: `echo ${message.text.trim()} ${hashes.join(" ")}`, files });
});
chat.onReaction(async ({ added, rawEmoji, thread }) => {
  await thread.post(`${added ? "added" : "took back"} ${rawEmoji}`);
});
chat.onNewMessage(/[\s\S]*/, (thread, message) => thread.post("to the group: " + message.text));

export default (request) => chat.webhooks.linq(request);
