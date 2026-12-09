// Free image generation API (Cloudflare Workers AI)
//
// Routes:
//   POST /                          legacy: {prompt} -> JPEG bytes
//   GET  /v1/models                 OpenAI-compatible model list
//   GET  /v1/models/{id}            single model (id or alias)
//   POST /v1/images/generations     OpenAI-compatible: {prompt, model?, n?, response_format?}
//                                   -> {created, data:[{b64_json}]} (or {url: data-uri} if response_format="url")
//   POST /v1/images/edits           image-to-image (FLUX.2, up to 4 reference images):
//                                   JSON {prompt, image:<base64|data-uri>, images?:[<base64|data-uri>...], model?, n?, size?, seed?}
//                                   or multipart form-data {prompt, image:<file> (repeatable), input_image_0..3, model?} -> {created, data:[{b64_json}]}
//   POST /v1/images/variations      alias of edits with a default prompt when none is given
//   POST /v1/chat/completions       {model?, messages, stream?, temperature?, max_tokens?, ...}
//                                   -> chat.completion / SSE chunks (text + vision via image_url parts)
//   POST /v1/completions            legacy {prompt, model?} -> {choices:[{text}]}
//   POST /v1/embeddings             {input, model?} -> {data:[{embedding, index}]}
//   POST /v1/audio/transcriptions   multipart file -> {text}            (Whisper)
//   POST /v1/audio/speech           {input, language?} -> audio bytes   (TTS)
//
// Auth: Authorization: Bearer <API_KEY>  (or x-api-key: <API_KEY>)

const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const IMAGE_EDIT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b"; // image-to-image / editing (multipart via binding)
const IMAGE_EDIT_9B_MODEL = "@cf/black-forest-labs/flux-2-klein-9b";
const FLUX2_DEV_MODEL = "@cf/black-forest-labs/flux-2-dev";
const CHAT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const LLAMA32_VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct"; // license-gated until 'agree' is submitted once
const EMBED_MODEL = "@cf/baai/bge-base-en-v1.5";
const WHISPER_MODEL = "@cf/openai/whisper";
const TTS_MODEL = "@cf/deepgram/aura-2-en"; // MeloTTS deprecated 2026-11-20 (error 5028)
const TTS_ES_MODEL = "@cf/deepgram/aura-2-es";

// OpenAI-facing id/alias -> Workers AI model + capability type
const MODELS = {
    [IMAGE_MODEL]: { id: IMAGE_MODEL, type: "image" },
    "flux-1-schnell": { id: IMAGE_MODEL, type: "image" },
    [IMAGE_EDIT_MODEL]: { id: IMAGE_EDIT_MODEL, type: "image-edit" },
    "flux-2-klein": { id: IMAGE_EDIT_MODEL, type: "image-edit" },
    [IMAGE_EDIT_9B_MODEL]: { id: IMAGE_EDIT_9B_MODEL, type: "image-edit" },
    "flux-2-klein-9b": { id: IMAGE_EDIT_9B_MODEL, type: "image-edit" },
    [FLUX2_DEV_MODEL]: { id: FLUX2_DEV_MODEL, type: "image-edit" },
    "flux-2-dev": { id: FLUX2_DEV_MODEL, type: "image-edit" },
    [CHAT_MODEL]: { id: CHAT_MODEL, type: "chat" },
    "llama-3.3-70b": { id: CHAT_MODEL, type: "chat" },
    [VISION_MODEL]: { id: VISION_MODEL, type: "vision" },
    "llama-4-scout": { id: VISION_MODEL, type: "vision" },
    [LLAMA32_VISION_MODEL]: { id: LLAMA32_VISION_MODEL, type: "vision" },
    "llama-3.2-vision": { id: LLAMA32_VISION_MODEL, type: "vision" },
    [EMBED_MODEL]: { id: EMBED_MODEL, type: "embedding" },
    "bge-base-en-v1.5": { id: EMBED_MODEL, type: "embedding" },
    [WHISPER_MODEL]: { id: WHISPER_MODEL, type: "audio-stt" },
    [TTS_MODEL]: { id: TTS_MODEL, type: "audio-tts" },
    "aura-2-en": { id: TTS_MODEL, type: "audio-tts" },
    [TTS_ES_MODEL]: { id: TTS_ES_MODEL, type: "audio-tts" },
};

function resolveModel(id, fallback) {
    return (id && MODELS[id]) || fallback || null;
}

function publicModels() {
    const seen = new Set();
    const out = [];
    for (const m of Object.values(MODELS)) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        out.push({ id: m.id, object: "model", created: 0, owned_by: "cloudflare-workers-ai" });
    }
    return out;
}

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key",
};

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        // Normalize path: tolerate trailing slash, doubled /v1/v1, and root-level aliases
        // (some OpenAI-compatible clients/backends append /models or /v1/models to varying base URLs)
        let path = url.pathname;
        if (path.length > 1) path = path.replace(/\/+$/, "");
        path = path.replace(/^\/v1\/v1(\/|$)/, "/v1$1");
        if (path === "/models") path = "/v1/models";
        if (path.startsWith("/models/")) path = "/v1/models/" + path.slice("/models/".length);
        if (path === "/images/generations") path = "/v1/images/generations";
        if (path === "/images/edits") path = "/v1/images/edits";
        if (path === "/images/variations") path = "/v1/images/variations";
        if (path === "/chat/completions") path = "/v1/chat/completions";
        if (path === "/embeddings") path = "/v1/embeddings";
        if (path === "/completions") path = "/v1/completions";
        if (path === "/audio/transcriptions") path = "/v1/audio/transcriptions";
        if (path === "/audio/speech") path = "/v1/audio/speech";
        url.pathname = path;

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: CORS });
        }

        if (!env.API_KEY) {
            return jsonError("Server API_KEY is not configured", 500);
        }

        const auth = request.headers.get("Authorization") || "";
        const apiKeyHeader = request.headers.get("x-api-key") || "";
        if (auth !== `Bearer ${env.API_KEY}` && apiKeyHeader !== env.API_KEY) {
            return jsonError("Unauthorized", 401);
        }

        try {
            if (request.method === "GET" && url.pathname === "/v1/models") {
                return json({
                    object: "list",
                    data: publicModels().map((m) => ({ ...m, created: Math.floor(Date.now() / 1000) })),
                });
            }

            const modelMatch = url.pathname.match(/^\/v1\/models\/(.+)$/);
            if (request.method === "GET" && modelMatch) {
                const id = decodeURIComponent(modelMatch[1]);
                const meta = resolveModel(id);
                if (meta) {
                    return json({ id: meta.id, object: "model", created: Math.floor(Date.now() / 1000), owned_by: "cloudflare-workers-ai" });
                }
                return jsonError(`Model not found: ${id}`, 404);
            }

            if (request.method === "POST" && url.pathname === "/v1/images/generations") {
                const body = await request.json().catch(() => ({}));
                const prompt = body.prompt;
                if (typeof prompt !== "string" || !prompt.trim()) {
                    return jsonError("Prompt is required", 400);
                }
                const meta = resolveModel(body.model, MODELS[IMAGE_MODEL]);
                if (!meta || (meta.type !== "image" && meta.type !== "image-edit")) {
                    return jsonError(`Model not found: ${body.model}`, 400);
                }
                const n = Math.min(4, Math.max(1, parseInt(body.n, 10) || 1));
                const { width, height } = parseSize(body.size);
                const data = [];
                for (let i = 0; i < n; i++) {
                    const img = meta.type === "image-edit"
                        ? await editImage(env, meta.id, prompt, [], { width, height, steps: body.steps, guidance: body.guidance, seed: body.seed })
                        : await generateImage(env, prompt, { width, height, seed: body.seed });
                    data.push(body.response_format === "url"
                        ? { url: `data:image/jpeg;base64,${img.base64}` }
                        : { b64_json: img.base64 });
                }
                return json({ created: Math.floor(Date.now() / 1000), data });
            }

            if (request.method === "POST" && (url.pathname === "/v1/images/edits" || url.pathname === "/v1/images/variations")) {
                let prompt, modelId, responseFormat, size, seed, steps, guidance, nRaw;
                let images = []; // [{bytes, type}] — 1..4 reference images
                const ctype = request.headers.get("content-type") || "";
                if (ctype.includes("multipart/form-data")) {
                    const form = await request.formData().catch(() => null);
                    if (!form) return jsonError("Invalid multipart form-data", 400);
                    prompt = form.get("prompt");
                    modelId = form.get("model");
                    responseFormat = form.get("response_format");
                    size = form.get("size"); seed = form.get("seed");
                    steps = form.get("steps"); guidance = form.get("guidance"); nRaw = form.get("n");
                    if (form.has("mask")) return jsonError("mask is not supported by FLUX.2 edits", 400);
                    const indexed = [];
                    for (let i = 0; i < 4; i++) {
                        const f = form.get(`input_image_${i}`);
                        if (f && typeof f.arrayBuffer === "function") indexed.push(f);
                    }
                    const files = indexed.length ? indexed : form.getAll("image").filter((f) => typeof f.arrayBuffer === "function");
                    for (const f of files) {
                        images.push({ bytes: new Uint8Array(await f.arrayBuffer()), type: f.type || "image/jpeg" });
                    }
                } else {
                    const body = await request.json().catch(() => ({}));
                    prompt = body.prompt; modelId = body.model; responseFormat = body.response_format;
                    size = body.size; seed = body.seed; steps = body.steps; guidance = body.guidance; nRaw = body.n;
                    if (body.mask) return jsonError("mask is not supported by FLUX.2 edits", 400);
                    const raws = Array.isArray(body.images) ? body.images : (body.image ? [body.image] : []);
                    for (const raw of raws) {
                        if (typeof raw !== "string" || !raw) return jsonError("images must be base64 strings or data URIs", 400);
                        const m = raw.match(/^data:([^;,]+);base64,/);
                        const b64 = (m ? raw.slice(m[0].length) : raw).replace(/\s/g, "");
                        try {
                            images.push({ bytes: Uint8Array.from(atob(b64), (c) => c.codePointAt(0)), type: m ? m[1] : "image/jpeg" });
                        } catch {
                            return jsonError("image is not valid base64", 400);
                        }
                    }
                }
                if (url.pathname === "/v1/images/variations" && (typeof prompt !== "string" || !prompt.trim())) {
                    prompt = "Create a variation of this image: keep the same subject and composition, change the background and minor details";
                }
                if (typeof prompt !== "string" || !prompt.trim()) {
                    return jsonError("Prompt is required", 400);
                }
                if (images.length === 0) {
                    return jsonError("At least one image is required (JSON {image} or {images:[...]}, or multipart fields 'image'/'input_image_N')", 400);
                }
                if (images.length > 4) {
                    return jsonError("At most 4 reference images are supported", 400);
                }
                const meta = resolveModel(modelId, MODELS[IMAGE_EDIT_MODEL]);
                if (!meta || meta.type !== "image-edit") {
                    return jsonError(`Model not found: ${modelId}`, 400);
                }
                const n = Math.min(4, Math.max(1, parseInt(nRaw, 10) || 1));
                const { width, height } = parseSize(size);
                const data = [];
                for (let i = 0; i < n; i++) {
                    const img = await editImage(env, meta.id, prompt, images, { width, height, steps, guidance, seed });
                    data.push(responseFormat === "url"
                        ? { url: `data:image/jpeg;base64,${img.base64}` }
                        : { b64_json: img.base64 });
                }
                return json({ created: Math.floor(Date.now() / 1000), data });
            }

            if (request.method === "POST" && url.pathname === "/v1/chat/completions") {
                const body = await request.json().catch(() => ({}));
                if (!Array.isArray(body.messages) || body.messages.length === 0) {
                    return jsonError("messages is required and must be a non-empty array", 400);
                }
                const meta = resolveModel(body.model, MODELS[CHAT_MODEL]);
                if (!meta || (meta.type !== "chat" && meta.type !== "vision" && meta.type !== "vision-llava")) {
                    return jsonError(`Model not found: ${body.model}`, 400);
                }
                const r = await runChat(env, meta, body.messages, body);
                return r instanceof Response ? r : chatCompletionJson(r);
            }

            if (request.method === "POST" && url.pathname === "/v1/embeddings") {
                const body = await request.json().catch(() => ({}));
                const meta = resolveModel(body.model, MODELS[EMBED_MODEL]);
                if (!meta || meta.type !== "embedding") {
                    return jsonError(`Model not found: ${body.model}`, 400);
                }
                const inputs = Array.isArray(body.input) ? body.input : [body.input];
                if (inputs.length === 0 || inputs.some((t) => typeof t !== "string" || !t)) {
                    return jsonError("input is required (string or array of strings)", 400);
                }
                if (body.encoding_format && body.encoding_format !== "float") {
                    return jsonError(`Unsupported encoding_format: ${body.encoding_format}`, 400);
                }
                const result = await env.AI.run(meta.id, { text: inputs });
                return json({
                    object: "list",
                    data: result.data.map((embedding, index) => ({ object: "embedding", embedding, index })),
                    model: meta.id,
                    usage: { prompt_tokens: 0, total_tokens: 0 },
                });
            }

            if (request.method === "POST" && url.pathname === "/v1/completions") {
                const body = await request.json().catch(() => ({}));
                const prompt = Array.isArray(body.prompt) ? body.prompt.join("\n") : body.prompt;
                if (typeof prompt !== "string" || !prompt.trim()) {
                    return jsonError("prompt is required", 400);
                }
                const meta = resolveModel(body.model, MODELS[CHAT_MODEL]);
                if (!meta || meta.type !== "chat") {
                    return jsonError(`Model not found: ${body.model}`, 400);
                }
                const r = await runChat(env, meta, [{ role: "user", content: prompt }], { ...body, stream: false });
                return json({
                    id: r.id, object: "text_completion", created: r.created, model: r.modelId,
                    choices: [{ index: 0, text: r.text, finish_reason: "stop" }],
                    usage: r.usage,
                });
            }

            if (request.method === "POST" && url.pathname === "/v1/audio/transcriptions") {
                const form = await request.formData().catch(() => null);
                const file = form?.get("file");
                if (!file) return jsonError("file upload is required (multipart/form-data)", 400);
                const fmt = form.get("response_format");
                if (fmt === "srt" || fmt === "vtt") return jsonError(`Unsupported response_format: ${fmt}`, 400);
                const audio = await file.arrayBuffer();
                // Workers AI Whisper expects a byte array, not an ArrayBuffer (schema error 5006 otherwise)
                const whisperInput = { audio: Array.from(new Uint8Array(audio)) };
                const language = form.get("language");
                if (language) whisperInput.language = String(language);
                const result = await env.AI.run(WHISPER_MODEL, whisperInput);
                const text = result?.text ?? result?.transcription ?? "";
                if (fmt === "text") return new Response(text, { headers: { "Content-Type": "text/plain", ...CORS } });
                return json({ text });
            }

            if (request.method === "POST" && url.pathname === "/v1/audio/speech") {
                const body = await request.json().catch(() => ({}));
                if (typeof body.input !== "string" || !body.input.trim()) {
                    return jsonError("input is required", 400);
                }
                const ttsMeta = body.model ? resolveModel(body.model, null) : null;
                const ttsId = ttsMeta && ttsMeta.type === "audio-tts" ? ttsMeta.id
                    : (String(body.language || "en").startsWith("es") ? TTS_ES_MODEL : TTS_MODEL);
                const stream = await env.AI.run(ttsId, { text: body.input });
                const buf = await new Response(stream).arrayBuffer();
                const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 4)));
                const contentType = head === "RIFF" ? "audio/wav" : "audio/mpeg";
                return new Response(buf, {
                    headers: { "Content-Type": contentType, ...CORS },
                });
            }

            if (request.method === "POST" && url.pathname === "/") {
                const body = await request.json().catch(() => ({}));
                if (!body.prompt) return json({ error: "Prompt is required" }, 400);
                const img = await generateImage(env, body.prompt);
                return new Response(img.bytes, {
                    headers: { "Content-Type": "image/jpeg", ...CORS },
                });
            }

            if (request.method === "GET" && url.pathname === "/") {
                return json({
                    service: "free-image-generation-api",
                    model: IMAGE_MODEL,
                    endpoints: {
                        models: "/v1/models",
                        images_generations: "/v1/images/generations",
                        images_edits: "/v1/images/edits",
                        images_variations: "/v1/images/variations",
                        chat_completions: "/v1/chat/completions",
                        completions: "/v1/completions",
                        embeddings: "/v1/embeddings",
                        audio_transcriptions: "/v1/audio/transcriptions",
                        audio_speech: "/v1/audio/speech",
                    },
                });
            }

            return jsonError("Not found", 404);
        } catch (err) {
            return jsonError(`Request failed: ${err.message}`, err.status ?? 500, err.type ?? null, err.param ?? null);
        }
    },
};

async function imageResultToBytes(result) {
    // Flux models return { image: "<base64 JPEG>" }
    if (result && typeof result.image === "string") {
        const base64 = result.image.replace(/\s/g, "");
        const binaryString = atob(base64);
        const bytes = Uint8Array.from(binaryString, (c) => c.codePointAt(0));
        return { bytes, base64 };
    }

    // Stream/binary-returning models
    const buf = result instanceof ArrayBuffer
        ? result
        : await new Response(result).arrayBuffer();
    const bytes = new Uint8Array(buf);
    return { bytes, base64: toBase64(bytes) };
}

async function generateImage(env, prompt, opts = {}) {
    const input = { prompt };
    if (opts.width) input.width = opts.width;
    if (opts.height) input.height = opts.height;
    const si = parseInt(opts.seed, 10);
    if (Number.isFinite(si)) input.seed = si;
    return imageResultToBytes(await env.AI.run(IMAGE_MODEL, input));
}

// FLUX.2 image-to-image / text-to-image: editing models take multipart input.
// Documented Workers binding shape: { multipart: { body: <stream>, contentType } }
// with reference images as 'input_image_0'..'input_image_3' form fields.
// `images` is [{bytes: Uint8Array, type: string}] (empty array = text-to-image).
async function editImage(env, modelId, prompt, images, opts = {}) {
    const form = new FormData();
    form.append("prompt", prompt);
    images.forEach((im, i) => {
        form.append(`input_image_${i}`, new Blob([im.bytes], { type: im.type || "image/jpeg" }), `image_${i}.jpg`);
    });
    if (opts.width) form.append("width", String(opts.width));
    if (opts.height) form.append("height", String(opts.height));
    const si = parseInt(opts.steps, 10);
    if (Number.isFinite(si)) form.append("steps", String(si));
    const gf = parseFloat(opts.guidance);
    if (Number.isFinite(gf)) form.append("guidance", String(gf));
    const di = parseInt(opts.seed, 10);
    if (Number.isFinite(di)) form.append("seed", String(di));
    const formRequest = new Request("http://dummy", { method: "POST", body: form });
    const input = {
        multipart: {
            body: formRequest.body,
            contentType: formRequest.headers.get("content-type") || "multipart/form-data",
        },
    };
    return imageResultToBytes(await env.AI.run(modelId, input));
}

function parseSize(size) {
    const m = typeof size === "string" && size.match(/^(\d{2,4})x(\d{2,4})$/);
    if (!m) return {};
    const clamp = (v) => Math.min(1920, Math.max(256, parseInt(v, 10)));
    return { width: clamp(m[1]), height: clamp(m[2]) };
}

function normalizeUsage(u) {
    return {
        prompt_tokens: u?.prompt_tokens ?? 0,
        completion_tokens: u?.completion_tokens ?? 0,
        total_tokens: u?.total_tokens ?? ((u?.prompt_tokens ?? 0) + (u?.completion_tokens ?? 0)),
    };
}

// Workers AI text results: chat -> {response}, llava -> {description}
function extractText(result) {
    if (typeof result === "string") return result;
    return result?.response ?? result?.description ?? "";
}

function chatId() {
    return "chatcmpl-" + Array.from(crypto.getRandomValues(new Uint8Array(6)))
        .map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Convert a Workers AI SSE stream (data: {"response":"tok",...}) into OpenAI
// chat.completion.chunk SSE, terminated by `data: [DONE]`.
function toOpenAISSE(upstream, modelId, id, created) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    let buffer = "";
    const tf = new TransformStream({
        transform(chunk, controller) {
            buffer += dec.decode(chunk, { stream: true });
            let idx;
            while ((idx = buffer.indexOf("\n")) >= 0) {
                const line = buffer.slice(0, idx).trim();
                buffer = buffer.slice(idx + 1);
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload || payload === "[DONE]") continue;
                try {
                    const j = JSON.parse(payload);
                    const txt = j.response ?? j.description ?? "";
                    if (!txt) continue;
                    controller.enqueue(enc.encode("data: " + JSON.stringify({
                        id, object: "chat.completion.chunk", created, model: modelId,
                        choices: [{ index: 0, delta: { content: txt }, finish_reason: null }],
                    }) + "\n\n"));
                } catch { /* ignore partial/non-JSON lines */ }
            }
        },
        flush(controller) {
            controller.enqueue(enc.encode("data: " + JSON.stringify({
                id, object: "chat.completion.chunk", created, model: modelId,
                choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            }) + "\n\n"));
            controller.enqueue(enc.encode("data: [DONE]\n\n"));
        },
    });
    return upstream.pipeThrough(tf);
}

// Returns { text, usage, id, created, modelId } for non-streaming, or a Response for streaming.
async function runChat(env, meta, messages, body) {
    const opts = { messages };
    for (const k of ["temperature", "max_tokens", "top_p", "top_k", "repetition_penalty"]) {
        if (body[k] !== undefined && body[k] !== null) opts[k] = body[k];
    }
    const limit = body.max_completion_tokens ?? body.max_tokens;
    if (limit !== undefined && limit !== null) opts.max_tokens = limit;
    if (meta.type === "vision-llava") {
        const { image, prompt } = llavaInput(messages);
        const llavaOpts = { prompt, max_tokens: opts.max_tokens ?? 512 };
        if (image) llavaOpts.image = image;
        return finishChat(env, meta, llavaOpts, body);
    }
    return finishChat(env, meta, opts, body);
}

async function finishChat(env, meta, opts, body) {
    const id = chatId();
    const created = Math.floor(Date.now() / 1000);
    if (body.stream) {
        const upstream = await env.AI.run(meta.id, { ...opts, stream: true });
        return new Response(toOpenAISSE(upstream, meta.id, id, created), {
            headers: { "Content-Type": "text/event-stream", ...CORS },
        });
    }
    const result = await env.AI.run(meta.id, opts);
    return {
        text: extractText(result),
        usage: normalizeUsage(result?.usage),
        id, created, modelId: meta.id,
    };
}

function chatCompletionJson(r) {
    return json({
        id: r.id, object: "chat.completion", created: r.created, model: r.modelId,
        choices: [{ index: 0, message: { role: "assistant", content: r.text }, finish_reason: "stop" }],
        usage: r.usage,
    });
}

// OpenAI multimodal messages -> llava {prompt, image:[byte,...]}
// Takes the text of all parts and the first data-URI image found.
function llavaInput(messages) {
    let prompt = "";
    let image = null;
    for (const m of messages) {
        const parts = Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content ?? "") }];
        for (const p of parts) {
            if (p.type === "text" && p.text) prompt += p.text + " ";
            if (p.type === "image_url" && !image) {
                const url = p.image_url?.url || "";
                const match = url.match(/^data:[^;,]+;base64,(.*)$/s);
                if (match) {
                    const bytes = Uint8Array.from(atob(match[1].replace(/\s/g, "")), (c) => c.codePointAt(0));
                    image = Array.from(bytes);
                }
            }
        }
    }
    return { image, prompt: prompt.trim() };
}

function toBase64(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json", ...CORS },
    });
}

function jsonError(message, status = 400, type = null, param = null) {
    return json({ error: { message, type: type || (status >= 500 ? "server_error" : "invalid_request_error"), param, code: null } }, status);
}
