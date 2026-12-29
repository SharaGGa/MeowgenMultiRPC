# MeowgenMultiRPC

**English** · [Русский](README.ru.md) · [Example profiles](examples/profiles.example.json) · [Publishing](docs/PUBLISH.md)

A Vencord plugin for managing Discord Rich Presence cards from one panel. Keep a personal card running, follow VS Code’s existing integration and show a fallback while a game is open. The plugin runs inside desktop Discord without a separate helper process.

> You can save up to **12 profiles per account**. Discord decides which activities other people see. The preview and diagnostics only show local information. The settings panel is in Russian, so this guide includes the exact labels.

## Install on Windows

Use a desktop Discord installation and a custom Vencord build. A standard Vencord installation alone cannot load this source folder. This is an unofficial client modification. Review the code and Discord’s [terms](https://discord.com/terms) before installing.

1. Install [Git for Windows](https://git-scm.com/download/win) and [Node.js 24](https://nodejs.org/en/download). Open Git Bash and install the package manager used by the pinned build.

   ```bash
   npm install --global pnpm@12.29.0
   git --version
   node --version
   pnpm --version
   ```

2. On this repository’s GitHub page, select **Code → Download ZIP** and extract it to a permanent folder. Alternatively, copy **Code → HTTPS** and run `git clone <copied-url> MeowgenMultiRPC` with your actual URL.
3. Fully quit Discord from the system tray. Double-click **Build.cmd** in the extracted folder. It clones [Vencord at 39263b0](https://github.com/Vendicated/Vencord/tree/39263b01c71bc93d0c31dab5df4d28dfc99f29aa), copies the plugin into `src/userplugins`, installs dependencies and builds Vencord.
4. Press **Y** to open the installer and select your Discord installation. If you chose **N**, run `cd Vencord` and then `pnpm inject` from the project folder when ready. Keep the Vencord folder in place.
5. Open **Discord → User Settings → Vencord → Plugins**, enable **MeowgenMultiRPC** and open its gear icon.

### Already building Vencord from source?

Skip Build.cmd. Copy the entire `meowgenMultiRPC` folder to `Vencord/src/userplugins/`. Check that `index.tsx` and `style.css` are directly inside it. From the Vencord source root run the following commands using that checkout’s required pnpm version.

```bash
pnpm install --frozen-lockfile
pnpm build
```

If this checkout is already connected to Discord, restart Discord. Otherwise close Discord and run `pnpm inject`. Other revisions may change internal APIs. See the [Vencord installation guide](https://docs.vencord.dev/installing/).

## Create your first card

Select **Meowgen** or press **+**. Set **Название** to your display name, **Тип** to **Соревнуется** (Competing) and **Когда показывать** to **Вручную** (Manual). Leave Application ID blank for a text-only test. Fill in the two lines, optionally enable **Время с запуска** for elapsed time and press **Запустить**. Save edits with **Сохранить** before switching tabs.

| Mode in the panel | Behaviour |
| --- | --- |
| Вручную | Stays active until stopped. |
| Пока открыта программа | Matches an app name or executable detected by Discord. Use `{app}` in either line. |
| Пока есть активность Discord | Uses a matching activity name or ID as a trigger. Insert `{app}`, `{details}` or `{state}` in either line. |
| Родная активность Discord | Tracks the original integration without publishing a duplicate. Discord controls it. |

Use **Из Discord → Обновить источники** to find sources. Matching ignores case but requires the full name, executable or ID. Check both lines for private project names before sharing them.

**Запустить настроенные** starts the selected profile, linked profiles, profiles with IDs and already active profiles. Start other manual text cards individually. **Остановить** stops one card. **Стоп все** stops plugin cards and tracking, leaving Discord integrations and the VS Code switch alone. Active selections are restored for each account when the plugin starts.

## Meowgen + VS Code + STALZONE

1. Start Meowgen as Competing. Keep the VS Code Rich Presence extension enabled. Stop any duplicate custom cards for the same programs.
2. Turn on **VS Code — «Смотрит», игра — «Играет»**. This experimental option changes the next recognised VS Code Playing event to Watching. Restart VS Code. It does not create an integration on its own.
3. Launch STALZONE and enable game sharing in Discord. Select **Проверить сейчас** and inspect **Диагностика**. If the game is detected but has no activity, select **Настроить резерв STALZONE**, choose **Играет** and press **Запустить**. The fallback stops when a matching original activity appears or the game closes.
4. Ask a friend to check your full profile’s Activity tab. Three local entries do not guarantee three public cards. To undo the type change, turn off the switch and restart VS Code.

## Images and links

For a branded card, open the [Discord Developer Portal](https://discord.com/developers/applications), create or select your app and copy **General Information → Application ID** (17–20 digits). Use a distinct ID for each active custom card that needs one. Never enter a token, public key or client secret in this field.

Upload images under **Rich Presence → Art Assets**, save and copy the exact asset key into **Картинки → Большая** or **Малая**. For an asset called `meowgen`, use `meowgen` instead of `large`. The plugin also accepts numeric asset IDs or HTTPS URLs. Add optional hover text and up to two label/HTTPS URL pairs under **Кнопки**. Image and button display depends on Discord. Asset lookup can contact Discord’s API.

## Import, update and remove

- In **Перенос профилей и удаление**, select [profiles.example.json](examples/profiles.example.json). Import accepts a JSON array of 1–12 objects up to 150,000 bytes. Unchanged inactive starter cards may be removed. Other cards stay within the 12-card total. Review the source names and start the imported cards yourself. Types are 0 Playing, 2 Listening, 3 Watching and 5 Competing.
- To delete a card, press **Удалить карточку** and confirm. Keep at least one profile.
- For an installation made with Build.cmd, quit Discord. Pull the latest release with `git pull --ff-only` from a clean plugin checkout or copy the new plugin folder and Update.cmd beside the existing Vencord folder. Run **Update.cmd**. It backs up both source files under `Vencord/backup-meowgen-…` and rebuilds. Restart Discord after **Done**. Manual installations should repeat the manual copy and build steps.
- To roll back, restore both backed-up files to the userplugin folder and rebuild. The backup covers source files only. To remove the plugin, disable it, move its folder outside `src/userplugins`, rebuild and restart. To remove the entire custom Vencord installation, quit Discord and run `pnpm uninject` in its source root.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Build.cmd says Vencord already exists | Use Update.cmd for a complete installation. For an interrupted build, inspect the error and use the manual steps. Keep local changes. |
| Plugin missing | Confirm the source path and that Discord uses the build you just compiled. |
| Waiting for source | Launch the app, check Discord’s registered games and refresh the source list. Choose the detected name. |
| Image missing | Check the app ID and asset key, then try a text-only card. |
| Only two activities visible | Close VS Code temporarily to isolate game detection. Compare diagnostics with a friend’s view. If the switch is disabled, this client lacks the required hook. |

When reporting a problem, include the build revision, relevant error and redacted diagnostics. Leave out tokens and private paths.

[GNU GPL v3 or later](LICENSE)
