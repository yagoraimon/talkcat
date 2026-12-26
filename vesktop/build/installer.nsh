!macro preInit
 SetRegView 64
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$LocalAppData\TalkCat"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LocalAppData\TalkCat"
 SetRegView 32
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$LocalAppData\TalkCat"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LocalAppData\TalkCat"
!macroend

!ifndef BUILD_UNINSTALLER
 !include "getProcessInfo.nsh"
 Var pid

 # Up to 1.8.0 the profile lived in $INSTDIR\Data, which the old uninstaller deletes on every update
 # shortcut: Rename needs both folders on the same drive, copy instead if someone has %APPDATA% elsewhere
 !macro moveDataToAppData
  ${If} ${FileExists} "$INSTDIR\Data\*.*"
   StrCpy $R2 "$APPDATA\${APP_PACKAGE_NAME}"
   System::Call 'kernel32::GetTickCount()i.R3'
   RMDir "$R2" # only succeeds when empty
   ${If} ${FileExists} "$R2\*.*"
    Rename "$R2" "$R2-backup-$R3"
   ${EndIf}

   StrCpy $R1 0
   ${Do}
    ClearErrors
    Rename "$INSTDIR\Data" "$R2"
    ${IfNot} ${Errors}
     ${ExitDo}
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 >= 10
     Rename "$R2-backup-$R3" "$R2"
     MessageBox MB_OK|MB_ICONEXCLAMATION "Feche o TalkCat e abra o instalador de novo. Seus dados continuam intactos." /SD IDOK
     SetErrorLevel 2
     Quit
    ${EndIf}
    Sleep 500
   ${Loop}
  ${EndIf}
 !macroend

 # Runs once the app is closed and before the old version is removed
 !macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
  !insertmacro moveDataToAppData
 !macroend
!endif
