# ✨ Free AI Image Generation API ⚡

<div align="center">

![GitHub stars](https://img.shields.io/github/stars/saurav-z/free-image-generation-api?style=social)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers-orange.svg)
![AI](https://img.shields.io/badge/AI-Flux%20Schnell-purple.svg)

**🚀 Deploy your own free AI image generation API in minutes!**

</div>

This project lets you deploy your own **free AI image generation API** using Cloudflare Workers AI. Generate images from text prompts with the default model `@cf/black-forest-labs/flux-1-schnell`. 🎨 It also exposes OpenAI-compatible **chat completions (text + vision, with streaming)**, **embeddings**, legacy **completions**, and **audio** (transcription + speech) endpoints, all backed by Workers AI models listed in `/v1/models`.

> ⚠️ The previous default `@cf/stabilityai/stable-diffusion-xl-base-1.0` was deprecated by Cloudflare (2026-11-20) and now returns error 5028 — use the FLUX model above, or another currently available text-to-image model from the Workers AI catalog.

## ✨ Features
- 🆓 Runs within the Cloudflare Workers AI free-tier quota (neuron-based — see [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))
- ⚡ Fast image generation from text prompts
- 🛠️ Easy to deploy - no coding experience required
- 🔒 Secure with API key authentication
- 🔌 **OpenAI-compatible** `/v1/models`, `/v1/images/generations`, `/v1/images/edits` (**up to 4 reference images**), `/v1/images/variations`, `/v1/chat/completions` (text + vision, SSE streaming), `/v1/completions`, `/v1/embeddings`, `/v1/audio/transcriptions` and `/v1/audio/speech` endpoints, plus the original raw endpoint

---

## 🚀 How It Works
- 📤 You deploy a Cloudflare Worker using the provided `worker.js` file
- 🌐 The Worker exposes an OpenAI-compatible API (`/v1/...`) and a legacy raw endpoint (`POST /`)
- 🔐 You authenticate using your own API key (`Authorization: Bearer <API_KEY>` or `x-api-key: <API_KEY>`)
- 🤖 The Worker calls Cloudflare Workers AI models from the `MODELS` registry at the top of `worker.js` — FLUX returns `{image: "<base64 JPEG>"}`; the worker decodes that for you

---

## 📋 Setup Instructions

### 1. 🌟 Get a Cloudflare Account
- Sign up at [Cloudflare](https://dash.cloudflare.com/sign-up) if you don't have one

### 2. ⚡ Create a New Worker
- Go to the [Cloudflare Workers dashboard](https://dash.cloudflare.com/workers)
- Click **"Create application"** 🎯
- Choose **"Create Worker"** 
- Give it a name like `free-image-generation-api` 📝
- Click **"Deploy"** to create a Hello World worker 🚀

### 3. 🔧 Replace the Worker Code
- In the worker editor, replace the default Hello World code with the `worker.js` code from this repo 📄
- Click **"Save and Deploy"** ✅

### 4. 🔑 Set Up the API Key Secret
- In your worker dashboard, go to **"Settings"** > **"Variables"** ⚙️
- Under **"Variables"**, click **"Add variable"** ➕
- Name: `API_KEY` 🏷️
- Type: **Secret** 🔒
- Value: a strong secret key of your choice (this is what clients send as the Bearer token)
- Click **"Save and Deploy"** 💾

### 5. 🤖 Enable Workers AI
- In the Cloudflare dashboard, go to **"Workers & Pages"** > **"AI"** 🧠
- Enable Workers AI for your account (free tier is enough) 🆓

### 6. 🔗 Add AI Binding to Your Worker
- Go back to your worker's dashboard
- Click on **"Settings"** > **"Bindings"** ⚙️
- Click **"Add binding"** ➕
- Variable name: `AI` 🏷️
- Type: **Workers AI** 🤖
- Click **"Save and Deploy"** ✅

> ⚠️ **Important:** Without this AI binding, your worker won't be able to access Cloudflare's AI models!

### 7. 🌐 Get Your Worker URL
- Your worker will be available at: `https://<your-worker-name>.<your-subdomain>.workers.dev` 🔗
- You can find the exact URL in your worker's dashboard 📍

---

## 🎯 API Endpoints

Base URL (for OpenAI-compatible clients): `https://<your-worker-name>.<your-subdomain>.workers.dev/v1`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/v1/models` | List available models |
| `GET` | `/v1/models/{id}` | Get one model by id or alias (e.g. `@cf/black-forest-labs/flux-1-schnell`, `flux-1-schnell`, `llama-3.3-70b`, `llama-4-scout`, `llama-3.2-vision`, `bge-base-en-v1.5`) |
| `POST` | `/v1/images/generations` | Generate images. Body: `{prompt, model?, n?, size?, seed?, response_format?}` → `{created, data:[{b64_json}]}` (or `{url}` data-URI when `response_format:"url"`). FLUX.2 models (`flux-2-klein-4b`, `flux-2-klein-9b`, `flux-2-dev`) route through the FLUX.2 multipart path even for text-to-image; `size` is `"WxH"` (clamped 256–1920) |
| `POST` | `/v1/images/edits` | Image-to-image / editing with **up to 4 reference images** (FLUX.2, default `@cf/black-forest-labs/flux-2-klein-4b`). JSON body `{prompt, images: [<base64 or data URI>…], image?, model?, n?, size?, seed?, steps?, guidance?}` or multipart form-data with repeated `image` file fields (or `input_image_0`…`input_image_3`), `prompt`, `model?`, … → `{created, data:[{b64_json}]}`. Reference images are passed to the model in order, so likeness/composition carry over; `n` is clamped to 4. `mask` is **not** supported (returns 400) |
| `POST` | `/v1/images/variations` | Like edits, but creates a variation of one image. Multipart `image` file OR JSON body `{image}`/`{images:[…]}` required; `prompt` optional (defaults to a "create a variation" prompt if omitted); `n`, `size`, `seed` accepted |
| `POST` | `/v1/chat/completions` | Chat (text + vision). Body: `{model?, messages, temperature?, max_tokens?, stream?}` → OpenAI `chat.completion` (or SSE `chat.completion.chunk`s ending in `data: [DONE]` when `stream:true`). Vision: use `image_url` message parts — the default vision model is `llama-4-scout` (`@cf/meta/llama-4-scout-17b-16e-instruct`). `llama-3.2-vision` is also listed but Cloudflare requires a one-time license "agree" before it runs |
| `POST` | `/v1/completions` | Legacy text completion. Body: `{prompt, model?}` → `{choices:[{text}]}` |
| `POST` | `/v1/embeddings` | Body: `{input: string\|string[], model?, encoding_format?}` → `{data:[{embedding, index}]}`. Only `encoding_format:"float"` is supported (others return 400) |
| `POST` | `/v1/audio/transcriptions` | Multipart `file` upload → `{text}` (Whisper). `response_format:"text"` returns plain text; `srt`/`vtt` return 400. Optional `language` is forwarded to Whisper |
| `POST` | `/v1/audio/speech` | Body: `{input, voice?, language?}` → audio bytes (`audio/mpeg` or `audio/wav`, TTS) |
| `POST` | `/` | Legacy: `{prompt}` → raw `image/jpeg` bytes |

All routes require `Authorization: Bearer <API_KEY>` (or `x-api-key`). Trailing slashes and root aliases (`/models`, `/images/generations`, `/chat/completions`, `/embeddings`, …) are tolerated, and CORS is enabled (`Access-Control-Allow-Origin: *`) — keep the key server-side in real apps.

---

## 💻 Usage

### OpenAI-compatible (recommended)
```bash
# List models
curl https://<your-worker-name>.<your-subdomain>.workers.dev/v1/models \
  -H "Authorization: Bearer your-secret-api-key"

# Generate an image (returns base64 in JSON)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations \
  -H "Authorization: Bearer your-secret-api-key" \
  -H "Content-Type: application/json" \
  -d '{"model":"@cf/black-forest-labs/flux-1-schnell","prompt":"A cute robot cooking breakfast","n":1,"response_format":"b64_json"}'

# Edit an existing image (image-to-image, FLUX.2) — multipart upload
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -F prompt="Turn this photo into a flat vector cartoon avatar portrait, same person, solid teal background" \
  -F image=@photo.jpg
# …or JSON with a base64/data-URI image: {"prompt":"...","image":"data:image/jpeg;base64,..."}

# Multi-image edit (up to 4 references) — multipart, repeated image fields
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -F prompt="place the subject of image 0 next to the subject of image 1, cartoon style, no text" \
  -F image=@a.jpg -F image=@b.jpg

# Multi-image edit — JSON images array (base64 or data URI, max 4)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"combine these into one scene","images":["<base64_a>","data:image/jpeg;base64,<base64_b>"]}'

# Variation of an image (prompt optional)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/variations \
  -H "Authorization: Bearer ***" \
  -F image=@photo.jpg

# FLUX.2 text-to-image generation via /v1/images/generations
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{"model":"flux-2-klein","prompt":"A cute robot cooking breakfast","size":"1024x1024"}'

# Chat completion (text)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Say hello in one word"}]}'

# Chat completion with streaming (SSE)
curl -N -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Count to three"}],"stream":true}'

# Vision chat completion (image_url data URI)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"model":"llama-4-scout","messages":[{"role":"user","content":[{"type":"text","text":"What color is this image?"},{"type":"image_url","image_url":{"url":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII="}}]}]}'

# Embeddings
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/embeddings \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"input":"hello"}'

# Speech (text-to-speech)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/audio/speech \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"input":"Hello world"}' --output speech.mp3

# Transcription (speech-to-text)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/audio/transcriptions \
  -H "Authorization: Bearer your-s...-key" \
  -F file=@audio.wav
```

### Legacy raw endpoint
```bash
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev \
  -H "Authorization: Bearer your-secret-api-key" \
  -H "Content-Type: application/json" \
  -d '{"prompt": "A cute robot cooking breakfast"}' \
  --output image.jpg
```

### 🌐 JavaScript Example (OpenAI-compatible)
```js
const res = await fetch("https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations", {
  method: "POST",
  headers: {
    "Authorization": "Bearer your-secret-api-key",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ model: "@cf/black-forest-labs/flux-1-schnell", prompt: "A futuristic city in the clouds" }),
});
const data = await res.json();
const img = document.createElement("img");
img.src = "data:image/jpeg;base64," + data.data[0].b64_json;
document.body.appendChild(img);
```

---

## 🚫 Unsupported / differences

These OpenAI features are **not** implemented (silently ignoring some extra fields is fine, but don't rely on them):

- ❌ `POST /v1/moderations` — not implemented. Llama Guard on Workers AI returns an unstructured text verdict (e.g. `"unsafe\nS1"`), not the category labels/scores the OpenAI shape requires, so it isn't faked.
- ❌ Chat `tools` / `tool_calls` / `n` / `logprobs`, and `response_format:"json_object"` — not supported (unknown fields are ignored).
- ❌ Embeddings `dimensions` (bge vectors are a fixed 768) and `encoding_format:"base64"` (returns 400; only `"float"` works).
- ❌ Transcription `response_format:"srt"` / `"vtt"` (returns 400), audio translations endpoint.
- ❌ Edits `mask` parameter (returns 400 instead of being silently ignored).
- ❌ Hosted image URLs — there's no R2/KV storage; `response_format:"url"` returns data URIs (`data:image/jpeg;base64,…`), as before.
- ❌ Files / Batches / Fine-tuning / Assistants APIs — out of scope.

**Limits & notes:**

- 🎚️ Max **4 reference images** per edits call; reference images ≤512×512 are recommended (larger may slow or fail).
- 🔢 `n` is clamped to **4** on image endpoints; `size` is clamped to 256–1920 per side.
- 🐢 **FLUX.2 is slow** (multipart image-edit path, tens of seconds is normal) and burns free-tier neurons faster than FLUX.1 Schnell.
- 🗣️ Speech `voice` values are ignored — the TTS voice is fixed by the selected Aura model/language; pass `language` (or a different `model`) instead.
- ⚠️ Pending live verification: the Whisper `language` parameter is implemented but not yet verified against the live Worker. (FLUX.1 Schnell rejects `width`/`height`, so `size` is ignored for flux-1 generations — prompt-only input; FLUX.2 honors `size`.)

---

## 📝 Notes
- 🆓 **Free Tier:** Workers AI free-tier quota is neuron-based and depends on the model — see [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/). Chat/vision models consume neurons faster than FLUX, so the free quota may exhaust sooner.
- 🎨 **Models:** Model ids and short aliases live in the `MODELS` registry at the top of `worker.js`; aliases (e.g. `flux-1-schnell`, `llama-3.3-70b`) resolve in `/v1/models/{id}` and in request `model` fields. Both base64-returning models (FLUX) and stream-returning models are handled.
- 🔒 **Security:** Keep your API key secret and call the API server-side; rotate it if needed. This repo contains no keys — the deployed worker's `API_KEY` lives only as a Cloudflare secret (and locally in your own private `.env`, never committed).

---

## 📄 License
MIT License ⭐

---

<div align="center">

**⭐ Star this repo if it helped you! ⭐**

</div>
