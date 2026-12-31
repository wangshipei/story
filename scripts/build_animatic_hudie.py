#!/usr/bin/env python3
"""
《蝴蝶》（照常 · 001）v2 完整首尾闭环连续剧情版：
18 镜动态分镜（Animatic）、带字幕静帧与 SRT 字幕统一构建管线
- 自动读取 18 张审定无字原画（storyboard/hudie/01..18*.jpg）
- 生成：
  1. storyboard/hudie/subtitled-frames/*.jpg（1920x1080 极细宋体带字幕静帧；镜 09 无字幕纯画面）
  2. site/media/hudie/raw/01..18.jpg（960x540 无字原画缩略图）
  3. site/media/hudie/sub/01..18.jpg（960x540 带字幕缩略图）
  4. site/media/hudie/poster.jpg（1344x756 前台放映厅封面，取自镜 06）
  5. storyboard/hudie/蝴蝶-字幕.srt & site/media/hudie/subtitles.srt（19 条标准 SRT：17 有字镜 + BLACK + END）
  6. storyboard/hudie/蝴蝶-动态分镜带字幕.mp4（1080p 30fps 母片，86.0s）
  7. site/media/hudie/animatic-web.mp4（Web 流媒体优化版，faststart）
"""

import math
import re
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSET_DIR = ROOT / "storyboard" / "hudie"
SUB_FRAME_DIR = ASSET_DIR / "subtitled-frames"
OUT_MEDIA = ROOT / "site" / "media" / "hudie"
OUT_RAW = OUT_MEDIA / "raw"
OUT_SUB = OUT_MEDIA / "sub"

for d in (SUB_FRAME_DIR, OUT_RAW, OUT_SUB):
    d.mkdir(parents=True, exist_ok=True)

FONT_PATH = "/System/Library/Fonts/Supplemental/Songti.ttc"
FONT_LIGHT_IDX = 3  # Songti SC Light

W, H = 1920, 1080
FPS = 30
TOTAL_DUR = 86.0
TOTAL_FRAMES = int(round(TOTAL_DUR * FPS))
BG_RGB = (14, 15, 18)

# v2 完整首尾闭环 5 幕 18 镜 + 2.6s 黑屏停顿时间轴（总片长 86.0s）
SHOTS = [
    dict(num="01", file="01-第一幕-暖灯木桌共数请帖.jpg", start=3.00, end=7.80,
         chapter="01  ·  下个月十六", subtitle="请帖上周刚印好，日期是下个月十六。",
         zoom=(1.01, 1.06), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.55),
    dict(num="02", file="02-第一幕-玄关鹅黄裙回眸理发.jpg", start=7.80, end=12.20,
         chapter=None, subtitle="她穿了件鹅黄色的裙子，伞是白的。",
         zoom=(1.01, 1.06), pan=((0.49, 0.50), (0.51, 0.50)), xfade=0.45),
    dict(num="03", file="03-第一幕-夜雨骤至共躲旧檐.jpg", start=12.20, end=16.80,
         chapter=None, subtitle="夜很黑，路灯坏了两盏，雨把剩下的光也淋得很暗。",
         zoom=(1.05, 1.01), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.50),

    dict(num="04", file="04-第二幕-檐下指路对面暖店.jpg", start=16.80, end=21.40,
         chapter="02  ·  屋檐下", subtitle="她说去对面买两瓶热牛奶，让我在屋檐下等。",
         zoom=(1.01, 1.06), pan=((0.49, 0.50), (0.51, 0.50)), xfade=0.45),
    dict(num="05", file="05-第二幕-撑开白伞回头浅笑.jpg", start=21.40, end=25.00,
         chapter=None, subtitle="整条街，",
         zoom=(1.01, 1.06), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.40),
    dict(num="06", file="06-第二幕-漆黑斑马线唯一亮色.jpg", start=25.00, end=29.60,
         chapter=None, subtitle="只有她是亮的。",
         zoom=(1.06, 1.00), pan=((0.50, 0.51), (0.50, 0.50)), xfade=0.45),
    dict(num="07", file="07-第二幕-提着热奶重踏马路中央.jpg", start=29.60, end=33.80,
         chapter=None, subtitle="她走到马路中间。",
         zoom=(1.01, 1.07), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.40),

    dict(num="08", file="08-第三幕-黑暗拐角车灯骤冲.jpg", start=33.80, end=37.60,
         chapter="03  ·  蝴蝶", subtitle="一道车灯从黑里冲出来，很快，比她还亮。",
         zoom=(1.01, 1.08), pan=((0.49, 0.50), (0.51, 0.50)), shake=1.0, xfade=0.14),
    dict(num="09", file="09-第三幕-檐下骤僵扑出半步.jpg", start=37.60, end=40.00,
         chapter=None, subtitle=None,
         zoom=(1.02, 1.08), pan=((0.50, 0.50), (0.50, 0.49)), shake=1.4, xfade=0.10),
    dict(num="10", file="10-第三幕-雨夜急刹惨白水痕.jpg", start=40.00, end=43.40,
         chapter=None, subtitle="刹车声没能停在她前面。",
         zoom=(1.02, 1.07), pan=((0.49, 0.50), (0.51, 0.50)), shake=1.8, xfade=0.12),
    dict(num="11", file="11-第三幕-白伞上翻鹅黄如蝶.jpg", start=43.40, end=48.60,
         chapter=None, subtitle="伞向上一翻，那一点亮跟着轻了一下，像一只蝴蝶，飞进黑里，",
         zoom=(1.05, 1.00), pan=((0.50, 0.52), (0.50, 0.48)), xfade=0.25, fade_out=0.65),

    # 48.60 - 51.20 留白黑屏 2.6s：不肯再落回来了。
    dict(num="12", file="12-第四幕-雨夜红绿灯照常变绿.jpg", start=51.20, end=55.40,
         chapter="04  ·  照常", subtitle="红绿灯照常在变，雨没有停。",
         zoom=(1.01, 1.05), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.20),
    dict(num="13", file="13-第四幕-淋雨走向倒地白伞.jpg", start=55.40, end=59.00,
         chapter=None, subtitle="我走过去，",
         zoom=(1.01, 1.06), pan=((0.49, 0.50), (0.51, 0.50)), xfade=0.45),
    dict(num="14", file="14-第四幕-蹲身平静收好白伞.jpg", start=59.00, end=63.40,
         chapter=None, subtitle="把伞捡起来，收好。",
         zoom=(1.01, 1.06), pan=((0.50, 0.50), (0.50, 0.49)), xfade=0.45),
    dict(num="15", file="15-第四幕-街头有人塞来两瓶热奶.jpg", start=63.40, end=67.80,
         chapter=None, subtitle="那两瓶牛奶，后来有人塞到我手里。",
         zoom=(1.01, 1.05), pan=((0.49, 0.50), (0.51, 0.50)), xfade=0.45),

    dict(num="16", file="16-第五幕-暗室归家伞奶置请帖旁.jpg", start=67.80, end=72.80,
         chapter="05  ·  温热", subtitle="我原本每天都数一遍。",
         zoom=(1.05, 1.01), pan=((0.50, 0.50), (0.50, 0.50)), xfade=0.55),
    dict(num="17", file="17-第五幕-暗光轻手合上请帖十六.jpg", start=72.80, end=76.40,
         chapter=None, subtitle="现在不数了。",
         zoom=(1.01, 1.06), pan=((0.50, 0.50), (0.49, 0.50)), xfade=0.40),
    dict(num="18", file="18-第五幕-暗夜掌心捧住温热牛奶.jpg", start=76.40, end=81.40,
         chapter=None, subtitle="还是温的。",
         zoom=(1.01, 1.05), pan=((0.50, 0.51), (0.50, 0.49)), xfade=0.50, fade_out=0.85),
]

BLACK_TEXT = "不肯再落回来了。"
END_LINES = ("天塌下来的那天", "红绿灯照常在变")

SEGMENTS = (
    [dict(id="OPEN", type="opencard", start=0.00, end=3.00, fade_in=0.70, fade_out=0.50)]
    + [dict(id=f"S{s['num']}", type="shot", **s) for s in SHOTS[:11]]
    + [dict(id="BLACK", type="blackcard", start=48.60, end=51.20, fade_in=0.45, fade_out=0.50)]
    + [dict(id=f"S{s['num']}", type="shot", **s) for s in SHOTS[11:]]
    + [dict(id="END", type="endcard", start=81.40, end=TOTAL_DUR, fade_in=0.80, fade_out=1.00)]
)


def ease_in_out(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3.0 - 2.0 * u)


def fmt_srt_time(sec):
    ms_total = int(round(sec * 1000))
    hrs = ms_total // 3_600_000
    ms_total %= 3_600_000
    mins = ms_total // 60_000
    ms_total %= 60_000
    secs = ms_total // 1000
    ms = ms_total % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def build_srt():
    entries = []
    idx = 1
    for seg in SEGMENTS:
        st = seg["type"]
        if st == "shot":
            lines = []
            if seg.get("chapter"):
                chap = re.sub(r"\s+", " ", seg["chapter"]).strip()
                lines.append(f"【{chap}】")
            if seg.get("subtitle"):
                lines.append(seg["subtitle"])
            if lines:
                entries.append((idx, seg["start"], seg["end"], "\n".join(lines)))
                idx += 1
        elif st == "blackcard":
            entries.append((idx, seg["start"], seg["end"], BLACK_TEXT))
            idx += 1
        elif st == "endcard":
            entries.append((idx, seg["start"], seg["end"], "\n".join(END_LINES)))
            idx += 1

    blocks = []
    for i, start, end, text in entries:
        blocks.append(f"{i}\n{fmt_srt_time(start)} --> {fmt_srt_time(end)}\n{text}")
    return "\n\n".join(blocks) + "\n"


def draw_tracked_text(draw, text, cx, cy, font, fill, tracking=5, align="center"):
    widths = [draw.textlength(ch, font=font) for ch in text]
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    x = cx - total_w / 2.0 if align == "center" else cx
    bbox = font.getbbox("蝴蝶照常01")
    text_h = bbox[3] - bbox[1]
    y = cy - text_h / 2.0 - bbox[1]
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += w + tracking


def make_text_overlay(chapter, subtitle, f_chap, f_sub):
    """生成透明文字叠层（用于静帧与动态视频共用，视觉完全统一）"""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if not chapter and not subtitle:
        return layer

    draw = ImageDraw.Draw(layer)

    # 仅在有字幕时于底部铺极柔暗渐变托住浅色字幕（无字幕纯反应镜不压暗边）
    if subtitle:
        for y in range(H - 180, H):
            a = int(112 * ((y - (H - 180)) / 180.0) ** 1.55)
            draw.line([(0, y), (W, y)], fill=(8, 8, 10, a))

    if chapter:
        draw_tracked_text(draw, chapter, 96, 86 + 2, f_chap, fill=(8, 8, 10, 175), tracking=3, align="left")
        draw_tracked_text(draw, chapter, 96, 86, f_chap, fill=(242, 240, 234, 224), tracking=3, align="left")

    if subtitle:
        cy = H - 70
        draw_tracked_text(draw, subtitle, W / 2, cy + 2, f_sub, fill=(8, 8, 10, 210), tracking=6, align="center")
        draw_tracked_text(draw, subtitle, W / 2, cy, f_sub, fill=(248, 245, 238, 246), tracking=6, align="center")

    return layer


def render_shot_frame(img_pil, u, zoom_rng, pan_rng, shake=0.0, frame_idx=0):
    iw, ih = img_pil.size
    z = zoom_rng[0] + (zoom_rng[1] - zoom_rng[0]) * u
    px = pan_rng[0][0] + (pan_rng[1][0] - pan_rng[0][0]) * u
    py = pan_rng[0][1] + (pan_rng[1][1] - pan_rng[0][1]) * u
    if shake > 0.0:
        px += (math.sin(frame_idx * 0.67) * 0.5 + math.sin(frame_idx * 1.43) * 0.5) * (shake / iw)
        py += (math.cos(frame_idx * 0.83) * 0.5 + math.sin(frame_idx * 1.29) * 0.5) * (shake / ih)

    crop_w = iw / z
    crop_h = ih / z
    cx = max(crop_w / 2.0, min(iw - crop_w / 2.0, px * iw))
    cy = max(crop_h / 2.0, min(ih - crop_h / 2.0, py * ih))
    box = (cx - crop_w / 2.0, cy - crop_h / 2.0, cx + crop_w / 2.0, cy + crop_h / 2.0)

    sx = (box[2] - box[0]) / W
    sy = (box[3] - box[1]) / H
    out = img_pil.transform(
        (W, H),
        Image.Transform.AFFINE,
        (sx, 0.0, box[0], 0.0, sy, box[1]),
        resample=Image.Resampling.BICUBIC,
    )
    return np.asarray(out, dtype=np.float32)


def make_card(kind, f_title, f_open_sub, f_black, f_end):
    bg = Image.new("RGB", (W, H), BG_RGB)
    draw = ImageDraw.Draw(bg)
    if kind == "opencard":
        draw_tracked_text(draw, "蝴蝶", W / 2, H / 2, f_title, fill=(238, 236, 230), tracking=34)
        draw_tracked_text(draw, "照常 · 001", W / 2, H / 2 + 62, f_open_sub, fill=(165, 162, 154), tracking=8)
    elif kind == "blackcard":
        draw_tracked_text(draw, BLACK_TEXT, W / 2, H / 2, f_black, fill=(236, 234, 228), tracking=10)
    elif kind == "endcard":
        draw_tracked_text(draw, END_LINES[0], W / 2, H / 2 - 36, f_end, fill=(232, 230, 224), tracking=16)
        draw_tracked_text(draw, END_LINES[1], W / 2, H / 2 + 34, f_end, fill=(232, 230, 224), tracking=16)
    return np.asarray(bg, dtype=np.float32)


def main():
    f_title = ImageFont.truetype(FONT_PATH, 62, index=FONT_LIGHT_IDX)
    f_open_sub = ImageFont.truetype(FONT_PATH, 20, index=FONT_LIGHT_IDX)
    f_black = ImageFont.truetype(FONT_PATH, 38, index=FONT_LIGHT_IDX)
    f_end = ImageFont.truetype(FONT_PATH, 40, index=FONT_LIGHT_IDX)
    f_chap = ImageFont.truetype(FONT_PATH, 24, index=FONT_LIGHT_IDX)
    f_sub = ImageFont.truetype(FONT_PATH, 35, index=FONT_LIGHT_IDX)

    print("▶ 正在生成 18 镜无字缩略图、带字幕静帧、放映封面与 SRT 字幕...")
    raw_imgs = {}
    overlays = {}

    for s in SHOTS:
        src = ASSET_DIR / s["file"]
        if not src.exists():
            raise FileNotFoundError(f"缺少分镜原画：{src}")
        im = Image.open(src).convert("RGB")
        raw_imgs[f"S{s['num']}"] = im

        # 1. site/media/hudie/raw/NN.jpg (960x540)
        im.resize((960, 540), Image.Resampling.LANCZOS).save(OUT_RAW / f"{s['num']}.jpg", quality=88, optimize=True)

        # 2. 前台放映厅封面 poster.jpg（1344x756，取自镜 06）
        if s["num"] == "06":
            poster_im = im if im.size == (1344, 756) else im.resize((1344, 756), Image.Resampling.LANCZOS)
            poster_im.save(OUT_MEDIA / "poster.jpg", quality=90, optimize=True)

        # 3. 带字幕静帧 1920x1080 + 960x540
        ov = make_text_overlay(s["chapter"], s["subtitle"], f_chap, f_sub)
        arr_ov = np.asarray(ov, dtype=np.float32)
        overlays[f"S{s['num']}"] = (arr_ov[:, :, :3], arr_ov[:, :, 3:4] / 255.0)

        base_1080 = im.resize((W, H), Image.Resampling.LANCZOS).convert("RGBA")
        merged = Image.alpha_composite(base_1080, ov).convert("RGB")
        merged.save(SUB_FRAME_DIR / s["file"], quality=90, optimize=True)
        merged.resize((960, 540), Image.Resampling.LANCZOS).save(OUT_SUB / f"{s['num']}.jpg", quality=88, optimize=True)

    # 4. 生成 SRT 字幕（两处完全一致）
    srt_content = build_srt()
    srt_story = ASSET_DIR / "蝴蝶-字幕.srt"
    srt_web = OUT_MEDIA / "subtitles.srt"
    srt_story.write_text(srt_content, encoding="utf-8")
    srt_web.write_text(srt_content, encoding="utf-8")
    print("✓ 18 镜静帧、缩略图、封面与 SRT 字幕已生成。")

    open_card = make_card("opencard", f_title, f_open_sub, f_black, f_end)
    black_card = make_card("blackcard", f_title, f_open_sub, f_black, f_end)
    end_card = make_card("endcard", f_title, f_open_sub, f_black, f_end)
    black_frame = np.broadcast_to(np.array(BG_RGB, dtype=np.float32), (H, W, 3)).copy()

    master_mp4 = ASSET_DIR / "蝴蝶-动态分镜带字幕.mp4"
    web_mp4 = OUT_MEDIA / "animatic-web.mp4"

    print(f"▶ 开始渲染 Animatic {TOTAL_FRAMES} 帧（{TOTAL_DUR:.1f}s @ {FPS}fps）...")
    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-movflags", "+faststart",
        str(master_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    def eval_seg(seg, t, fidx):
        dur = seg["end"] - seg["start"]
        u = max(0.0, min(1.0, (t - seg["start"]) / max(dur, 1e-6)))
        st = seg["type"]
        if st in ("opencard", "blackcard", "endcard"):
            card = open_card if st == "opencard" else (black_card if st == "blackcard" else end_card)
            fi = seg.get("fade_in", 0.6)
            fo = seg.get("fade_out", 0.6)
            a = 1.0
            if (t - seg["start"]) < fi:
                a *= ease_in_out((t - seg["start"]) / fi)
            if (seg["end"] - t) < fo:
                a *= ease_in_out((seg["end"] - t) / fo)
            return card * a + black_frame * (1.0 - a)

        frm = render_shot_frame(
            raw_imgs[seg["id"]], u, seg["zoom"], seg["pan"],
            shake=seg.get("shake", 0.0), frame_idx=fidx
        )
        ov_rgb, ov_a = overlays[seg["id"]]
        # 字幕柔和淡入淡出（无字幕纯反应镜 ov_a 全 0，自动跳过）
        if seg.get("chapter") or seg.get("subtitle"):
            local_t = t - seg["start"]
            rem_t = seg["end"] - t
            sa = min(1.0, max(0.0, (local_t - 0.12) / 0.28)) * min(1.0, max(0.0, (rem_t - 0.08) / 0.24))
            if sa > 0.005:
                alpha = ov_a * sa
                frm = frm * (1.0 - alpha) + ov_rgb * alpha
        fo = seg.get("fade_out", 0.0)
        if fo > 0 and (seg["end"] - t) < fo:
            k = ease_in_out((seg["end"] - t) / fo)
            frm = frm * k + black_frame * (1.0 - k)
        return frm

    for fidx in range(TOTAL_FRAMES):
        t = fidx / FPS
        cur_idx = len(SEGMENTS) - 1
        for i, s in enumerate(SEGMENTS):
            if s["start"] <= t < s["end"]:
                cur_idx = i
                break
        cur = SEGMENTS[cur_idx]
        frm = eval_seg(cur, t, fidx)

        xf = cur.get("xfade", 0.0)
        if xf > 0 and cur_idx > 0 and (t - cur["start"]) < xf:
            prev = SEGMENTS[cur_idx - 1]
            prev_frm = eval_seg(prev, prev["end"] - 0.001, fidx)
            k = ease_in_out((t - cur["start"]) / xf)
            frm = prev_frm * (1.0 - k) + frm * k

        proc.stdin.write(np.clip(frm, 0, 255).astype(np.uint8).tobytes())
        if (fidx + 1) % 500 == 0 or fidx == TOTAL_FRAMES - 1:
            print(f"  渲染进度：{fidx + 1}/{TOTAL_FRAMES} 帧 ({(fidx + 1) * 100 / TOTAL_FRAMES:.0f}%)")

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        raise RuntimeError(f"ffmpeg 渲染失败，退出码 {ret}")
    print(f"✓ Animatic 母片已生成：{master_mp4} ({master_mp4.stat().st_size / 1024 / 1024:.2f} MB)")

    print("▶ 正在生成 Animatic Web 版...")
    subprocess.run([
        "ffmpeg", "-y", "-i", str(master_mp4),
        "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "2200k", "-bufsize", "4400k",
        "-profile:v", "high", "-level", "4.1",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(web_mp4),
    ], check=True)
    print(f"✓ Animatic Web 版已生成：{web_mp4} ({web_mp4.stat().st_size / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    main()
