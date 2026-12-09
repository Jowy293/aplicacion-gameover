Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "cmd /c cd /d """ & dir & """ && node sync_liga_local.mjs --auto >> sync.log 2>&1"
sh.Run cmd, 0, False
