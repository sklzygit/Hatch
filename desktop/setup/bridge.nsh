; Command line, updater and uninstall use stock Tauri.
Var HatchUI
Var HatchHandle
!macro HatchSignal name
  StrCmp $HatchUI 1 0 +3
  FileOpen $9 "$PLUGINSDIR\${name}" w
  FileClose $9
!macroend

Function HatchWelcome
  StrCmp $InstallerArgs "" 0 classic
  StrCmp $CmdLineInstallDir "" 0 classic
  IfSilent classic
  InitPluginsDir
  File /oname=$PLUGINSDIR\HatchSetup.exe "HatchSetup.exe"
  FileOpen $9 "$PLUGINSDIR\initial" w
  FileWriteUTF16LE $9 "$INSTDIR"
  FileClose $9
  System::Call 'kernel32::GetCurrentProcessId() i .r0'
  ClearErrors
  Exec '"$PLUGINSDIR\HatchSetup.exe" $0'
  IfErrors fallback
  StrCpy $8 300
  startup:
    IfFileExists "$PLUGINSDIR\ready" attached
    Sleep 50
    IntOp $8 $8 - 1
    IntCmp $8 0 fallback startup startup
  attached:
    FileOpen $9 "$PLUGINSDIR\ready" r
    FileReadUTF16LE $9 $0
    FileClose $9
    System::Call 'kernel32::OpenProcess(i 0x100000,i 0,i r0) p .r1'
    StrCmp $1 0 cancelled
    StrCpy $HatchHandle $1
  choosing:
    System::Call 'kernel32::WaitForSingleObject(p r1,i 40) i .r2'
    StrCmp $2 258 0 cancelled
    IfFileExists "$PLUGINSDIR\begin" 0 choosing
    FileOpen $9 "$PLUGINSDIR\destination" r
    FileReadUTF16LE $9 $0
    FileClose $9
    StrCmp $0 "" cancelled
    StrCpy $INSTDIR $0
    StrCpy $HatchUI 1
    SetSilent silent
    Return
  cancelled:
    SetErrorLevel 1
    Quit
  fallback:
    FileOpen $9 "$PLUGINSDIR\failed" w
    FileClose $9
  classic:
    ClearErrors
FunctionEnd

Function HatchDone
  !insertmacro HatchSignal done
  StrCpy $1 $HatchHandle
  System::Call 'kernel32::WaitForSingleObject(p r1,i -1)'
  System::Call 'kernel32::CloseHandle(p r1)'
  IfFileExists "$PLUGINSDIR\launch" 0 +2
  Call RunMainBinary
FunctionEnd

Function .onInstFailed
  StrCmp $HatchUI 1 0 end
  !insertmacro HatchSignal failed
  StrCpy $1 $HatchHandle
  System::Call 'kernel32::WaitForSingleObject(p r1,i 3000)'
  System::Call 'kernel32::CloseHandle(p r1)'
  MessageBox MB_ICONSTOP "Hatch could not finish setup. Quit Hatch, check the install folder and try again."
  end:
FunctionEnd
