' Lance GPX Trainer sans fenêtre de console visible.
Option Explicit
Dim fso, shell, ici
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
ici = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = ici
shell.Run """" & ici & "\runtime\node.exe"" server.js", 7, False
