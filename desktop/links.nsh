!define HATCH_LINK_KEY "Software\Classes\hatchdesk"
!define HATCH_LINK_LABEL "URL:Hatch repository preview"

!macro NSIS_HOOK_POSTINSTALL
  ; Leave an existing handler alone. Hatch also checks on startup.
  ClearErrors
  ReadRegStr $0 HKCU "${HATCH_LINK_KEY}" ""
  ${If} ${Errors}
    ClearErrors
    ReadRegStr $0 HKCU "${HATCH_LINK_KEY}\shell\open\command" ""
    ${If} ${Errors}
      WriteRegStr HKCU "${HATCH_LINK_KEY}" "" "${HATCH_LINK_LABEL}"
      WriteRegStr HKCU "${HATCH_LINK_KEY}\shell\open\command" "" '"$INSTDIR\hatchdesk-desktop.exe" --open-repo "%1"'
      WriteRegStr HKCU "${HATCH_LINK_KEY}" "URL Protocol" ""
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ReadRegStr $0 HKCU "${HATCH_LINK_KEY}" ""
  ReadRegStr $1 HKCU "${HATCH_LINK_KEY}\shell\open\command" ""
  ${If} $0 == "${HATCH_LINK_LABEL}"
  ${AndIf} $1 == '"$INSTDIR\hatchdesk-desktop.exe" --open-repo "%1"'
    DeleteRegKey HKCU "${HATCH_LINK_KEY}"
  ${EndIf}
  ClearErrors
!macroend
