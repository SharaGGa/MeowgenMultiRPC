@echo off
setlocal
cd /d "%~dp0" || goto fail
set "target=Vencord\src\userplugins\meowgenMultiRPC"
if not exist "%target%\index.tsx" goto missing
if not exist "%target%\style.css" goto missing
if not exist "Vencord\package.json" goto missing
where pnpm >nul 2>&1 || goto fail
set "backup=Vencord\backup-meowgen-%RANDOM%-%RANDOM%"
mkdir "%backup%" || goto fail
echo Backup: %backup%
copy /Y "%target%\index.tsx" "%backup%\" || goto fail
copy /Y "%target%\style.css" "%backup%\" || goto fail
copy /Y "meowgenMultiRPC\index.tsx" "%target%\" || goto fail
copy /Y "meowgenMultiRPC\style.css" "%target%\" || goto fail
cd Vencord || goto fail
call pnpm build || goto fail
echo Done. Restart Discord.
pause
exit /b 0
:missing
echo Place Update.cmd next to Build.cmd and the Vencord folder.
:fail
echo Update stopped. Check the error above.
pause
exit /b 1
