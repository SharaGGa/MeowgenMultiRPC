MeowgenMultiRPC • A custom plugin for Vencord / Discord Desktop

This plugin operates within the Discord interface. There is no need to run the old `Start.cmd`, a local server, or background Node.js processes. Please close the old program using the "Exit" option. If you already have a `profiles.json` file, make sure to save it.

INSTALLATION ON WINDOWS
The standard Vencord build does not support custom plugins; you must build it from the source code. Please back up your existing Vencord settings. If you already have a custom build containing other plugins, please refer to the manual installation method.

1. Install Git for Windows (https://git-scm.com/download/win) and Node.js 24 LTS (https://nodejs.org/). In a new terminal, install `pnpm` by running:
`npm install -g pnpm@12.29.0`
2. Extract the archive to a permanent folder where you have write permissions (e.g., `D:\Meowgen`). Do not run the files directly from the ZIP archive.
3. Open `Build.cmd`. This script will download the Vencord source code from GitHub, select a verified revision (`39263b01c71bc93d0c31dab5df4d28dfc99f29aa`), copy the plugin, and execute `pnpm install --frozen-lockfile` followed by `pnpm build`. An internet connection is required.
4. When prompted by the installer, ensure Discord is completely closed (check the system tray). Select `Y` to launch the Vencord installer, or `N` to exit without installing. Choose the appropriate Discord instance. If the installer indicates that a previous build is already installed, select "Uninstall" first, then choose "Install" for the new version.
5. Keep the Vencord folder in its location. Close the console window. Open Discord → Settings → Vencord → Plugins → MeowgenMultiRPC. Enable the plugin and click the gear icon. If necessary, restart Discord by pressing Ctrl+R. You do not need to run `Build.cmd` every single time.

MANUAL INSTALLATION
Copy the `meowgenMultiRPC` directory into `Vencord\src\userplugins`. Ensure the path `src\userplugins\meowgenMultiRPC\index.tsx` (along with the accompanying `style.css`) is correct. In the Vencord source directory, run the following commands in order:
pnpm install --frozen-lockfile
pnpm build
pnpm inject
The final command is required only for the initial installation of the build. If the build is already integrated, simply restart Discord after rebuilding. `Build.cmd` does not replace your existing Vencord directory. If the build process is interrupted after copying the files, you can resume manually by running `pnpm install` inside the Vencord folder.
For instructions and updates, visit: https://docs.vencord.dev/installing/custom-plugins/
Updating the Vencord source code may require adjustments to the plugin. To revert, close Discord, run `pnpm uninject` from your build directory, and install the standard version of Vencord.

CARDS
• To migrate your settings, expand the "Profile Migration & Deletion" section and select the `profiles.json` file from your previous installation. Importing will add your cards, replacing the default example entries. Imported cards are disabled by default. The editor supports a maximum of 12 cards.
• For new cards, create separate applications via https://discord.com/developers/applications and copy the "Application ID" from the "General Information" tab. You do not need to provide passwords, tokens, or a "Client Secret."
• Images are defined using keys from the "Rich Presence" → "Art Assets" section, or by providing direct HTTPS links. Upload local images via the Discord developer portal. For each button, specify the label text and an HTTPS link.
• Be sure to save your changes before switching to a different card. To start, click "Launch" or "Launch all by ID." Active cards are restored the next time you launch for the same account. "Stop all" removes them and disables auto-launch. Disabling the plugin removes the cards while preserving your selections.
• Enable activity display in Discord. If CustomRPC interferes, disable it. "Sent to client" refers to a local Discord event; it does not confirm that the activity is visible to your friends. Only one card can be displayed in your profile at a time. Check the activity tab from a second account to verify.
• This is a third-party client modification. Using a modified client may violate Discord's terms of service. The Vencord support team does not provide assistance for custom builds.




MeowgenMultiRPC • пользовательский плагин для Vencord / Discord Desktop

Плагин работает внутри интерфейса Discord. Прежние Start.cmd, локальный сервер и фоновые процессы Node.js запускать не надо. Закрой старую программу через «Выход». Сохрани profiles.json, если он уже есть.

УСТАНОВКА В WINDOWS
Обычная сборка Vencord не подхватывает файлы пользовательских плагинов. Нужна сборка из исходников. Сделай резервную копию своих настроек Vencord. Если уже есть своя сборка с другими плагинами, перейди к ручному способу.

1. Установи Git для Windows https://git-scm.com/download/win и Node.js 24 LTS https://nodejs.org/ . Для pnpm в новом терминале выполни
   npm install -g pnpm@12.29.0
2. Распакуй архив в постоянную папку с правом записи, например D:\Meowgen. Не запускай из ZIP.
3. Открой Build.cmd. Он загрузит исходники Vencord из GitHub, выберет проверенную при сборке ревизию 39263b01c71bc93d0c31dab5df4d28dfc99f29aa, скопирует плагин и запустит pnpm install --frozen-lockfile и pnpm build. Нужен интернет.
4. Когда появится вопрос об установщике, полностью закрой Discord через значок в трее. Y открывает установщик Vencord, N завершает работу без установки. Выбери нужный Discord. Если установщик отмечает прежнюю сборку как установленную, сначала убери её через Uninstall, затем выбери Install для новой.
5. Оставь папку Vencord на месте. Закрой консоль. Открой Discord → Настройки → Vencord → Plugins → MeowgenMultiRPC. Включи плагин и нажми шестерёнку. При необходимости перезагрузи Discord через Ctrl+R. Не запускай Build.cmd каждый раз.

РУЧНАЯ УСТАНОВКА
Скопируй каталог meowgenMultiRPC в Vencord\src\userplugins. Проверь путь src\userplugins\meowgenMultiRPC\index.tsx и соседний style.css. В папке исходников Vencord выполни по порядку
   pnpm install --frozen-lockfile
   pnpm build
   pnpm inject
Последняя команда нужна при первой установке сборки. Если сборка уже подключена, после пересборки перезапусти Discord. Build.cmd не заменяет существующий каталог Vencord. Если сборка прервалась после копирования файлов, продолжи вручную с pnpm install в папке Vencord.
Инструкция и обновления https://docs.vencord.dev/installing/custom-plugins/
При обновлении исходников Vencord может понадобиться адаптация плагина. Для возврата закрой Discord, выполни pnpm uninject из каталога своей сборки и установи обычную версию Vencord.

КАРТОЧКИ
• Чтобы перенести настройки, раскрой «Перенос профилей и удаление» и выбери profiles.json из старой программы. Импорт добавляет карточки, заменяя нетронутые примеры. Импортированные карточки выключены. Лимит редактора — 12.
• Для новых карточек создай отдельные приложения через https://discord.com/developers/applications и скопируй Application ID из General Information. Пароли, токен и Client Secret не нужны.
• Изображения задаются ключами из Rich Presence → Art Assets или прямыми HTTPS-ссылками. Загрузи локальные картинки через портал Discord. Для каждой кнопки укажи текст и HTTPS-ссылку.
• Сохраняй изменения до выбора другой карточки. Для запуска нажми «Запустить» или «Запустить все с ID». Активные карточки восстанавливаются при следующем запуске для того же аккаунта. «Стоп все» снимает их и отключает автозапуск. Отключение плагина снимает карточки, сохраняя выбор.
• Включи показ активности в Discord. Если мешает CustomRPC, отключи его. «Передано клиенту» означает локальное событие Discord. Показ у друзей не подтверждается. В профиле может отображаться одна карточка. Проверь вкладку активностей со второго аккаунта.
• Это сторонняя модификация клиента. Использование модифицированного клиента может нарушать правила Discord. Поддержка Vencord не обслуживает пользовательские сборки.
