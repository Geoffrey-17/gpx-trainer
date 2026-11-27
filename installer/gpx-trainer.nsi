; GPX Trainer — installateur Windows (par utilisateur, sans droits administrateur)
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!define APP_NAME "GPX Trainer"
!define APP_VERSION "0.90.0"
!define APP_PUBLISHER "GPX Trainer"
!define APP_URL "https://github.com/UTILISATEUR/gpx-trainer"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\GPXTrainer"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "GPX-Trainer-Setup-${APP_VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\GPX Trainer"
InstallDirRegKey HKCU "Software\GPXTrainer" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${APP_NAME} ${APP_VERSION}"

VIProductVersion "0.90.0.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "FileDescription" "Installateur GPX Trainer"
VIAddVersionKey "LegalCopyright" "GPX Trainer — projet personnel"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "Lancer GPX Trainer maintenant"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!define MUI_FINISHPAGE_LINK "Aide et documentation"
!define MUI_FINISHPAGE_LINK_LOCATION "${APP_URL}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_COMPONENTSPAGE_SMALLDESC
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "French"

Function LaunchApp
  Exec '"wscript.exe" "$INSTDIR\GPX-Trainer.vbs"'
FunctionEnd

Section "Application (obligatoire)" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File "server.js"
  File "package.json"
  File "LISEZ-MOI.txt"
  File "GPX-Trainer.vbs"
  File "GPX-Trainer.cmd"
  File "icon.ico"
  File /r "app"
  File /r "lib"
  File /r "test"
  File "runtime\LICENSE.txt"
  File "runtime\LISEZ-MOI.txt"
  File /r "runtime"

  ; Dossiers de travail : jamais écrasés lors d'une mise à jour
  CreateDirectory "$INSTDIR\Profil"
  CreateDirectory "$INSTDIR\GPX"
  CreateDirectory "$INSTDIR\Training"
  CreateDirectory "$INSTDIR\Exports"
  SetOverwrite off
  IfFileExists "$INSTDIR\Profil\LISEZ-MOI.txt" +2 0
    File "/oname=Profil\LISEZ-MOI.txt" "Profil\LISEZ-MOI.txt"
  IfFileExists "$INSTDIR\Exports\LISEZ-MOI.txt" +2 0
    File "/oname=Exports\LISEZ-MOI.txt" "Exports\LISEZ-MOI.txt"
  IfFileExists "$INSTDIR\GPX\LISEZ-MOI.txt" +2 0
    File "/oname=GPX\LISEZ-MOI.txt" "GPX\LISEZ-MOI.txt"
  IfFileExists "$INSTDIR\Training\LISEZ-MOI.txt" +2 0
    File "/oname=Training\LISEZ-MOI.txt" "Training\LISEZ-MOI.txt"

  ; Traces et séances d'exemple (ne remplacent rien)
  SetOverwrite off
  File "/oname=GPX\boucle-du-lac.gpx" "GPX\boucle-du-lac.gpx"
  File "/oname=GPX\demo-col-de-la-croix.gpx" "GPX\demo-col-de-la-croix.gpx"
  File "/oname=Training\seance-test.zwo" "Training\seance-test.zwo"
  SetOverwrite on

  WriteRegStr HKCU "Software\GPXTrainer" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Raccourci sur le Bureau" SecDesktop
  CreateShortCut "$DESKTOP\GPX Trainer.lnk" "wscript.exe" '"$INSTDIR\GPX-Trainer.vbs"' "$INSTDIR\icon.ico" 0 SW_SHOWMINIMIZED
SectionEnd

Section "Menu Démarrer" SecStart
  SectionIn RO
  CreateDirectory "$SMPROGRAMS\GPX Trainer"
  CreateShortCut "$SMPROGRAMS\GPX Trainer\GPX Trainer.lnk" "wscript.exe" '"$INSTDIR\GPX-Trainer.vbs"' "$INSTDIR\icon.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "$SMPROGRAMS\GPX Trainer\Désinstaller GPX Trainer.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
!insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Le programme, le moteur Node.js embarqué, les exemples et vos dossiers de travail."
!insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Ajoute une icône GPX Trainer sur le Bureau."
!insertmacro MUI_DESCRIPTION_TEXT ${SecStart} "Ajoute GPX Trainer au menu Démarrer."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Enregistrement dans Windows"
  SectionIn RO
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "${APP_URL}"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\GPX Trainer.lnk"
  Delete "$SMPROGRAMS\GPX Trainer\GPX Trainer.lnk"
  Delete "$SMPROGRAMS\GPX Trainer\Désinstaller GPX Trainer.lnk"
  RMDir "$SMPROGRAMS\GPX Trainer"

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\lib"
  RMDir /r "$INSTDIR\test"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\server.js"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\LISEZ-MOI.txt"
  Delete "$INSTDIR\GPX-Trainer.vbs"
  Delete "$INSTDIR\GPX-Trainer.cmd"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall.exe"

  MessageBox MB_YESNO|MB_ICONQUESTION \
    "Supprimer aussi vos données personnelles ?$\r$\n$\r$\nCela effacera votre profil, vos traces importées, vos séances et tout votre historique (dossier Profil), ainsi que le contenu de GPX et Training.$\r$\n$\r$\nRépondez Non pour les conserver (recommandé)." \
    IDNO keep
    RMDir /r "$INSTDIR\Profil"
    RMDir /r "$INSTDIR\GPX"
    RMDir /r "$INSTDIR\Training"
    RMDir /r "$INSTDIR\Exports"
  keep:
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\GPXTrainer"
  DeleteRegKey HKCU "${UNINST_KEY}"
SectionEnd

Function .onInit
  SetShellVarContext current
FunctionEnd

