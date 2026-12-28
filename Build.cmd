@echo off
setlocal
cd /d "%~dp0" || goto fail
where git >nul 2>&1 || goto missing
where node >nul 2>&1 || goto missing
where pnpm >nul 2>&1 || goto missing
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)" || goto missing
if exist Vencord goto exists
echo Downloading Vencord source from github.com/Vendicated/Vencord
git clone https://github.com/Vendicated/Vencord.git Vencord || goto fail
cd Vencord || goto fail
git checkout --detach 39263b01c71bc93d0c31dab5df4d28dfc99f29aa || goto fail
mkdir src\userplugins\meowgenMultiRPC || goto fail
copy /Y "..\meowgenMultiRPC\index.tsx" "src\userplugins\meowgenMultiRPC\" || goto fail
copy /Y "..\meowgenMultiRPC\style.css" "src\userplugins\meowgenMultiRPC\" || goto fail
call pnpm install --frozen-lockfile || goto fail
call pnpm build || goto fail
echo Build complete. Close Discord fully before launching the installer.
choice /C YN /M "Open the Vencord installer now"
if errorlevel 2 goto done
call pnpm inject || goto fail
:done
echo Keep the Vencord folder. This window can now be closed.
pause
exit /b 0
:exists
echo Vencord already exists. See README_RU.txt for manual steps.
pause
exit /b 1
:missing
echo Install Git, Node.js 24 LTS and pnpm 12.29.0. Then reopen Build.cmd.
:fail
echo Build stopped. See the error above.
pause
exit /b 1
