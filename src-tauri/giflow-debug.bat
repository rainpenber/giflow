@echo off
REM When bundled, this bat is in $RESOURCE (subfolder of exe dir). Go up one level to find the exe.
start "" "%~dp0..\giflow.exe" --debug
