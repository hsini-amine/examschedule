@echo off
chcp 65001 >nul
title ExamSchedule AI
cd /d "%~dp0"
echo.
echo   Demarrage d'ExamSchedule AI...
echo   Le navigateur va s'ouvrir automatiquement.
echo   Fermez cette fenetre pour arreter l'application.
echo.
python app.py
pause
