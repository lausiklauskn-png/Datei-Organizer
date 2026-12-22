#!/usr/bin/env python3
"""Nur Messung (0.4.53 Handy-Ränder): Datei-Organizer hochkant, quer und im freien Fenster ansehen, alter Stand (0.4.52) gegen neuen. Nur über adb und die
sichtbare Oberfläche. Aufruf: raender-messen.py <Name> <alt.apk> <neu.apk>; der neue Stand muss frei sein. Bilder als base64 im Protokoll."""
import re, subprocess, sys, time, base64, pathlib
import xml.etree.ElementTree as ET
name, alt, neu = sys.argv[1:4]; APP = 'de.familyprojekt.dateiorganizer.debug'; AKT = APP + '/de.familyprojekt.dateiorganizer.MainActivity'
aus = pathlib.Path('work/raender') / name; aus.mkdir(parents=True, exist_ok=True); fehler = []
def adb(*a, roh=False, muss=True, zeit=120):
    r = subprocess.run(['adb', *map(str, a)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=zeit)
    if r.returncode and muss: raise RuntimeError(' '.join(map(str, a[:4])) + ': ' + (r.stdout + r.stderr).decode(errors='replace')[-800:])
    return r.stdout if roh else r.stdout.decode(errors='replace')
def kasten(n): return tuple(map(int, re.findall(r'-?\d+', n.get('bounds'))))
def baum():
    for _ in range(6):
        adb('shell', 'uiautomator', 'dump', '/sdcard/r.xml', muss=False)
        try: return ET.fromstring(adb('exec-out', 'cat', '/sdcard/r.xml'))
        except Exception: time.sleep(2)
    raise RuntimeError('keine Ansicht')
def leisten():
    t = adb('shell', 'dumpsys', 'window', 'displays') + adb('shell', 'dumpsys', 'window', 'windows'); r = {}
    for art, k in re.findall(r'(?:type=|mType=)?(?:ITYPE_)?(statusBars|navigationBars|STATUS_BAR|NAVIGATION_BAR)[^\n]*?(?:frame=|mFrame=)(\[[-\d]+,[-\d]+\]\[[-\d]+,[-\d]+\])', t):
        r.setdefault('oben' if 'tatus' in art or 'STATUS' in art else 'unten', tuple(map(int, re.findall(r'-?\d+', k))))
    return r
def bild(n):
    p = aus / (n + '.png'); p.write_bytes(adb('exec-out', 'screencap', '-p', roh=True)); j = p.with_suffix('.jpg')
    subprocess.run(['convert', str(p), '-resize', '45%', '-quality', '65', str(j)], check=True); print('BILD-ANFANG %s-%s.jpg' % (name, n))
    b = base64.b64encode(j.read_bytes()).decode(); print('\n'.join('BILD ' + b[i:i + 900] for i in range(0, len(b), 900))); print('BILD-ENDE', flush=True)
def messen(stand, lage):
    time.sleep(3); kopf = web = leiste = None
    for _ in range(12):
        w = baum(); knoten = [n for n in w.iter('node')]
        web = next((kasten(n) for n in knoten if n.get('class') == 'android.webkit.WebView' and n.get('package') == APP), None)
        leiste = next((kasten(n) for n in knoten if n.get('resource-id') in ('android:id/caption', 'com.android.systemui:id/desktop_mode_caption')), None)
        kopf = next((kasten(n) for n in knoten if n.get('package') == APP and re.match(r'(Datei-Organizer|Weitere Knöpfe|Drucken|Einstellungen)', (n.get('text') or n.get('content-desc') or ''))and n.get('class') != 'android.webkit.WebView' and kasten(n)[3] > kasten(n)[1]), None)
        if web and kopf: break
        time.sleep(4)
    l = leisten(); m = []
    if not web or not kopf: m.append('Oberfläche nicht gefunden')
    else:
        if lage != 'frei':
            if 'oben' in l and l['oben'][3] and kopf[1] < l['oben'][3]: m.append('Kopf unter der Statusleiste')
            u = l.get('unten')
            if u and u[2] > u[0] and web[0] < u[2] and web[2] > u[0] and web[1] < u[3] and web[3] > u[1]: m.append('Seite unter den Handy-Tasten')
        elif leiste and kopf[1] < leiste[3]: m.append('Kopf unter der Fensterleiste um %d px' % (leiste[3] - kopf[1]))
    print('MESSUNG %s · %s · %s · Seite %s · Kopf %s · Fensterleiste %s · Leisten %s · %s' % (name, stand, lage, web, kopf, leiste, l, ' | '.join(m) or 'frei'), flush=True)
    bild(stand + '-' + lage)
    if stand == 'neu' and m: fehler.append(lage + ': ' + ' | '.join(m))
adb('shell', 'settings', 'put', 'global', 'enable_freeform_support', 1); adb('shell', 'settings', 'put', 'global', 'force_resizable_activities', 1)
adb('reboot'); time.sleep(8); adb('wait-for-device', zeit=240)
while adb('shell', 'getprop', 'sys.boot_completed', muss=False).strip() != '1': time.sleep(3)
time.sleep(25); adb('shell', 'input', 'keyevent', 82); adb('shell', 'cmd', 'overlay', 'enable-exclusive', '--category', 'com.android.internal.systemui.navbar.threebutton', muss=False)
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', 0)
for stand, apk in (('alt', alt), ('neu', neu)):
    adb('uninstall', APP, muss=False); adb('install', '-r', '-t', '-d', apk, zeit=300)
    for lage, dreh in (('hoch', 0), ('quer', 1)):
        adb('shell', 'settings', 'put', 'system', 'user_rotation', dreh); time.sleep(2); adb('shell', 'am', 'start', '-W', '-n', AKT); messen(stand, lage)
    adb('shell', 'settings', 'put', 'system', 'user_rotation', 0); adb('shell', 'am', 'force-stop', APP); time.sleep(2)
    adb('shell', 'am', 'start', '-W', '--windowingMode', 5, '-n', AKT); time.sleep(4)
    nr = re.search(r'[Tt]ask(?:Id=|\{\w+ #| id #?|#)?(\d+)[^\n]*' + re.escape(APP), adb('shell', 'am', 'stack', 'list', muss=False) + adb('shell', 'dumpsys', 'activity', 'activities'))
    print('Aufgabe', nr and nr.group(1)); 
    if nr: print(adb('shell', 'am', 'task', 'resize', nr.group(1), 120, 220, 1000, 1500, muss=False))
    messen(stand, 'frei'); adb('shell', 'am', 'force-stop', APP)
print('ERGEBNIS %s: %s' % (name, 'neuer Stand frei' if not fehler else 'ROT ' + ' / '.join(fehler))); sys.exit(1 if fehler else 0)
