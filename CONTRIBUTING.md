# Разработка и проверка

Работайте в отдельной копии проекта. Для расширения не нужны зависимости, сборщик JavaScript или удалённые скрипты. Откройте extension в режиме разработчика Chrome и после изменений перезагрузите расширение и вкладку панели.

## Структура

- extension/worker.js открывает панель. app.js связывает вкладки и редакторы. Разметка и оформление расположены в index.html и style.css.
- extract.js содержит автономную функцию для chrome.scripting. Внутри неё не должно быть импортов, чтения скрытых данных или сетевых запросов.
- history.js обрабатывает историю. memory.js отвечает за категории, приветствия и дубликаты. cards.js формирует V2 и World Info.
- binary.js и files.js собирают и проверяют PNG, формируют ZIP и материалы. Время ZIP фиксировано для воспроизводимости.
- profiles.js, providers.js, api.js, analysis.js и store.js отвечают за профили, преобразования запросов, лимиты и хранилища.

## Локальная сборка

В корне исходников выполните в Node.js 24:

~~~sh
npm test
npm run pack
~~~

В Windows PowerShell используйте npm.cmd при ограничении локальных сценариев. Можно вызвать node pack.mjs напрямую. Скрипт проверяет версии, синтаксис модулей, известные признаки секретов, запускает модульные тесты, создаёт два ZIP и файл SHA-256 в releases. Любые новые файлы перечислите явно в pack.mjs. Проверяйте состав вручную, включая скриншоты. Автоматическая проверка не заменяет просмотр.

## Браузер и SillyTavern

Пример PowerShell из корня проекта. Путь EXPORT_TEST_DIR должен указывать на новую папку с синтетическими данными. Установку инструментов выполняйте отдельно от кода расширения.

~~~powershell
$env:EXPORT_TEST_DIR = Join-Path $PWD 'build/export-tests'
New-Item -ItemType Directory -Force $env:EXPORT_TEST_DIR
npm.cmd install --prefix $env:EXPORT_TEST_DIR playwright@1.66.1
& "$env:EXPORT_TEST_DIR/node_modules/.bin/playwright.cmd" install chromium
node tests/browser.mjs
node tests/releases.mjs
~~~

Браузерный сценарий создаёт тестовую копию расширения с доступом к серверу на 127.0.0.1. Запросы HTTPS перехватываются в тестовом контексте. Никогда не распространяйте эту копию. Сценарий releases.mjs проверяет нетронутый ZIP и дополнительно старые стадии, если они находятся в releases. Скриншоты ui.png, memory.png, analysis.png и profiles.png создаются в тестовой папке. Проверьте их перед обновлением screenshots.

Для интеграции распакуйте официальный тег [1.19.1](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) в подкаталог local-st/SillyTavern-1.19.1 тестовой папки. В этом каталоге установите зависимости через npm ci --omit=dev --ignore-scripts. При необходимости повторите для 1.19.0. После браузерного сценария из корня проекта выполните:

~~~powershell
$env:ST_VERSION = '1.19.1'
node tests/tavern.mjs
$env:ST_VERSION = '1.19.0'
node tests/tavern.mjs
~~~

Тест создаёт fixture.yaml, временные карточки и историю в тестовой установке. Он запускает локальный сервер, проверяет обратное чтение и останавливает дочерний процесс. Не используйте рабочую установку, ссылки на неё или реальные данные. Инструменты Playwright, Chromium и SillyTavern не входят в дистрибутив и сохраняют собственные лицензии.

## Изменения

Добавьте тест к каждому изменению формата, сериализации или адаптера. Следите за сохранением атрибуции, макросов, порядка сообщений, доступностью переноса без ИИ и явной отправкой данных. Не используйте рабочие ключи, сетевые записи реальных сессий или чужие иллюстрации. Пишите тесты API на локальных заглушках. При обновлении версии синхронизируйте manifest.json, package.json, проверку архивов, документацию и журнал изменений.

## Справка по адаптерам

- [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create), [OpenRouter](https://openrouter.ai/docs/api/reference/parameters), [DeepSeek](https://api-docs.deepseek.com/guides/thinking_mode), [xAI](https://docs.x.ai/developers/model-capabilities/text/reasoning).
- [Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Anthropic effort](https://platform.claude.com/docs/en/build-with-claude/effort).
- [Ollama](https://docs.ollama.com/api/openai-compatibility), [LM Studio](https://lmstudio.ai/docs/developer/openai-compat).
