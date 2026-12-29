// A person texts the line, and the bot from the README answers through the packed adapter.
// Usage: pnpm e2e, or after e2e/install.mjs has set up a folder: node --test e2e/e2e.mjs
//   E2E_BOT           that folder
//   LINQ_TEST_URL     a test Linq that has the calls fake-linq.mjs has, instead of the fake itself,
//   LINQ_TEST_KEY     its API key and
//   LINQ_TEST_LINE    its phone number
//   LINQ_TEST_WEBHOOK the address where it can reach the port PORT here
//   LINQ_TEST_PEOPLE  the only numbers that can text the line, with commas; otherwise the test makes them up
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { startFakeLinq } from "./fake-linq.mjs";

const { LINQ_TEST_URL, LINQ_TEST_KEY, LINQ_TEST_LINE, LINQ_TEST_WEBHOOK, PORT = 0 } = process.env;
const numbers = process.env.LINQ_TEST_PEOPLE?.split(",");
const folder = path.resolve(process.env.E2E_BOT ?? path.join(import.meta.dirname, ".bot"));
const linq = LINQ_TEST_URL
  ? { url: LINQ_TEST_URL, key: LINQ_TEST_KEY, line: LINQ_TEST_LINE }
  : await startFakeLinq();

let bot;
let output = "";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(what, check, seconds = 30) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (bot?.exitCode) throw new Error("the bot crashed\n" + output.slice(-3000));
    if (Date.now() > deadline)
      throw new Error(`timed out waiting for ${what}\n${output.slice(-3000)}`);
    await sleep(100);
  }
}

// ---- Between the bot and Linq, to see each call and to lose an answer
const calls = [];
const webhooks = [];
let lost;
let botPort;
const between = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const headers = { ...req.headers };
  for (const name of ["host", "connection", "content-length"]) delete headers[name];
  const toBot = req.url.startsWith("/webhooks/");
  const url = (toBot ? `http://127.0.0.1:${botPort}` : linq.url) + req.url;
  const sent = { method: req.method, headers, body: body.length ? body : undefined };
  if (toBot) webhooks.push({ url, ...sent, text: String(body) });
  const response = await fetch(url, { ...sent, signal: AbortSignal.timeout(60_000) }).catch(
    () => new Response(null, { status: 502 }),
  );
  const answer = Buffer.from(await response.arrayBuffer());
  if (!toBot)
    calls.push({ method: req.method, url: req.url, status: response.status, body: String(body) });
  if (!toBot && lost && req.method === "POST" && body.includes(lost)) {
    lost = undefined;
    return req.socket.destroy();
  }
  const type = response.headers.get("content-type");
  res.writeHead(response.status, type ? { "content-type": type } : {}).end(answer);
});
await once(between.listen(PORT, "127.0.0.1"), "listening");
const here = "http://127.0.0.1:" + between.address().port;

async function call(url, body, method = body ? "POST" : "GET") {
  const response = await fetch(linq.url + url, {
    method,
    signal: AbortSignal.timeout(120_000), // over real iMessage, people wait between texts
    headers: { authorization: "Bearer " + linq.key, "content-type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  assert.ok(response.ok, `${url}: ${response.status} ${text}`);
  return text && JSON.parse(text);
}
// The events that the README says to subscribe to.
const { id: subscription, signing_secret } = await call("/v3/webhook-subscriptions", {
  target_url: (LINQ_TEST_WEBHOOK ?? here) + "/webhooks/linq",
  subscribed_events: ["message.received", "reaction.added", "reaction.removed"],
  phone_numbers: [linq.line],
});

// ---- The bot
async function startBot(file) {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  botPort = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  bot = spawn(process.execPath, ["serve.mjs", file], {
    cwd: folder,
    env: {
      PATH: process.env.PATH,
      PORT: botPort,
      LINQ_API_KEY: linq.key,
      LINQ_WEBHOOK_SECRET: signing_secret,
      LINQ_API_V3_BASE_URL: here,
    },
  });
  for (const stream of [bot.stdout, bot.stderr]) stream.on("data", (data) => (output += data));
  const up = () =>
    fetch(`http://127.0.0.1:${botPort}`).then(
      () => true,
      () => false,
    );
  await waitFor("the bot to start", up);
}
async function stopBot() {
  if (!bot || bot.exitCode !== null || bot.signalCode) return;
  bot.kill("SIGKILL");
  await once(bot, "exit");
}
after(async () => {
  await stopBot();
  await call("/v3/webhook-subscriptions/" + subscription, undefined, "DELETE");
  between.close();
  between.closeAllConnections();
  linq.close?.();
});

// ---- The people
const run = randomBytes(3).readUIntBE(0, 3);
let people = 0;
let marks = 0;
const person = () =>
  numbers ? numbers[people++ % numbers.length] : "+1202555" + (1000 + ((run + people++) % 9000));
const mark = () => `MARK-${run}-${marks++}`;
const send = (message) => call("/phone/send", message);
const received = async (marker) =>
  (await call("/phone/received")).messages.filter(({ text }) => text.includes(marker));
const reply = (marker) =>
  waitFor("an answer to " + marker, async () => (await received(marker))[0]);
/** The one answer to a message. Waits a little, in case a second one follows. */
async function onlyReply(marker) {
  await reply(marker);
  await sleep(2000);
  const answers = await received(marker);
  assert.equal(answers.length, 1, `${answers.length} answers to ${marker}`);
  return answers[0];
}

describe("the README's bot", () => {
  before(() => startBot("readme-bot.ts"));

  it("answers a text once, and the next one too", async () => {
    const from = person();
    const [first, second] = [mark(), mark()];
    await send({ from, text: first });
    const answer = await onlyReply(first);
    assert.equal(answer.text, "you said: " + first);
    assert.ok(answer.to.includes(from));
    await send({ from, text: second });
    assert.equal((await onlyReply(second)).chat, answer.chat);
  });

  it("answers once when Linq delivers a webhook twice", async () => {
    const marker = mark();
    await send({ from: person(), text: marker });
    await reply(marker);
    const { url, headers, text } = webhooks.find((webhook) => webhook.text.includes(marker));
    assert.ok((await fetch(url, { method: "POST", headers, body: text })).ok);
    await onlyReply(marker);
  });

  it("answers a thumbs up, but not taking it back", async () => {
    const from = person();
    const marker = mark();
    await send({ from, text: marker });
    const { id, chat } = await reply(marker);
    const thanks = async () =>
      (await received("tapback")).filter((message) => message.chat === chat).length;
    const before = await thanks();
    await call("/phone/react", { from, id, type: "like" });
    await waitFor("thanks for the thumbs up", async () => (await thanks()) > before);
    await call("/phone/react", { from, id, type: "like", remove: true });
    await waitFor("the webhook", () =>
      webhooks.some(({ text }) => JSON.parse(text).event_type === "reaction.removed"),
    );
    await sleep(2000);
    assert.equal(await thanks(), before + 1);
  });

  it("refuses a webhook that Linq didn't sign", async () => {
    const marker = mark();
    await send({ from: person(), text: marker });
    await reply(marker);
    const { url, headers, text } = webhooks.find((webhook) => webhook.text.includes(marker));
    const changed = mark();
    const body = text.replaceAll(marker, changed);
    assert.equal((await fetch(url, { method: "POST", headers, body })).status, 401);
    await sleep(1000);
    assert.deepEqual(await received(changed), []);
  });

  it("sends an answer once when Linq's response is lost", async () => {
    const marker = mark();
    lost = marker;
    await send({ from: person(), text: marker });
    await onlyReply(marker);
    const attempts = calls.filter(
      ({ url, body }) => url.endsWith("/messages") && body.includes(marker),
    );
    assert.equal(attempts.length, 2);
  });

  it("answers a text that was sent while the bot was down", async () => {
    const marker = mark();
    await stopBot();
    await send({ from: person(), text: marker });
    await waitFor("a delivery that fails", () =>
      webhooks.some(({ text }) => text.includes(marker)),
    );
    await startBot("readme-bot.ts");
    await onlyReply(marker);
  });
});

async function hashOf(url) {
  const response = await fetch(url);
  assert.ok(response.ok, `${url}: ${response.status}`);
  return createHash("sha256")
    .update(Buffer.from(await response.arrayBuffer()))
    .digest("hex");
}

describe("photos, reactions and groups", () => {
  before(async () => {
    await stopBot();
    await startBot("echo-bot.mjs");
  });

  it("marks a photo as read, shows typing, reacts and sends it back unchanged", async () => {
    const from = person();
    const marker = mark();
    const { id, sha256 } = await send({ from, text: marker, photo: true });
    const answer = await onlyReply(marker);
    const webhook = webhooks.find(({ text }) => text.includes(marker));
    const { chat, parts: received } = JSON.parse(webhook.text).data;
    const arrived = await hashOf(received[1].url);
    if (sha256) assert.equal(arrived, sha256);
    assert.ok(answer.text.includes(arrived), "the bot got another photo: " + answer.text);
    assert.equal(answer.photos, 1);
    for (const extra of ["read", "typing"]) {
      const made = calls.find(({ url }) => url === `/v3/chats/${chat.id}/${extra}`);
      assert.ok(made?.status < 300, `the ${extra} call: ${made?.status}`);
    }
    const { reactions } = await call("/phone/received");
    assert.ok(
      reactions.some((reaction) => reaction.id === id && reaction.type === "love"),
      "the person didn't get a heart",
    );
    // What Linq has for the message that the bot sent.
    const sentCall = calls.find(
      ({ url, body }) => url.endsWith("/messages") && body.includes(marker),
    );
    const { parts } = JSON.parse(sentCall.body).message;
    assert.deepEqual(
      parts.map(({ type }) => type),
      ["text", "media"],
    );
    const upload = await call("/v3/attachments/" + parts[1].attachment_id);
    assert.equal(await hashOf(upload.download_url), arrived);
  });

  it("hears of a heart, and of taking it back", async () => {
    const from = person();
    const marker = mark();
    await send({ from, text: marker });
    const { id, chat } = await reply(marker);
    const says = (text) =>
      waitFor(`"${text}"`, async () =>
        (await received(text)).find((message) => message.chat === chat),
      );
    await call("/phone/react", { from, id, type: "love" });
    await says("added love");
    await call("/phone/react", { from, id, type: "love", remove: true });
    await says("took back love");
  });

  const noGroup = numbers?.length < 2 && "a group needs two people";
  it("answers in the group that a text came from", { skip: noGroup }, async () => {
    const group = { name: "group" + run, people: [person(), person()] };
    const marker = mark();
    await send({ from: group.people[0], text: marker, group });
    const answer = await onlyReply(marker);
    assert.ok(answer.text.startsWith("to the group: "), "the bot took it for a direct message");
    for (const member of group.people) assert.ok(answer.to.includes(member));
  });
});
