; The look of the installer: the dark canvas, the light text and the orange bar of the app.
; Tauri includes this file after Modern UI and before its pages, so the pages pick all of it up.
; NSIS itself draws light Windows dialogs, so every page repaints its controls right before it shows.

!define MUI_BGCOLOR "0B090A"
!define MUI_TEXTCOLOR "F6F2F1"
!define MUTED_COLOR "8E8583"
!define FIELD_COLOR "1C181A"
!define BAR_COLOR 0x0A5AFF ; #ff5a0a, Windows wants blue first
!define BAR_BACK_COLOR 0x26201F
!define CAPTION_COLOR 0x0A090B

; The template sets the icon of the installer only; without this the uninstaller shows the stock one.
!define MUI_UNICON "${__FILEDIR__}\..\icons\icon.ico"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_INSTFILESPAGE_COLORS "${MUTED_COLOR} ${MUI_BGCOLOR}"
!define MUI_CUSTOMFUNCTION_GUIINIT PaintWindow
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.PaintWindow
SetFont "Segoe UI" 9

LangString welcomeTitle 1049 "Установка SoundCloud Mod"
LangString welcomeTitle 1033 "Install SoundCloud Mod"
LangString welcomeText 1049 "Займёт меньше минуты. Права администратора не нужны: приложение ставится только для текущего пользователя.$\r$\n$\r$\nДальше можно выбрать папку."
LangString welcomeText 1033 "It takes less than a minute and needs no administrator rights: the app is installed only for the current user.$\r$\n$\r$\nNext you can choose the folder."
LangString finishTitle 1049 "Готово"
LangString finishTitle 1033 "Done"
LangString finishText 1049 "SoundCloud Mod установлен. Новые версии он предложит сам."
LangString finishText 1033 "SoundCloud Mod is installed. It will offer new versions by itself."
!define MUI_WELCOMEPAGE_TITLE "$(welcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(welcomeText)"
!define MUI_FINISHPAGE_TITLE "$(finishTitle)"
!define MUI_FINISHPAGE_TEXT "$(finishText)"

!define /ifndef STM_SETIMAGE 0x0172
!define DARK_THEME 'w "DarkMode_Explorer", p 0'

; Windows resizes a bitmap by dropping or repeating its pixels. Load the picture again and shrink it
; properly, for the control in $1.
!macro SmoothPicture FILE
  System::Store S
  StrCpy $5 "${FILE}"
  System::Call "*(i, i, i, i) p .r2"
  System::Call "user32::GetClientRect(p r1, p r2)"
  System::Call "*$2(i, i, i .r3, i .r4)"
  System::Free $2
  System::Call "user32::LoadImageW(p 0, w r5, i 0, i 0, i 0, i 0x2010) p .r5"
  ${If} $5 P<> 0
    System::Call "*(i, i, i, i, &i2, &i2, p) p .r2"
    System::Call "gdi32::GetObjectW(p r5, i 32, p r2)"
    System::Call "*$2(i, i .r6, i .r7)"
    System::Free $2
    System::Call "user32::GetDC(p 0) p .r8"
    System::Call "gdi32::CreateCompatibleDC(p r8) p .r9"
    System::Call "gdi32::CreateCompatibleDC(p r8) p .R0"
    System::Call "gdi32::CreateCompatibleBitmap(p r8, i r3, i r4) p .R1"
    System::Call "gdi32::SelectObject(p r9, p r5) p .R2"
    System::Call "gdi32::SelectObject(p R0, p R1) p .R3"
    System::Call "gdi32::SetStretchBltMode(p R0, i 4)"
    System::Call "gdi32::SetBrushOrgEx(p R0, i 0, i 0, p 0)"
    System::Call "gdi32::StretchBlt(p R0, i 0, i 0, i r3, i r4, p r9, i 0, i 0, i r6, i r7, i 0xCC0020)"
    System::Call "gdi32::SelectObject(p r9, p R2)"
    System::Call "gdi32::SelectObject(p R0, p R3)"
    System::Call "gdi32::DeleteDC(p r9)"
    System::Call "gdi32::DeleteDC(p R0)"
    System::Call "user32::ReleaseDC(p 0, p r8)"
    System::Call "gdi32::DeleteObject(p r5)"
    SendMessage $1 ${STM_SETIMAGE} 0 $R1
  ${EndIf}
  System::Store L
!macroend

; Windows draws a bright frame around a dark button or field. Cut IN pixels off every side, and round the
; corners.
!macro CutFrame IN
  System::Store S
  System::Call "*(i, i, i, i) p .r2"
  System::Call "user32::GetWindowRect(p r1, p r2)"
  System::Call "*$2(i .r3, i .r4, i .r5, i .r6)"
  System::Free $2
  IntOp $5 $5 - $3
  IntOp $6 $6 - $4
  System::Call "user32::GetDpiForWindow(p r1) i .r7"
  ${IfThen} $7 = 0 ${|} StrCpy $7 96 ${|}
  IntOp $7 $7 * ${IN}
  IntOp $7 $7 / 96
  IntOp $5 $5 - $7
  IntOp $5 $5 + 1
  IntOp $6 $6 - $7
  IntOp $6 $6 + 1
  System::Call "gdi32::CreateRoundRectRgn(i r7, i r7, i r5, i r6, i 6, i 6) p .r2"
  System::Call "user32::SetWindowRgn(p r1, p r2, i 1)"
  System::Store L
!macroend

; A button stands on light grey by default, and its corners show it.
!macro PaintButton
  SetCtlColors $1 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
  System::Call `uxtheme::SetWindowTheme(p r1, ${DARK_THEME})`
  !insertmacro CutFrame 4
!macroend

!macro PaintFunctions UN
  ; The frame around the pages: title bar, header, buttons.
  Function ${UN}PaintWindow
    Push $1
    System::Call "uxtheme::#135(i 2)" ; dark menus and scrollbars
    System::Call "dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)"
    System::Call "dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i ${CAPTION_COLOR}, i 4)" ; Windows 11
    SetCtlColors $HWNDPARENT "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
    SetCtlColors $mui.Header.SubText "${MUTED_COLOR}" "${MUI_BGCOLOR}"
    ; Windows draws a disabled line of text in its own grey, with a white shadow.
    EnableWindow $mui.Branding.Text 1
    SetCtlColors $mui.Branding.Text "${MUTED_COLOR}" "${MUI_BGCOLOR}"
    ; Engraved lines and the shadow of the copyright are light on a dark window. Modern UI shows them
    ; again on every page, so make them empty.
    System::Call "user32::MoveWindow(p $mui.Branding.Background, i 0, i 0, i 0, i 0, i 0)"
    System::Call "user32::MoveWindow(p $mui.Line.Standard, i 0, i 0, i 0, i 0, i 0)"
    System::Call "user32::MoveWindow(p $mui.Line.FullWindow, i 0, i 0, i 0, i 0, i 0)"
    GetDlgItem $1 $HWNDPARENT 1036 ; the line under the header, Modern UI has no name for it
    System::Call "user32::MoveWindow(p r1, i 0, i 0, i 0, i 0, i 0)"
    ${ForEach} $1 1 3 + 1
      Push $1
      GetDlgItem $1 $HWNDPARENT $1
      !insertmacro PaintButton
      Pop $1
    ${Next}
    GetDlgItem $1 $HWNDPARENT 1046
    !insertmacro SmoothPicture "$PLUGINSDIR\modern-header.bmp"
    Pop $1
  FunctionEnd

  ; Everything inside the current page. The page before it can still be there, so look at all of them.
  Function ${UN}PaintPage
    System::Store S
    StrCpy $0 0
    ${Do}
      FindWindow $0 "#32770" "" $HWNDPARENT $0
      ${IfThen} $0 P= 0 ${|} ${ExitDo} ${|}
      SetCtlColors $0 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
      StrCpy $1 0
      ${Do}
        FindWindow $1 "" "" $0 $1
        ${IfThen} $1 P= 0 ${|} ${ExitDo} ${|}
        ; A page can ask twice: what is painted stays as it is.
        System::Call 'user32::GetPropW(p r1, w "painted") p .r2'
        ${IfThen} $2 P<> 0 ${|} ${Continue} ${|}
        System::Call 'user32::SetPropW(p r1, w "painted", p 1)'
        System::Call "user32::GetClassNameW(p r1, w .r2, i 64)"
        System::Call "user32::GetWindowLongW(p r1, i ${GWL_STYLE}) i .r3"
        ${Select} $2
          ${Case} "Static"
            IntOp $3 $3 & 0x1F
            ${If} $3 = 0xE
              !insertmacro SmoothPicture "$PLUGINSDIR\modern-wizard.bmp"
            ${Else}
              SetCtlColors $1 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
            ${EndIf}
          ${Case} "Edit"
            SetCtlColors $1 "${MUI_TEXTCOLOR}" "${FIELD_COLOR}"
            System::Call 'uxtheme::SetWindowTheme(p r1, w "DarkMode_CFD", p 0)'
            !insertmacro CutFrame 1
          ${Case} "Button"
            IntOp $3 $3 & 0xF
            ${If} $3 = 7
              ShowWindow $1 ${SW_HIDE} ; a frame around one text field
            ${ElseIf} $3 > 1
              Call ${UN}PaintChoice
            ${Else}
              !insertmacro PaintButton
            ${EndIf}
          ${Case} "msctls_progress32"
            ; Only a bar without a theme takes colours. Its sunken edge goes too.
            System::Call 'uxtheme::SetWindowTheme(p r1, w "", w "")'
            System::Call "user32::GetWindowLongW(p r1, i ${GWL_EXSTYLE}) i .r3"
            IntOp $3 $3 & 0xFFFDFDFF
            System::Call "user32::SetWindowLongW(p r1, i ${GWL_EXSTYLE}, i r3)"
            System::Call "user32::GetWindowLongW(p r1, i ${GWL_STYLE}) i .r3"
            IntOp $3 $3 & 0xFF7FFFFF
            System::Call "user32::SetWindowLongW(p r1, i ${GWL_STYLE}, i r3)"
            System::Call "user32::SetWindowPos(p r1, p 0, i 0, i 0, i 0, i 0, i 0x37)"
            SendMessage $1 0x409 0 ${BAR_COLOR}
            SendMessage $1 0x2001 0 ${BAR_BACK_COLOR}
          ${CaseElse}
            System::Call `uxtheme::SetWindowTheme(p r1, ${DARK_THEME})`
        ${EndSelect}
      ${Loop}
    ${Loop}
    System::Store L
  FunctionEnd

  ; Windows 10 writes the text of a checkbox in black, whatever it is told. Put the same words in a label
  ; over it: a plain label lets clicks through, so the checkbox still gets them. The checkbox must
  ; leave out what the label covers (WS_CLIPSIBLINGS), or its black words come out on top.
  Function ${UN}PaintChoice ; $0 page, $1 checkbox or radio button
    System::Store S
    SetCtlColors $1 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
    System::Call `uxtheme::SetWindowTheme(p r1, ${DARK_THEME})`
    System::Call "user32::GetWindowLongW(p r1, i ${GWL_STYLE}) i .r2"
    IntOp $2 $2 | 0x04000000
    System::Call "user32::SetWindowLongW(p r1, i ${GWL_STYLE}, i r2)"
    System::Call "*(i, i, i, i) p .r2"
    System::Call "user32::GetWindowRect(p r1, p r2)"
    System::Call "user32::MapWindowPoints(p 0, p r0, p r2, i 2)"
    System::Call "*$2(i .r3, i .r4, i .r5, i .r6)"
    System::Free $2
    System::Call "user32::GetDpiForWindow(p r1) i .r7"
    ${IfThen} $7 = 0 ${|} StrCpy $7 96 ${|}
    IntOp $7 $7 * 15
    IntOp $7 $7 / 96
    IntOp $3 $3 + $7
    IntOp $5 $5 - $3
    IntOp $6 $6 - $4
    System::Call "user32::GetWindowTextW(p r1, w .r8, i 1024)"
    System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w r8, i 0x54000200, i r3, i r4, i r5, i r6, p r0, p 0, p 0, p 0) p .r9'
    SendMessage $1 ${WM_GETFONT} 0 0 $8
    SendMessage $9 ${WM_SETFONT} $8 1
    SetCtlColors $9 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
    System::Call 'user32::SetPropW(p r9, w "painted", p 1)'
    System::Call "user32::SetWindowPos(p r9, p 0, i 0, i 0, i 0, i 0, i 0x13)"
    System::Store L
  FunctionEnd
!macroend
!insertmacro PaintFunctions ""
!insertmacro PaintFunctions "un."

; Modern UI calls this one right before it shows a page.
!macroundef MUI_PAGE_FUNCTION_CUSTOM
!macro MUI_PAGE_FUNCTION_CUSTOM TYPE
  !ifdef MUI_PAGE_CUSTOMFUNCTION_${TYPE}
    Call "${MUI_PAGE_CUSTOMFUNCTION_${TYPE}}"
    !undef MUI_PAGE_CUSTOMFUNCTION_${TYPE}
  !endif
  !if "${TYPE}" == "SHOW"
    Call ${MUI_PAGE_UNINSTALLER_FUNCPREFIX}PaintPage
  !endif
!macroend

; The page "already installed" belongs to Tauri, not to Modern UI. This is the last thing it does
; before it shows.
!macroundef __NSD_SetFocus
!macro __NSD_SetFocus HWND
  System::Call "user32::SetFocus(p${HWND})"
  Call PaintPage
!macroend
