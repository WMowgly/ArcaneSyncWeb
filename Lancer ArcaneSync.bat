@echo off
rem Lance ArcaneSync sous Windows : double-cliquer sur ce fichier.
rem Textes sans accents : la console Windows les affiche mal selon sa langue.
title ArcaneSync
cd /d "%~dp0"

rem Un site tourne peut-etre deja : il garderait la place du nouveau.
curl -s -o nul --max-time 2 http://localhost:3000/api/mj/statut
if not errorlevel 1 goto deja

where node >nul 2>nul
if errorlevel 1 goto sansnode

if exist "node_modules\express\package.json" goto lancer
echo Premier lancement : installation des modules. Une connexion Internet est requise.
echo.
call npm ci
if errorlevel 1 goto echecinstall

:lancer
echo.
echo ArcaneSync s'ouvre dans le navigateur : http://localhost:3000
echo Les joueurs rejoignent la partie avec le QR code de la page d'accueil.
echo Si Windows demande une autorisation, acceptez les "reseaux prives".
echo Gardez cette fenetre ouverte pendant la partie. La fermer coupe le site.
echo.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000"
node server.js
echo.
echo Le site est coupe.
pause
exit /b

:deja
echo ArcaneSync tourne deja dans une autre fenetre noire, peut-etre dans une ancienne version.
echo Pour lancer cette version : fermez l'autre fenetre, puis double-cliquez de nouveau ici.
echo.
echo Pour ouvrir le site qui tourne deja, appuyez sur une touche.
pause >nul
start "" http://localhost:3000
exit /b

:sansnode
echo Il manque Node.js sur cet ordinateur.
echo Installez la version LTS depuis https://nodejs.org puis double-cliquez de nouveau sur ce fichier.
start "" https://nodejs.org/fr/download
pause
exit /b 1

:echecinstall
echo.
echo L'installation n'a pas abouti. Verifiez la connexion Internet, puis recommencez.
pause
exit /b 1
