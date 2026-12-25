import re
p='/tmp/claude-0/s/322258258776/scratchpad/s104b/cap/App.tsx'
s=open(p).read()
s,n=re.subn(r'<NavigationContainer\n.*?onReady=\{\(\) => setNavigationReady\(true\)\}\n\s*>','<NavigationContainer theme={navigationTheme} ref={(r) => { (globalThis as any).__nav = r; }}>',s,flags=re.S)
assert n==1
open(p,'w').write(s)
p='/tmp/claude-0/s/322258258776/scratchpad/s104b/cap/src/components/Text.tsx'
s=open(p).read()
s=s.replace("PixelRatio.getFontScale()","FS").replace("const LARGE_TEXT_SCALE","const FS = Number(globalThis.localStorage?.getItem('fs') ?? 1);\nconst LARGE_TEXT_SCALE",1)
a="style={[{ fontFamily: familyFor(flat.fontWeight) }, style]}"
assert a in s
s=s.replace(a,"style={[{ fontFamily: familyFor(flat.fontWeight) }, style, FS > 1 && { fontSize: (flat.fontSize ?? 14) * Math.min(FS, rest.maxFontSizeMultiplier ?? 2), ...(flat.lineHeight ? { lineHeight: flat.lineHeight * Math.min(FS, 2) } : null) }]}")
open(p,'w').write(s)
