; Only remove a login item owned by this exact installation. Another copy
; (including the portable launcher) can use the same AppUserModelID.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    Push $0
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden-start'
    ${OrIf} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--hidden-start"'
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
    ${EndIf}
    Pop $0
    ClearErrors
  ${EndIf}
!macroend
