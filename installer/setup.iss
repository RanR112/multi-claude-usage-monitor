; Installer for Claude Usage Monitor Bridge
; Place this file at: <repo>\installer\setup.iss
; Build: run build-installer.bat (or open this file in the Inno Setup Compiler)

#define MyAppName "Claude Usage Monitor Bridge"
#define MyAppVersion "2.0.0"
#define HostName "com.claude_usage_bridge"
#define DefaultExtId ""

[Setup]
AppId={{8F3A6C1E-5B2D-4E7A-9C14-2D6B0A7E3F51}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
; Installs into the user's folder, so no admin rights are needed
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Claude Usage Monitor
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputDir=output
OutputBaseFilename=ClaudeUsageBridge-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#MyAppName}

[Dirs]
Name: "{app}\native-host"

[Files]
Source: "..\bridge\target\release\claude-usage-bridge.exe"; DestDir: "{app}\bridge"; Flags: ignoreversion

[Registry]
; Chrome
Root: HKCU; Subkey: "Software\Google\Chrome\NativeMessagingHosts\{#HostName}"; ValueType: string; ValueName: ""; ValueData: "{app}\native-host\{#HostName}.json"; Flags: uninsdeletekey
; Microsoft Edge
Root: HKCU; Subkey: "Software\Microsoft\Edge\NativeMessagingHosts\{#HostName}"; ValueType: string; ValueName: ""; ValueData: "{app}\native-host\{#HostName}.json"; Flags: uninsdeletekey
; Brave
Root: HKCU; Subkey: "Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\{#HostName}"; ValueType: string; ValueName: ""; ValueData: "{app}\native-host\{#HostName}.json"; Flags: uninsdeletekey

[UninstallDelete]
Type: files; Name: "{app}\native-host\{#HostName}.json"
Type: dirifempty; Name: "{app}\native-host"
Type: dirifempty; Name: "{app}\bridge"

[Code]
const
  CRLF = #13#10;

var
  LoadExtPage: TOutputMsgMemoWizardPage;
  ExtPage: TInputQueryWizardPage;
  NextStepsPage: TOutputMsgMemoWizardPage;

procedure InitializeWizard;
begin
  { Page 1: instructions for loading the extension into Chrome }
  LoadExtPage := CreateOutputMsgMemoPage(wpWelcome,
    'Load the extension in Chrome',
    'Do these steps FIRST, before clicking Next',
    'Keep this installer open, then follow these steps in Chrome:',
    '1. Open Chrome and go to chrome://extensions in the address bar.' + CRLF +
    CRLF +
    '2. Turn on "Developer mode" (top-right corner).' + CRLF +
    CRLF +
    '3. Click "Load unpacked", then select the "extension" folder of this project ' +
    '(the folder that contains manifest.json, for example D:\multi-claude-usage-monitor\extension).' + CRLF +
    CRLF +
    '4. Once "Claude Usage Monitor" appears, note its Extension ID ' +
    '(the 32-letter string shown under the extension name).' + CRLF +
    CRLF +
    'When you are done, click Next to enter the Extension ID.');

  { Page 2: Extension ID input }
  ExtPage := CreateInputQueryPage(LoadExtPage.ID,
    'Extension ID',
    'Enter the Claude Usage Monitor extension ID',
    'Copy the Extension ID from chrome://extensions. Only the extension with ' +
    'this ID is allowed to call the bridge.');
  ExtPage.Add('Extension ID:', False);
  ExtPage.Values[0] := '{#DefaultExtId}';

  { Page 3 (after installation): next steps }
  NextStepsPage := CreateOutputMsgMemoPage(wpInstalling,
    'Next steps',
    'The bridge is installed. Finish the setup below:',
    'Do the following in Chrome:',
    '1. Open the extension Settings (right-click the extension icon > Options).' + CRLF +
    '   - Set "Profile ID" to account-1 (or account-2 / account-3 / account-n).' + CRLF +
    '   - Optional: turn on notifications and set the warning / critical thresholds.' + CRLF +
    '   - Optional: turn on "Show a usage bar above the chat box" ' +
    '(this asks for the scripting permission and https://claude.ai/*).' + CRLF +
    CRLF +
    '2. Open https://claude.ai while signed in.' + CRLF +
    CRLF +
    '3. Open the extension popup and click refresh. The "Updated ..." text at the bottom should change.' + CRLF +
    CRLF +
    '4. Check that this file now exists:' + CRLF +
    '   %LOCALAPPDATA%\Claude Usage Monitor\account-1.json' + CRLF +
    CRLF +
    'If the file does not appear, reload the extension in chrome://extensions and try again.');
end;

function IsValidExtensionId(const Id: String): Boolean;
var
  i: Integer;
begin
  Result := Length(Id) = 32;
  if Result then
    for i := 1 to 32 do
      if (Id[i] < 'a') or (Id[i] > 'p') then
      begin
        Result := False;
        Exit;
      end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Id: String;
begin
  Result := True;
  if CurPageID = ExtPage.ID then
  begin
    Id := Lowercase(Trim(ExtPage.Values[0]));
    if not IsValidExtensionId(Id) then
    begin
      MsgBox('The Extension ID is empty or invalid.' + CRLF +
        'It must be 32 characters long, using letters a to p only.' + CRLF +
        'Check it in chrome://extensions (turn on Developer mode).',
        mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure WriteHostManifest;
var
  ExePath, ManifestPath, Json, ExtId: String;
begin
  ExtId := Lowercase(Trim(ExtPage.Values[0]));
  ExePath := ExpandConstant('{app}\bridge\claude-usage-bridge.exe');
  { JSON requires backslashes to be doubled }
  StringChangeEx(ExePath, '\', '\\', True);

  Json :=
    '{' + CRLF +
    '  "name": "{#HostName}",' + CRLF +
    '  "description": "Local Claude usage bridge for the Windows widget",' + CRLF +
    '  "path": "' + ExePath + '",' + CRLF +
    '  "type": "stdio",' + CRLF +
    '  "allowed_origins": [' + CRLF +
    '    "chrome-extension://' + ExtId + '/"' + CRLF +
    '  ]' + CRLF +
    '}' + CRLF;

  ManifestPath := ExpandConstant('{app}\native-host\{#HostName}.json');
  if not SaveStringToFile(ManifestPath, Json, False) then
    MsgBox('Failed to write the manifest file: ' + ManifestPath, mbError, MB_OK);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    WriteHostManifest;
end;
