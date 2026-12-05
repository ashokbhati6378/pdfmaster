import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const root = process.cwd();
const manifest = join(root, 'android/app/src/main/AndroidManifest.xml');
const icon = join(root, 'android/app/src/main/res/drawable/launcher_icon.xml');
await mkdir(dirname(icon), { recursive: true });
await writeFile(icon, [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">',
  '<path android:fillColor="#111520" android:pathData="M22,5h64c10,0 17,7 17,17v64c0,10 -7,17 -17,17H22C12,103 5,96 5,86V22C5,12 12,5 22,5z"/>',
  '<path android:fillColor="#9888ed" android:pathData="M22,5h42v98H22C12,103 5,96 5,86V22C5,12 12,5 22,5z"/>',
  '<path android:fillColor="#ffffff" android:pathData="M34,27h30c17,0 27,9 27,24s-10,25 -27,25H51v18H34zM51,41v21h12c7,0 11,-4 11,-11s-4,-10 -11,-10z"/>',
  '<path android:fillColor="#8ee3d7" android:pathData="M79,77l14,14v10L79,87z"/>',
  '</vector>'
].join('\n'), 'utf8');
let xml = await readFile(manifest, 'utf8');
xml = xml.replace('android:icon="@mipmap/ic_launcher"', 'android:icon="@drawable/launcher_icon"');
xml = xml.replace('android:roundIcon="@mipmap/ic_launcher_round"', 'android:roundIcon="@drawable/launcher_icon"');
await writeFile(manifest, xml, 'utf8');
