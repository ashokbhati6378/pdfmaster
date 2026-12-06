#!/usr/bin/env python3
"""Patch the generated AndroidManifest.xml with the permissions and intents
PDF Master needs at runtime. Runs on every CI build (android/ is generated)."""
import sys
import xml.etree.ElementTree as ET

NS = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', NS)


def a(name):
    return '{%s}%s' % (NS, name)


def main(path):
    tree = ET.parse(path)
    root = tree.getroot()
    app = root.find('application')
    if app is None:
        raise SystemExit('no <application> in ' + path)

    perms = [
        ('android.permission.CAMERA', None),
        ('android.permission.READ_MEDIA_IMAGES', None),
        ('android.permission.READ_MEDIA_VISUAL_USER_SELECTED', None),
        ('android.permission.READ_EXTERNAL_STORAGE', '32'),
        ('android.permission.WRITE_EXTERNAL_STORAGE', '29'),
        ('android.permission.MANAGE_EXTERNAL_STORAGE', None),
    ]
    existing = {p.get(a('name')) for p in root.findall('uses-permission')}
    idx = list(root).index(app)
    for name, sdk in perms:
        if name in existing:
            continue
        node = ET.Element('uses-permission', {a('name'): name})
        if sdk:
            node.set(a('maxSdkVersion'), sdk)
        root.insert(idx, node)
        idx += 1

    feats = {f.get(a('name')) for f in root.findall('uses-feature')}
    if 'android.hardware.camera' not in feats:
        root.insert(
            list(root).index(app),
            ET.Element('uses-feature', {a('name'): 'android.hardware.camera', a('required'): 'false'}),
        )

    # Android 11+ package visibility: without these the camera / gallery
    # intents are invisible and Camera.getPhoto fails with "No Activity found".
    queries = root.find('queries')
    if queries is None:
        queries = ET.Element('queries')
        root.insert(list(root).index(app), queries)

    def visible_intent(action, mime=None):
        for it in queries.findall('intent'):
            if any(x.get(a('name')) == action for x in it.findall('action')):
                return
        it = ET.SubElement(queries, 'intent')
        ET.SubElement(it, 'action', {a('name'): action})
        if mime:
            ET.SubElement(it, 'data', {a('mimeType'): mime})

    visible_intent('android.media.action.IMAGE_CAPTURE')
    visible_intent('android.intent.action.GET_CONTENT', 'image/*')
    visible_intent('android.intent.action.PICK', 'image/*')
    visible_intent('android.intent.action.VIEW')

    app.set(a('requestLegacyExternalStorage'), 'true')

    for act in app.findall('activity'):
        name = act.get(a('name'), '')
        if not name.endswith('MainActivity'):
            continue
        act.set(a('launchMode'), 'singleTask')
        has_view = any(
            any(action.get(a('name')) == 'android.intent.action.VIEW' for action in filt.findall('action'))
            for filt in act.findall('intent-filter')
        )
        if not has_view:
            filt = ET.SubElement(act, 'intent-filter')
            ET.SubElement(filt, 'action', {a('name'): 'android.intent.action.VIEW'})
            ET.SubElement(filt, 'category', {a('name'): 'android.intent.category.DEFAULT'})
            ET.SubElement(filt, 'category', {a('name'): 'android.intent.category.BROWSABLE'})
            ET.SubElement(filt, 'data', {a('scheme'): 'content'})
            ET.SubElement(filt, 'data', {a('scheme'): 'file'})
            ET.SubElement(filt, 'data', {a('mimeType'): 'application/pdf'})

    tree.write(path, encoding='utf-8', xml_declaration=True)
    print(open(path, encoding='utf-8').read())


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'android/app/src/main/AndroidManifest.xml')
