# JanitorAI to SillyTavern — character card, chat and lorebook exporter

**Perekhod** · Chrome extension · MIT · v1.1.0 (beta)

[Русский](README.md) · [Development](CONTRIBUTING.md) · [Security](SECURITY.md) · [Verification](TESTS.md)

Perekhod 1.1.0 is a local Chrome Manifest V3 extension with a Russian interface. It transfers visible character information and your own chat history to SillyTavern. Card editing, greetings, chat, lore and export work without a model or API key. It does not retrieve hidden definitions.

**[Download the Chrome extension v1.1.0 (ZIP)](downloads/Janitor-to-SillyTavern-1.1.0.zip)** · [SHA-256](downloads/SHA256SUMS.txt)

Transfer JanitorAI bots and your own conversations to SillyTavern with Character Card V2 PNG/JSON, native JSONL chat import, alternative greetings and World Info lorebooks. Export available information without AI, or optionally adapt public materials using remote and local LLM APIs.

**Beta status:** v1.0.0 was validated by the user on the live services. v1.1.0 was tested against local SillyTavern 1.19.0 and 1.19.1 servers, local JanitorAI fixtures and mocked API responses. Live authorized JanitorAI pages and real provider responses still need testing in this release. See [TESTS.md](TESTS.md).

![Fictional character](screenshots/ui.png)

## Install or upgrade

1. Extract Janitor-to-SillyTavern-1.1.0.zip to a permanent folder. With the source archive, use the extension subfolder.
2. Open chrome://extensions in Chrome 120 or newer. Enable developer mode, click Load unpacked and select the directory containing manifest.json.
3. Open a JanitorAI character page and click the extension icon.

For an unpacked 1.0.0 upgrade, save a backup of your project and previous extension folder. Close the dashboard, replace the files at the same path and reload the extension in Chrome. Removing it or loading a different directory can lose access to local storage. Previous settings migrate to a profile. Session credentials may need to be entered again. Changed prompts use a new cache namespace.

## Transfer

Choose the source tab and collect the card. Check the author, original URL and greetings. Expand any missed sections or transfer selected text. Choose original, first available character reply, AI or custom greetings. The first nonempty item is primary. Other greetings become alternatives.

Collect only a chat you have permission to access. You can also import JSON, JSONL or speaker-labelled TXT. Check the first and last message and all roles. Unknown or system roles prevent native chat export. Select, edit and preview lore entries. Add trigger words or mark an entry as constant. Review the approximate context cost.

Download and unzip the project. In SillyTavern:

1. Import character.png in character management. Alternatively import character.json without a portrait.
2. If the book is embedded, skip standalone World Info import. Otherwise import lorebook.json and attach it to the character.
3. Open the character and import **tavern-chat.jsonl** through chat management. **source-chat.json is an archive only.** Importing it as a chat can produce empty messages.

The ZIP also contains a short guide, source fields, links and optional assets, analysis and memory. Attachment metadata is preserved. Displaying remote images is opt-in and may contact external servers. Downloaded images are not automatically installed in SillyTavern. Failed images retain their URLs. A missing portrait uses a placeholder.

![Memory editor](screenshots/memory.png)

## Optional AI profiles

Choose Rout.my, OpenRouter, OpenAI, DeepSeek, xAI, Google Gemini, Anthropic, Ollama, LM Studio or a custom OpenAI-compatible endpoint. Use a base URL without a method, credentials or query. Use HTTPS except for localhost or 127.0.0.1. Local and custom profiles can run without a key. Start the server separately. Pick a catalog entry or type a model ID. Model parameters vary by endpoint. Leave reasoning at its default unless your model supports the requested level.

![Local profile](screenshots/profiles.png)

Economy uses the bio, first two greetings and first six messages. Standard processes available definitions and chat in chunks. Deep uses smaller chunks and emphasizes world, motives, relationships and narrative continuity. Set suitable output, context, token and request limits. Changing mode does not increase limits. Review facts, inferences and missing information. Apply selected fields, greetings and lore explicitly. AI adaptations are marked in creator notes.

Estimate before sending. Each run, including a manual continuation, has its own budget. Progress measures input coverage. Completed chunks are cached locally. Cancelled or failed calls are never automatically retried and may still incur charges. Reported usage takes priority. Otherwise the UI shows a conservative reserve. Dollar estimates require rates or provider cost data. Billing and quota multipliers can differ. The app does not enforce provider-side spending limits.

![Analysis using a mock](screenshots/analysis.png)

## Privacy and license

Drafts and checkpoints stay in local IndexedDB. Transfer to a model requires confirmation. Session storage is the default for keys. Optional persistent Chrome storage is not an encrypted vault. Clear the project and remove profile keys separately. Never publish personal exports or secrets. Only use content you have permission to transfer.

Original code is [MIT licensed](LICENSE). No external runtime libraries are bundled. Third-party testing tools, services and user materials retain their own licenses. This independent project is not affiliated with any provider.
