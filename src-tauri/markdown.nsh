; Register a candidate only. Keep the existing .md default and user choice.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\XPlan.Markdown" "" "Markdown"
  WriteRegStr SHCTX "Software\Classes\XPlan.Markdown\DefaultIcon" "" '"$INSTDIR\x-plan.exe",0'
  WriteRegStr SHCTX "Software\Classes\XPlan.Markdown\shell\open\command" "" '"$INSTDIR\x-plan.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\.md\OpenWithProgids" "XPlan.Markdown" ""
  WriteRegStr SHCTX "Software\X-Plan\Capabilities" "ApplicationName" "X-Plan"
  WriteRegStr SHCTX "Software\X-Plan\Capabilities" "ApplicationDescription" "X-Plan Markdown Editor"
  WriteRegStr SHCTX "Software\X-Plan\Capabilities\FileAssociations" ".md" "XPlan.Markdown"
  WriteRegStr SHCTX "Software\RegisteredApplications" "X-Plan" "Software\X-Plan\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue SHCTX "Software\RegisteredApplications" "X-Plan"
  DeleteRegKey SHCTX "Software\X-Plan\Capabilities"
  DeleteRegValue SHCTX "Software\Classes\.md\OpenWithProgids" "XPlan.Markdown"
  DeleteRegKey SHCTX "Software\Classes\XPlan.Markdown"
!macroend
