import { premadeModifiedAt, type FolderId, type SessionFolder } from './explorerLocations.ts'
import type { SessionFile } from './recycleFolders'

const root = 'chelseaxp-system'
const system32Name = 'system32'
export const system32FolderId = `folder-system-${system32Name}`

export function isCriticalSystemFolder(id: string): id is typeof root | typeof system32FolderId {
  return id === root || id === system32FolderId
}

export function hasSystem32InSystemFolder(folders: SessionFolder[]) {
  return folders.some(({ id, parent }) => id === system32FolderId && parent === root)
}

function systemFolder(name: string, parent: FolderId = root, icon = 'folder'): SessionFolder {
  const prefix = parent === system32FolderId ? 'folder-system32-' : 'folder-system-'
  return {
    id: `${prefix}${name.toLowerCase().replaceAll(' ', '-')}`,
    name, parent, icon: `system-files/${icon}`, modifiedAt: premadeModifiedAt, protectedContents: true,
  }
}

export const systemFolders: SessionFolder[] = [
  ...[
    'addins', 'AppPatch', 'Config', 'Connection Wizard', 'Cursors', 'Debug',
    'Downloaded Program Files', 'Driver Cache', 'ehome', 'Fonts', 'Help', 'ime',
    'java', 'L2Schemas', 'Media', 'msagent', 'msapps', 'mui', 'Network Diagnostic',
    'pchealth', 'PeerNet', 'Prefetch', 'Provisioning',
    'Registration', 'repair', 'Resources', 'security', 'SoftwareDistribution',
    'srchasst', 'system', system32Name, 'Temp', 'twain_32', 'Web', 'WinSxS',
  ].map((name) => systemFolder(name)),
  systemFolder('explorer', root, 'explorer'),
  systemFolder('Offline Web Pages', root, 'offline-web-pages'),
  systemFolder('Tasks', root, 'scheduled-tasks'),
  ...['config', 'drivers', 'spool', 'wbem'].map((name) => systemFolder(name, system32FolderId)),
  systemFolder('Themes', 'folder-system-resources'),
]

function systemFile(name: string, type: string, icon: string, textContent?: string, parent: FolderId = root): SessionFile {
  return {
    id: `system-${parent}-${name.toLowerCase()}`,
    name, parent, icon, type, modifiedAt: premadeModifiedAt,
    textContent, openable: textContent !== undefined,
  }
}

export const systemFiles: SessionFile[] = [
  systemFile('0.log', 'Log File', 'system-files/text', `[BOOT] desktop initialized
[BOOT] enumerating desk peripherals... 4 paws detected
[BOOT] keyboard obstruction detected. Retrying in 2000 ms.
[BOOT] status=0x00000000`),
  systemFile('Blue Lace 16.bmp', 'Bitmap Image', 'system-files/bitmap'),
  systemFile('bootstat.dat', 'DAT File', 'system-files/file'),
  systemFile('clock.avi', 'Video Clip', 'system-files/media-player'),
  systemFile('Coffee Bean.bmp', 'Bitmap Image', 'system-files/bitmap'),
  systemFile('comsetup.log', 'Log File', 'system-files/text'),
  systemFile('control.ini', 'Configuration Settings', 'system-files/settings', `[Desktop]
Wallpaper=Sunset.jpg
ShellDelay=0020
PurrBuffer=4096

[Sound]
DefaultScheme=ChelseaXP
Click=Explore`),
  systemFile('desktop.ini', 'Configuration Settings', 'system-files/settings', `[.ShellClassInfo]
ConfirmFileOp=0
InfoTip=ChelseaXP system folder
IconIndex=3

[ViewState]
Mode=Icons
SortBy=Name`),
  systemFile('explorer.exe', 'Application', 'my-computer'),
  systemFile('FaxSetup.log', 'Log File', 'system-files/text'),
  systemFile('hh.exe', 'Application', 'system-files/hlp'),
  systemFile('NOTEPAD.EXE', 'Application', 'system-files/notepad'),
  systemFile('ODBCINST.INI', 'Configuration Settings', 'system-files/settings'),
  systemFile('regedit.exe', 'Application', 'system-files/registry-editor'),
  systemFile('Soap Bubbles.bmp', 'Bitmap Image', 'system-files/bitmap'),
  systemFile('setupact.log', 'Log File', 'system-files/text', `00:00:00 [setup] Scanning component table
00:00:01 [setup] Adding resource XC-07-4D
00:00:01 [setup] Found loose whisker in cache
00:00:03 [setup] Wrote 0x00 bytes to scratch buffer
00:00:04 [setup] Complete (0)`),
  systemFile('setupapi.log', 'Log File', 'system-files/text'),
  systemFile('setuperr.log', 'Log File', 'system-files/text'),
  systemFile('setuplog.txt', 'Text document', 'system-files/text', `ChelseaXP Setup Log

Copy queue: 03 0A 00 FF 2B
Files copied: 42
Files inspected by Birby: 42
Result: 0x00000000`),
  systemFile('system.ini', 'Configuration Settings', 'system-files/settings', `; Configuration for 16-bit ChelseaXP components

[boot]
shell=explorer.exe
drivers=mmsystem.dll

[386Enh]
woafont=dosapp.fon
PageBuffers=0032
WhiskerIRQ=0x0C`),
  systemFile('TASKMAN.EXE', 'Application', 'application-window'),
  systemFile('twain.dll', 'Application Extension', 'system-files/dll'),
  systemFile('twain_32.dll', 'Application Extension', 'system-files/dll'),
  systemFile('win.ini', 'Configuration Settings', 'system-files/settings', `[windows]
load=
run=
NullPort=None

[extensions]
log=notepad.exe ^.log
ini=notepad.exe ^.ini

[Compatibility]
SpoolThreads=0x00000002
DeskCatMode=1`),
  systemFile('winhelp.exe', 'Application', 'system-files/hlp'),
  systemFile('winhlp32.exe', 'Application', 'system-files/hlp'),
  systemFile('wmsetup.log', 'Log File', 'system-files/text'),
  systemFile('cmd.exe', 'Application', 'system-files/command-prompt', undefined, system32FolderId),
  systemFile('kernel32.dll', 'Application Extension', 'system-files/dll', undefined, system32FolderId),
  systemFile('notepad.exe', 'Application', 'system-files/notepad', undefined, system32FolderId),
  systemFile('oeminfo.ini', 'Configuration Settings', 'system-files/settings', `[General]
Manufacturer=ChelseaXP
Model=Sunset Desktop

[Support Information]
Line1=Diagnostic code 0000-4D45-4F57
Line2=Check for cat before rebooting.`, system32FolderId),
  systemFile('user32.dll', 'Application Extension', 'system-files/dll', undefined, system32FolderId),
  systemFile('hosts', 'File', 'system-files/text', `# ChelseaXP sample host table
127.0.0.1       localhost
# 0x00 0x00 0x12 0x2A`, 'folder-system32-drivers'),
  systemFile('layout.ini', 'Configuration Settings', 'system-files/settings', `[Layout]
Locale=0409
ResourceIndex=0x001A
CacheTag=F0-0D-42`, 'folder-system-prefetch'),
  systemFile('Sunset.theme', 'Windows Theme File', 'system-files/theme', `[Theme]
DisplayName=Sunset

[Colors]
Background=139 102 150
Window=255 250 246`, 'folder-system-themes'),
  systemFile('ntbtlog.txt', 'Text document', 'system-files/text', `Loaded driver: xpdesk.sys
Loaded driver: catguard.sys
Did not load driver: yarnbus.sys
Status: 0x00000001`, 'folder-system-debug'),
]
