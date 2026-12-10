from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random
F='/usr/share/fonts/truetype/google-fonts/ofl/'
def font(n,s): return ImageFont.truetype(F+n,s)
def sheet(path, lines, fnt, size=34, w=900, bg=(255,255,255), noise=0, blur=0, rot=0):
    h=60+len(lines)*(size+22)
    im=Image.new('RGB',(w,h),bg); d=ImageDraw.Draw(im); f=font(fnt,size)
    y=30
    for l in lines:
        d.text((40,y),l,fill=(20,20,60),font=f); y+=size+22
    if rot: im=im.rotate(rot,expand=True,fillcolor=bg)
    if blur: im=im.filter(ImageFilter.GaussianBlur(blur))
    if noise:
        px=im.load()
        for _ in range(noise):
            x=random.randrange(im.width); y=random.randrange(im.height); px[x,y]=(random.randrange(255),)*3
    im.save(path)
P='roboto/Roboto[wdth,wght].ttf'
import os
print(os.listdir(F+'roboto'))

R='roboto/Roboto[wdth,wght].ttf'; C='comicrelief/ComicRelief-Regular.ttf'
random.seed(4)
# 1 printed single class student list
sheet('img/1_printed_class3.png',['Class 3','1. Aarav Sharma','2. Diya Patel','3. Kabir Singh','4. Meera Iyer','5. Rohan Gupta','6. Sana Khan'],R)
# 2 handwriting-like
sheet('img/2_hand_class4.png',['Class 4','1 Ananya Rao','2 Vihaan Mehta','3 Ishita Joshi','4 Arjun Nair'],C,size=38,rot=1.5)
# 3 multi-class
sheet('img/3_multi.png',['Class 5','1. Tara Menon','2. Yash Kapoor','','Class 6','1. Nisha Verma','2. Dev Malhotra','3. Riya Bose'],R)
# 4 teacher list
sheet('img/4_teachers.png',['Teachers','Mrs. Kavita Rao - Maths','Mr. Sunil Das - Science','Ms. Pooja Shah - English'],R)
# 5 unclear/noisy
sheet('img/5_unclear.png',['Class 7','1. Farhan Ali','2. Lakshmi Pillai','3. Om Prakash'],R,noise=6000,blur=1.6)
# 6 duplicate of existing names + new
sheet('img/6_dups.png',['Class 3','1. Aarav Sharma','2. Aarav Sharma','3. Zoya Ahmed'],R)
# 7 existing IDs
sheet('img/7_ids.png',['Class 8','STU-2026-0900 Kiran Rao','STU-2026-0901 Leela Das'],R)
