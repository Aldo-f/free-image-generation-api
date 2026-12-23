import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const KEY = "test-key";

function makeEnv(aiRun = async () => ({})) {
    const calls = [];
    return {
        API_KEY: KEY,
        calls,
        AI: {
            run: async (model, input) => {
                calls.push({ model, input });
                return aiRun(model, input);
            },
        },
    };
}

async function call(env, path, { method = "GET", body, auth = true } = {}) {
    const res = await worker.fetch(
        new Request("https://worker.test" + path, {
            method,
            headers: {
                ...(auth ? { Authorization: `Bearer ${KEY}` } : {}),
                "Content-Type": "application/json",
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        }),
        env,
    );
    return res;
}

const PNG_1PX = "data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

test("rejects unauthenticated requests", async () => {
    const res = await call(makeEnv(), "/v1/models", { auth: false });
    assert.equal(res.status, 401);
});

test("GET /v1/models lists the image model", async () => {
    const res = await call(makeEnv(), "/v1/models");
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.ok(j.data.some((m) => m.id === "@cf/black-forest-labs/flux-1-schnell"));
});

test("POST /v1/images/generations returns b64_json for stream model", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const env = makeEnv(async () => jpeg);
    const res = await call(env, "/v1/images/generations", {
        method: "POST",
        body: { prompt: "a cat" },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(typeof j.data[0].b64_json, "string");
    assert.equal(Buffer.from(j.data[0].b64_json, "base64")[0], 0xff);
});

test("root aliases normalize to /v1 paths", async () => {
    const env = makeEnv(async () => ({ response: "hi" }));
    const res = await call(env, "/chat/completions", {
        method: "POST",
        body: { messages: [{ role: "user", content: "hi" }] },
    });
    assert.equal(res.status, 200);
});

test("POST /v1/images/edits sends multipart to FLUX.2 klein by default", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const res = await call(env, "/v1/images/edits", {
        method: "POST",
        body: { prompt: "cartoonify", image: "aGVsbG8=" },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data[0].b64_json, "Zm9v");
    assert.equal(env.calls[0].model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.match(env.calls[0].input.multipart.contentType, /^multipart\/form-data/);
    assert.ok(env.calls[0].input.multipart.body instanceof ReadableStream);
});

test("POST /v1/images/edits accepts multipart image upload", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const form = new FormData();
    form.append("prompt", "cartoonify");
    form.append("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), "a.jpg");
    const res = await worker.fetch(new Request("https://worker.test/v1/images/edits", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}` },
        body: form,
    }), env);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data[0].b64_json, "Zm9v");
});

test("POST /v1/images/edits requires an image", async () => {
    const res = await call(makeEnv(), "/v1/images/edits", {
        method: "POST",
        body: { prompt: "x" },
    });
    assert.equal(res.status, 400);
});

test("GET /v1/models includes chat, vision and embedding models", async () => {
    const res = await call(makeEnv(), "/v1/models");
    const j = await res.json();
    const ids = j.data.map((m) => m.id);
    for (const expected of [
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        "@cf/meta/llama-3.2-11b-vision-instruct",
        "@cf/baai/bge-base-en-v1.5",
    ]) {
        assert.ok(ids.includes(expected), `missing ${expected}: ${ids.join(",")}`);
    }
    assert.equal(new Set(ids).size, ids.length); // no duplicate canonical ids
});

test("GET /v1/models/{id} resolves aliases and 404s unknown", async () => {
    const env = makeEnv();
    const ok = await call(env, "/v1/models/llama-3.3-70b");
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).id, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    const urlEncoded = await call(env, "/v1/models/@cf%2Fbaai%2Fbge-base-en-v1.5");
    assert.equal(urlEncoded.status, 200);
    const missing = await call(env, "/v1/models/gpt-4o");
    assert.equal(missing.status, 404);
});

test("POST /v1/chat/completions returns OpenAI chat shape", async () => {
    const env = makeEnv(async () => ({
        response: "Hello!",
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    }));
    const res = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: { messages: [{ role: "user", content: "hi" }] },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.object, "chat.completion");
    assert.equal(j.choices[0].message.role, "assistant");
    assert.equal(j.choices[0].message.content, "Hello!");
    assert.equal(j.usage.total_tokens, 5);
    assert.equal(env.calls[0].model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
});

test("chat completions validates messages and model type", async () => {
    const env = makeEnv(async () => ({ response: "x" }));
    const noMessages = await call(env, "/v1/chat/completions", { method: "POST", body: {} });
    assert.equal(noMessages.status, 400);
    const wrongType = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: { model: "@cf/black-forest-labs/flux-1-schnell", messages: [{ role: "user", content: "hi" }] },
    });
    assert.equal(wrongType.status, 400);
});

test("chat completions supports SSE streaming", async () => {
    const upstream = new ReadableStream({
        start(c) {
            const enc = new TextEncoder();
            c.enqueue(enc.encode('data: {"response":"Hel"}\n\n'));
            c.enqueue(enc.encode('data: {"response":"lo"}\n\n'));
            c.enqueue(enc.encode("data: [DONE]\n\n"));
            c.close();
        },
    });
    const env = makeEnv(async () => upstream);
    const res = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: { messages: [{ role: "user", content: "hi" }], stream: true },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type"), /text\/event-stream/);
    const text = await res.text();
    assert.ok(text.includes('"Hel"') && text.includes('"lo"'), text);
    assert.ok(text.trimEnd().endsWith("data: [DONE]"), text);
});

test("vision model receives multimodal messages unchanged", async () => {
    const env = makeEnv(async () => ({ response: "It is white." }));
    const res = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: {
            model: "@cf/meta/llama-3.2-11b-vision-instruct",
            messages: [{
                role: "user",
                content: [
                    { type: "text", text: "What color is this?" },
                    { type: "image_url", image_url: { url: PNG_1PX } },
                ],
            }],
        },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.choices[0].message.content, "It is white.");
    assert.equal(env.calls[0].model, "@cf/meta/llama-3.2-11b-vision-instruct");
    assert.equal(env.calls[0].input.messages[0].content[1].image_url.url, PNG_1PX);
});

test("explicit vision model llama-4-scout keeps messages input", async () => {
    const env = makeEnv(async () => ({ response: "A white square." }));
    const res = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: {
            model: "llama-4-scout",
            messages: [{
                role: "user",
                content: [
                    { type: "text", text: "Describe this." },
                    { type: "image_url", image_url: { url: PNG_1PX } },
                ],
            }],
        },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).choices[0].message.content, "A white square.");
    const input = env.calls[0].input;
    assert.equal(env.calls[0].model, "@cf/meta/llama-4-scout-17b-16e-instruct");
    assert.equal(input.messages[0].content[0].text, "Describe this.");
    assert.equal(input.messages[0].content[1].image_url.url, PNG_1PX);
});

test("POST /v1/embeddings returns vector list for string and array input", async () => {
    const env = makeEnv(async () => ({ shape: [2, 3], data: [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]] }));
    const one = await call(env, "/v1/embeddings", { method: "POST", body: { input: "hello" } });
    assert.equal(one.status, 200);
    const j1 = await one.json();
    assert.equal(j1.data[0].object, "embedding");
    assert.deepEqual(j1.data[0].embedding, [0.1, 0.2, 0.3]);
    assert.equal(j1.data[0].index, 0);
    const many = await call(env, "/v1/embeddings", { method: "POST", body: { input: ["a", "b"] } });
    const j2 = await many.json();
    assert.equal(j2.data.length, 2);
    assert.equal(j2.data[1].index, 1);
    assert.deepEqual(env.calls[0].input, { text: ["hello"] });
    const bad = await call(env, "/v1/embeddings", { method: "POST", body: {} });
    assert.equal(bad.status, 400);
});

test("POST /v1/completions maps prompt to chat and returns text choice", async () => {
    const env = makeEnv(async () => ({ response: "Once upon a time", usage: { prompt_tokens: 1, completion_tokens: 4, total_tokens: 5 } }));
    const res = await call(env, "/v1/completions", {
        method: "POST",
        body: { prompt: "Write a story about" },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.object, "text_completion");
    assert.equal(j.choices[0].text, "Once upon a time");
    assert.deepEqual(env.calls[0].input.messages, [{ role: "user", content: "Write a story about" }]);
});

test("GET / advertises all endpoints", async () => {
    const res = await call(makeEnv(), "/");
    const j = await res.json();
    for (const k of ["models", "images_generations", "chat_completions", "completions", "embeddings"]) {
        assert.ok(j.endpoints[k], `missing endpoint key ${k}`);
    }
});

test("legacy POST / returns JPEG bytes", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const env = makeEnv(async () => jpeg);
    const res = await call(env, "/", { method: "POST", body: { prompt: "a cat" } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type"), /image\/jpeg/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.equal(bytes[0], 0xff);
});

test("images generations supports response_format url and n clamp", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const env = makeEnv(async () => jpeg);
    const res = await call(env, "/v1/images/generations", {
        method: "POST",
        body: { prompt: "a cat", n: 99, response_format: "url" },
    });
    const j = await res.json();
    assert.equal(j.data.length, 4); // clamped to max 4
    assert.ok(j.data[0].url.startsWith("data:image/jpeg;base64,"));
});

test("POST /v1/audio/transcriptions returns {text}", async () => {
    const env = makeEnv(async () => ({ text: "hello world" }));
    const fd = new FormData();
    fd.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/wav" }), "a.wav");
    const res = await worker.fetch(new Request("https://worker.test/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}` },
        body: fd,
    }), env);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).text, "hello world");
    assert.ok(Array.isArray(env.calls[0].input.audio));
    assert.deepEqual(env.calls[0].input.audio, [1, 2, 3]);
});

test("POST /v1/audio/speech returns audio bytes", async () => {
    const audio = new Uint8Array([0x49, 0x44, 0x33]).buffer; // "ID3"
    const env = makeEnv(async () => audio);
    const res = await call(env, "/v1/audio/speech", {
        method: "POST",
        body: { input: "Hello world", voice: "alloy" },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type"), /audio/);
    assert.equal((new Uint8Array(await res.arrayBuffer()))[0], 0x49);
    assert.equal(env.calls[0].input.text, "Hello world");
    assert.equal(env.calls[0].model, "@cf/deepgram/aura-2-en");
});

async function formText(call) {
    return await new Response(call.input.multipart.body).text();
}

test("POST /v1/images/edits accepts JSON images array (multi-reference)", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const res = await call(env, "/v1/images/edits", {
        method: "POST",
        body: { prompt: "place the subject of image 0 next to the subject of image 1", images: ["aGVsbG8=", "data:image/jpeg;base64,aGVsbG8="] },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data[0].b64_json, "Zm9v");
    const text = await formText(env.calls[0]);
    assert.match(text, /name="input_image_0"/);
    assert.match(text, /name="input_image_1"/);
});

test("POST /v1/images/edits accepts repeated multipart image files", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const form = new FormData();
    form.append("prompt", "combine image 0 and image 1");
    form.append("image", new Blob([new Uint8Array([1])], { type: "image/jpeg" }), "a.jpg");
    form.append("image", new Blob([new Uint8Array([2])], { type: "image/jpeg" }), "b.jpg");
    const res = await worker.fetch(new Request("https://worker.test/v1/images/edits", {
        method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form,
    }), env);
    assert.equal(res.status, 200);
    const text = await formText(env.calls[0]);
    assert.match(text, /name="input_image_0"/);
    assert.match(text, /name="input_image_1"/);
});

test("POST /v1/images/edits rejects more than 4 images", async () => {
    const res = await call(makeEnv(), "/v1/images/edits", {
        method: "POST",
        body: { prompt: "x", images: ["QQ==", "QQ==", "QQ==", "QQ==", "QQ=="] },
    });
    assert.equal(res.status, 400);
});

test("POST /v1/images/edits honours n (clamped to 4)", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const res = await call(env, "/v1/images/edits", {
        method: "POST",
        body: { prompt: "x", image: "aGVsbG8=", n: 2 },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data.length, 2);
    assert.equal(env.calls.length, 2);
});

test("POST /v1/images/edits rejects mask", async () => {
    const res = await call(makeEnv(), "/v1/images/edits", {
        method: "POST",
        body: { prompt: "x", image: "aGVsbG8=", mask: "aGVsbG8=" },
    });
    assert.equal(res.status, 400);
});

test("POST /v1/images/variations works without prompt (default prompt)", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const res = await call(env, "/v1/images/variations", {
        method: "POST",
        body: { image: "aGVsbG8=" },
    });
    assert.equal(res.status, 200);
    const text = await formText(env.calls[0]);
    assert.match(text, /variation/i);
    assert.equal(env.calls[0].model, "@cf/black-forest-labs/flux-2-klein-4b");
});

test("POST /v1/images/generations routes FLUX.2 models through multipart", async () => {
    const env = makeEnv(async () => ({ image: "Zm9v" }));
    const res = await call(env, "/v1/images/generations", {
        method: "POST",
        body: { model: "flux-2-klein", prompt: "a red sports car", size: "1024x1792" },
    });
    assert.equal(res.status, 200);
    assert.equal(env.calls[0].model, "@cf/black-forest-labs/flux-2-klein-4b");
    const text = await formText(env.calls[0]);
    assert.match(text, /a red sports car/);
    assert.match(text, /name="width"/);
    assert.match(text, /1792/);
    assert.doesNotMatch(text, /input_image_0/);
});

test("POST /v1/images/generations defaults to flux-1-schnell, prompt-only input (flux-1 rejects width/height)", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const env = makeEnv(async () => jpeg);
    const res = await call(env, "/v1/images/generations", {
        method: "POST",
        body: { prompt: "a cat", size: "512x768" },
    });
    assert.equal(res.status, 200);
    assert.equal(env.calls[0].model, "@cf/black-forest-labs/flux-1-schnell");
    assert.deepEqual(env.calls[0].input, { prompt: "a cat" });
});

test("POST /v1/images/generations rejects non-image models", async () => {
    const res = await call(makeEnv(), "/v1/images/generations", {
        method: "POST",
        body: { model: "llama-3.3-70b", prompt: "a cat" },
    });
    assert.equal(res.status, 400);
});

test("error bodies include a param field", async () => {
    const res = await call(makeEnv(), "/v1/images/generations", { method: "POST", body: {} });
    const body = await res.json();
    assert.ok("param" in body.error);
    assert.equal(body.error.type, "invalid_request_error");
});

test("POST /v1/chat/completions accepts max_completion_tokens", async () => {
    const env = makeEnv(async () => ({ response: "hi" }));
    const res = await call(env, "/v1/chat/completions", {
        method: "POST",
        body: { messages: [{ role: "user", content: "hi" }], max_completion_tokens: 16 },
    });
    assert.equal(res.status, 200);
    assert.equal(env.calls[0].input.max_tokens, 16);
});

test("POST /v1/embeddings accepts encoding_format float, rejects base64", async () => {
    const env = makeEnv(async () => ({ shape: [1, 2], data: [[0.1, 0.2]] }));
    const res = await call(env, "/v1/embeddings", {
        method: "POST",
        body: { input: "hello", encoding_format: "float" },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).object, "list");
    const bad = await call(env, "/v1/embeddings", {
        method: "POST",
        body: { input: "hello", encoding_format: "base64" },
    });
    assert.equal(bad.status, 400);
});

test("POST /v1/audio/transcriptions forwards language to Whisper", async () => {
    const env = makeEnv(async () => ({ text: "hallo" }));
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array([1])], { type: "audio/mpeg" }), "a.mp3");
    form.append("language", "nl");
    const res = await worker.fetch(new Request("https://worker.test/v1/audio/transcriptions", {
        method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form,
    }), env);
    assert.equal(res.status, 200);
    assert.equal(env.calls[0].input.language, "nl");
});

test("POST /v1/audio/transcriptions supports response_format text, rejects srt", async () => {
    const env = makeEnv(async () => ({ text: "hello world" }));
    const mk = (fmt) => {
        const fd = new FormData();
        fd.append("file", new Blob([new Uint8Array([1])], { type: "audio/wav" }), "a.wav");
        if (fmt) fd.append("response_format", fmt);
        return worker.fetch(new Request("https://worker.test/v1/audio/transcriptions", {
            method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: fd,
        }), env);
    };
    const txt = await mk("text");
    assert.equal(txt.status, 200);
    assert.match(txt.headers.get("Content-Type"), /text\/plain/);
    assert.equal(await txt.text(), "hello world");
    assert.equal((await mk("srt")).status, 400);
});


test("public landing, health and agent prompt need no auth", async () => {
  const env2 = { API_KEY: "s3cr3t-value", AI: { run: async () => ({}) } };
  const h = await worker.fetch(new Request("https://elf.example/health"), env2);
  assert.equal(h.status, 200); assert.equal((await h.json()).ok, true);
  const pr = await worker.fetch(new Request("https://elf.example/prompt.md"), env2);
  assert.equal(pr.status, 200); const txt = await pr.text();
  assert.match(txt, /agent setup/); assert.match(txt, /elf\.example\/v1/); assert.doesNotMatch(txt, /s3cr3t-value/);
  const home = await worker.fetch(new Request("https://elf.example/", { headers: { Accept: "text/html" } }), env2);
  assert.match(home.headers.get("content-type"), /text\/html/);
  assert.match(await home.text(), /Copy agent prompt/);
  const api = await worker.fetch(new Request("https://elf.example/v1/models"), env2);
  assert.equal(api.status, 401);
});
