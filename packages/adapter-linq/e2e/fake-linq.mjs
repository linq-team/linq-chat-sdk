// A small fake of Linq, so that the end-to-end test needs no account and no phone. It answers the API
// calls the adapter makes, signs webhooks like Linq does, and plays the people who text the line:
//   POST /phone/send      { from, text, photo?, group? }  → { id, sha256? }  a person sends a message
//   POST /phone/react     { from, id, type, remove? }     a person reacts to a message the bot sent,
//                                                         or takes the reaction back
//   GET  /phone/received  → { messages: [{ id, chat, to, text, photos }], reactions: [{ id, type }] }
// `sha256` is of the photo, and is left out when the photo can change on the way, as it does in iMessage.
// `id` is the phone's own id of a message, `chat` names the chat it is in, and `photos` is a number.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Webhook } from "standardwebhooks";

const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Starts the fake and returns { url, key, line, close }. */
export async function startFakeLinq() {
  const key = randomUUID();
  const line = "+15555550101";
  const chats = []; // { id, name, people, group }
  const messages = []; // every message in either direction
  const files = new Map(); // attachment id → { type, name, data }
  const reactions = [];
  const subscriptions = [];
  const handle = (address, isMe = false) => ({
    id: randomUUID(),
    handle: address,
    service: "iMessage",
    joined_at: new Date().toISOString(),
    is_me: isMe,
  });
  const find = (list, wanted) => {
    const found = list.find(({ id }) => id === wanted);
    if (!found) throw new Refused(404, "There is no " + wanted);
    return found;
  };
  const chatOf = (people, group) => {
    const name = group ?? people[0];
    let chat = chats.find((existing) => existing.name === name);
    if (!chat) chats.push((chat = { id: randomUUID(), name, people, group: Boolean(group) }));
    return chat;
  };

  async function deliver(type, data) {
    for (const { target_url, subscribed_events, secret } of subscriptions) {
      if (!subscribed_events.includes(type)) continue;
      const id = randomUUID();
      const event = {
        api_version: "v3",
        webhook_version: "2026-02-03",
        event_type: type,
        event_id: id,
        created_at: new Date().toISOString(),
        data,
      };
      const body = JSON.stringify(event);
      // Like Linq, try again when the bot doesn't answer or fails.
      for (let attempt = 0; attempt < 30; attempt++) {
        const at = new Date();
        const headers = {
          "content-type": "application/json",
          "webhook-id": id,
          "webhook-timestamp": String(Math.floor(at / 1000)),
          "webhook-signature": new Webhook(secret).sign(id, at, body),
        };
        const status = await fetch(target_url, { method: "POST", headers, body }).then(
          (response) => response.status,
          () => 503,
        );
        if (status < 500) break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }

  const partsOut = (parts) =>
    parts.map((part) => {
      if (part.type !== "media") return { type: part.type, value: part.value, reactions: null };
      const { name, type, data } = files.get(part.attachment_id);
      return {
        type: "media",
        id: part.attachment_id,
        url: `${url}/files/${part.attachment_id}`,
        filename: name,
        mime_type: type,
        size_bytes: data.length,
      };
    });
  function send(chat, { parts, idempotency_key }) {
    const sent = messages.find((message) => idempotency_key && message.key === idempotency_key);
    if (sent) return sent;
    const message = { id: randomUUID(), phoneId: randomUUID(), key: idempotency_key, chat, parts };
    messages.push(message);
    return message;
  }
  const messageOut = ({ id, parts }) => ({
    id,
    parts: partsOut(parts),
    created_at: new Date().toISOString(),
    sent_at: null,
    is_read: false,
    delivery_status: "queued",
    from_handle: handle(line, true),
  });

  const routes = {
    "POST /phone/send": ({ body }) => {
      const chat = chatOf(body.group ? body.group.people : [body.from], body.group?.name);
      const parts = body.text ? [{ type: "text", value: body.text }] : [];
      if (body.photo) {
        const id = randomUUID();
        files.set(id, { type: "image/png", name: "photo.png", data: photo });
        parts.push({ type: "media", attachment_id: id });
      }
      const message = { id: randomUUID(), phoneId: randomUUID(), chat, parts, from: body.from };
      messages.push(message);
      void deliver("message.received", {
        id: message.id,
        chat: { id: chat.id, is_group: chat.group, owner_handle: handle(line, true) },
        direction: "inbound",
        sender_handle: handle(body.from),
        parts: partsOut(parts),
        sent_at: new Date().toISOString(),
        delivered_at: null,
        read_at: null,
        effect: null,
        reply_to: null,
        idempotency_key: null,
        preferred_service: null,
        service: "iMessage",
      });
      return { id: message.phoneId, ...(body.photo && { sha256: sha256(photo) }) };
    },
    "POST /phone/react": ({ body }) => {
      const message = messages.find(({ phoneId }) => phoneId === body.id);
      void deliver(body.remove ? "reaction.removed" : "reaction.added", {
        chat_id: message.chat.id,
        message_id: message.id,
        part_index: 0,
        reaction_type: body.type,
        custom_emoji: null,
        from: body.from,
        from_handle: handle(body.from),
        is_from_me: false,
        service: "iMessage",
        reacted_at: new Date().toISOString(),
      });
      return {};
    },
    "GET /phone/received": () => ({
      messages: messages
        .filter(({ from }) => !from)
        .map(({ phoneId, chat, parts }) => ({
          id: phoneId,
          chat: chat.name,
          to: chat.people,
          text: parts.map(({ value }) => value ?? "").join(""),
          photos: parts.filter(({ type }) => type === "media").length,
        })),
      reactions,
    }),
    "POST /v3/webhook-subscriptions": ({ body }) => {
      const secret = "whsec_" + randomBytes(32).toString("base64");
      subscriptions.push({ ...body, secret });
      return { id: randomUUID(), ...body, is_active: true, signing_secret: secret };
    },
    "DELETE /v3/webhook-subscriptions/([^/]+)": () => undefined,
    "POST /v3/chats": ({ body }) => {
      const chat = chatOf(body.to);
      const message = messageOut(send(chat, body.message));
      return { chat: { id: chat.id, is_group: false, message } };
    },
    "POST /v3/chats/([^/]+)/messages": ({ id, body }) => ({
      chat_id: id,
      message: messageOut(send(find(chats, id), body.message)),
    }),
    "POST /v3/chats/([^/]+)/(typing|read)": ({ id }) => void find(chats, id),
    "GET /v3/messages/([^/]+)": ({ id }) => {
      const message = find(messages, id);
      return { ...messageOut(message), chat_id: message.chat.id, is_from_me: !message.from };
    },
    "POST /v3/messages/([^/]+)/reactions": ({ id, body }) => {
      const { phoneId } = find(messages, id);
      const { operation, type } = body;
      if (operation === "add") reactions.push({ id: phoneId, type });
      else if (operation === "remove")
        reactions.splice(0, Infinity, ...reactions.filter((r) => r.id !== phoneId));
      else throw new Refused(400, "operation must be add or remove");
      return { status: "accepted", message: "Reaction is being sent" };
    },
    "GET /v3/attachments/([^/]+)": ({ id }) => ({ id, download_url: `${url}/files/${id}` }),
    "POST /v3/attachments": ({ body }) => {
      const id = randomUUID();
      const required = { "content-type": body.content_type, "x-upload-check": randomUUID() };
      files.set(id, {
        type: body.content_type,
        name: body.filename,
        size: body.size_bytes,
        required,
      });
      return {
        attachment_id: id,
        upload_url: `${url}/files/${id}`,
        download_url: `${url}/files/${id}`,
        http_method: "PUT",
        required_headers: required,
        expires_at: new Date(Date.now() + 900_000).toISOString(),
      };
    },
  };

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const { pathname } = new URL(req.url, url);
    const json = (status, value) =>
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (pathname.startsWith("/files/")) {
      const file = files.get(pathname.slice("/files/".length));
      if (!file) return res.writeHead(404).end();
      // The address itself is the permission. The API key must not go to the file storage.
      if (req.headers.authorization) return res.writeHead(400).end();
      if (req.method === "PUT") {
        // It is signed for these headers and this size.
        const asRequired = ([name, value]) => req.headers[name] === value;
        if (!Object.entries(file.required).every(asRequired) || raw.length !== file.size)
          return res.writeHead(403).end();
        file.data = raw;
      }
      return res
        .writeHead(200, { "content-type": file.type })
        .end(req.method === "GET" && file.data);
    }
    if (pathname.startsWith("/v3/") && req.headers.authorization !== "Bearer " + key)
      return json(401, { error: { status: 401, message: "Unauthorized" } });
    for (const [route, answer] of Object.entries(routes)) {
      const match = new RegExp(`^${route}$`).exec(`${req.method} ${pathname}`);
      if (!match) continue;
      try {
        const result = answer({ id: match[1], body: raw.length ? JSON.parse(raw) : {} });
        return result ? json(200, result) : res.writeHead(204).end();
      } catch (error) {
        const { status = 400, message } = error;
        return json(status, { error: { status, message } });
      }
    }
    json(404, { error: { status: 404, message: `The fake has no ${req.method} ${pathname}` } });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  return {
    url,
    key,
    line,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
