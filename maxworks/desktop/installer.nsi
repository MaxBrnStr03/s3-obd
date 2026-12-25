; Installer für Windows, ohne Administratorrechte. Aufruf über build.sh
Unicode true
!include MUI2.nsh
!include FileFunc.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MaxWorks"
Name "MaxWorks"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\MaxWorks"
InstallDirRegKey HKCU "Software\MaxWorks" "Ordner"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=1031 "ProductName" "MaxWorks"
VIAddVersionKey /LANG=1031 "FileDescription" "MaxWorks Installation"
VIAddVersionKey /LANG=1031 "FileVersion" "${VER}"
VIAddVersionKey /LANG=1031 "ProductVersion" "${VER}"
VIAddVersionKey /LANG=1031 "LegalCopyright" "MaxWorks"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\MaxWorks.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

!macro Running
  retry:
  IfFileExists "$INSTDIR\MaxWorks.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\MaxWorks.exe" a
  IfErrors 0 closeit
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "MaxWorks läuft noch. Bitte das Programm schließen und dann auf Wiederholen klicken." /SD IDCANCEL IDRETRY retry
  SetErrorLevel 2
  Abort
  closeit:
  FileClose $0
  free:
!macroend

; Nur die mitgelieferten Dateien entfernen, nie den ganzen Ordner blind löschen
!macro Files UN
Function ${UN}RemoveFiles
  !include "${LIST}"
FunctionEnd
!macroend
!insertmacro Files ""
!insertmacro Files "un."

Section "MaxWorks" main
  SectionIn RO
  !insertmacro Running
  Call RemoveFiles
  SetOutPath "$INSTDIR"
  File /r "${APP}/*"
  WriteUninstaller "$INSTDIR\Deinstallieren.exe"
  CreateShortcut "$SMPROGRAMS\MaxWorks.lnk" "$INSTDIR\MaxWorks.exe"
  WriteRegStr HKCU "Software\MaxWorks" "Ordner" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayName" "MaxWorks"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\MaxWorks.exe"
  WriteRegStr HKCU "${KEY}" "Publisher" "MaxWorks"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Deinstallieren.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Deinstallieren.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $0
SectionEnd
Section "Symbol auf dem Desktop" desk
  CreateShortcut "$DESKTOP\MaxWorks.lnk" "$INSTDIR\MaxWorks.exe"
SectionEnd
Section "Dateien mit der Endung .maxworks öffnen" assoc
  WriteRegStr HKCU "Software\Classes\.maxworks" "" "MaxWorks.Teil"
  WriteRegStr HKCU "Software\Classes\MaxWorks.Teil" "" "MaxWorks-Datei"
  WriteRegStr HKCU "Software\Classes\MaxWorks.Teil\DefaultIcon" "" "$INSTDIR\MaxWorks.exe,0"
  WriteRegStr HKCU "Software\Classes\MaxWorks.Teil\shell\open\command" "" '"$INSTDIR\MaxWorks.exe" "%1"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
LangString d1 ${LANG_GERMAN} "Das Programm mit Eintrag im Startmenü."
LangString d2 ${LANG_GERMAN} "Verknüpfung auf dem Desktop anlegen."
LangString d3 ${LANG_GERMAN} "Gespeicherte Teile per Doppelklick öffnen."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${main} $(d1)
  !insertmacro MUI_DESCRIPTION_TEXT ${desk} $(d2)
  !insertmacro MUI_DESCRIPTION_TEXT ${assoc} $(d3)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  !insertmacro Running
  Call un.RemoveFiles
  Delete "$INSTDIR\Deinstallieren.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\MaxWorks.lnk"
  Delete "$DESKTOP\MaxWorks.lnk"
  ReadRegStr $0 HKCU "Software\Classes\.maxworks" ""
  StrCmp $0 "MaxWorks.Teil" 0 +2
  DeleteRegKey HKCU "Software\Classes\.maxworks"
  DeleteRegKey HKCU "Software\Classes\MaxWorks.Teil"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegKey HKCU "Software\MaxWorks"
SectionEnd
