' Runs the supervisor without a window and waits for it, so Windows knows it is still running.
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WScript.Quit sh.Run("node --no-warnings supervise.mjs", 0, True)
