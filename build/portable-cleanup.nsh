; The last Chromium process can still hold its image after ExecWait.
; Retry that file only, for at most six seconds. Never touch a shared path,
; recurse again, delay deletion until reboot, or change the app exit status.
!ifdef UNPACK_DIR_NAME
  !error "Class Island portable requires a separate directory per launch."
!endif
  StrCmp $INSTDIR "$PLUGINSDIR\app" 0 islandCleanupDone
  IfFileExists "$PLUGINSDIR\app\${APP_EXECUTABLE_FILENAME}" 0 islandCleanupDone
  StrCpy $1 24
islandWaitForImage:
  Sleep 250
  Delete "$PLUGINSDIR\app\${APP_EXECUTABLE_FILENAME}"
  IfFileExists "$PLUGINSDIR\app\${APP_EXECUTABLE_FILENAME}" 0 islandRemoveEmpty
  IntOp $1 $1 - 1
  IntCmp $1 0 islandCleanupDone islandCleanupDone islandWaitForImage
islandRemoveEmpty:
  RMDir "$PLUGINSDIR\app"
islandCleanupDone:
  ClearErrors
