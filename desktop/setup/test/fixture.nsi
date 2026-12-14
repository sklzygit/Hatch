Unicode true
RequestExecutionLevel user
Name "Hatch setup fixture"
OutFile "fixture.exe"
Var InstallerArgs
Var CmdLineInstallDir
!include "bridge.nsh"
Function .onInit
  StrCpy $InstallerArgs ""
  StrCpy $CmdLineInstallDir ""
  StrCpy $INSTDIR "$EXEDIR\Example path"
  Call HatchWelcome
  StrCmp $HatchUI 1 +2
  Abort
FunctionEnd
Section
  StrCmp $INSTDIR "$EXEDIR\Example path" +2
  Abort
  !insertmacro HatchSignal files
  Sleep 500
  !insertmacro HatchSignal links
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\hatchdesk-desktop.exe" w
  FileClose $0
  IfFileExists "$PLUGINSDIR\desktop" 0 +3
  FileOpen $0 "$EXEDIR\shortcut" w
  FileClose $0
  Sleep 400
SectionEnd
Function RunMainBinary
  FileOpen $0 "$EXEDIR\launch" w
  FileClose $0
FunctionEnd
Function .onInstSuccess
  Call HatchDone
FunctionEnd
