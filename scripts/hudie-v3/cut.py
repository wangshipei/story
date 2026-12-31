"""Extract strips from a vertical 4-up Scope storyboard."""
from pathlib import Path
import subprocess,sys
folder = Path('frames')
folder.mkdir(exist_ok=True)
for page in sys.argv[1:]:
    w,h = map(int,subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=width,height','-of','csv=p=0',page]).split(b','))
    for i in range(4):
        n = 4*'ABCD'.index(Path(page).stem) + i + 1
        top = round(i*h/4)+3
        bottom = round((i+1)*h/4)-3
        height=bottom-top
        width=min(w, round(height*1920/804))
        print(n, width,height,top,bottom)
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',page,'-vf',f'crop={width}:{height}:{(w-width)//2}:{top}:exact=1','-frames:v','1',str(folder/f'{n:02}.png')],check=True)
