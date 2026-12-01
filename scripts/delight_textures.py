"""색상 텍스처에 그려진 음영을 걷어내고, 색을 레퍼런스에 맞춘다. Blender 안에서 실행한다.

항상 원본 텍스처(Image Texture 노드에 연결된 원본 이름)를 읽으므로 여러 번 실행해도 누적되지 않는다.
보정본은 assets/textures_ref/ 에 저장하고 재질에 연결한다.
"""
import os

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(bpy.data.filepath))
OUT_DIR = os.path.join(ROOT, "assets", "textures_ref")
PARTS = ["head", "body", "arm_L", "arm_R", "tail", "foot_L", "foot_R", "tie"]
CLASSES = ["fur", "cream", "brown"]
STRENGTH = 0.85  # 1.0이면 넓은 음영을 전부 제거
TARGET_PERCENTILE = 65  # 기준색: 밝기 상위 쪽(빛을 받은 쪽) 색
# 흐림 반경(1024px 기준). 갈색은 눈·입을 남기려고 넓게 잡는다.
SIGMA = {"fur": 5.0, "cream": 8.0, "brown": 22.0}
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
# 레퍼런스에 맞추는 색 보정: 색 종류별 선형 RGB 배율.
# 웹의 조명(LOOK_CONFIG)에서 렌더한 색과 레퍼런스를 비교해 구한 값이라, 조명을 바꾸면 다시 맞춰야 한다.
REF_GAIN = {
    "fur": (0.8723, 0.9848, 1.0610),
    "cream": (1.2668, 1.0350, 1.0950),
    "brown": (0.7902, 1.2090, 1.5200),
}


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)


def match_reference(rgb, weights):
    """weights는 원본에서 구한 색 종류별 가중치라 경계가 부드럽게 섞인다."""
    gains = globals().get("REF_GAIN_OVERRIDE", REF_GAIN)
    scale = np.ones_like(rgb)
    for c in CLASSES:
        scale += weights[c][..., None] * (np.array(gains[c], np.float32) - 1)
    return np.clip(to_srgb(to_linear(rgb) * scale), 0, 1).astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def class_weights(px):
    """sRGB 값에서 색 종류별 가중치(0~1)를 만든다. 경계는 부드럽게 섞는다."""
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    sat = (r - b) / np.maximum(r, 1e-4)
    hue = (g - b) / np.maximum(r - b, 1e-4)  # 크림색은 노란 쪽이라 값이 크다
    valid = smooth(0.10, 0.18, r)  # 검은 빈 공간 제외
    red = 1 - smooth(0.34, 0.46, g / np.maximum(r, 1e-4))  # 넥타이 빨간 띠
    lum = px @ LUM
    white = smooth(0.80, 0.90, lum) * (1 - smooth(0.05, 0.10, sat))  # 눈 하이라이트
    keep = valid * (1 - red) * (1 - white)
    brown = smooth(0.40, 0.50, sat)
    # 측정값: 털의 hue는 대부분 0.33 이하, 크림색은 대부분 0.37 이상
    cream = (1 - brown) * smooth(0.325, 0.385, hue) * smooth(0.40, 0.50, lum)
    fur = np.clip(1 - brown - cream, 0, 1)
    return {"fur": fur * keep, "cream": cream * keep, "brown": brown * keep}


def box(a, r, axis):
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
    n = a.shape[axis]
    hi = np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, range(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)


def blur(a, sigma):
    r = max(1, int(round(sigma)))
    for _ in range(3):
        a = box(box(a, r, 0), r, 1)
    return a


# 앞머리(머리 윗부분의 갈색)의 모양.
# 원본 텍스처는 앞머리 뒤쪽이 털색으로 서서히 옅어지는 그라데이션이라, 색으로 나누면
# 허연 반점과 지글거리는 경계가 생긴다. 그래서 이 구역은 3D 위치로 지정해 갈색으로 채운다.
# 좌표는 머리를 위에서 비스듬히 본 직교 투영(800px) 기준이다.
CAP_OUTLINE = [
    # 두 귀 사이의 뒤쪽 끝(왼쪽 → 오른쪽)
    (322, 378), (340, 370), (360, 365), (380, 362.5), (400, 362), (420, 362.5), (440, 365), (460, 370), (478, 378),
    # 오른쪽 귀 아래를 따라 원본의 옆선으로
    (495, 387), (512, 391), (530, 391), (555, 393), (567, 396), (582, 419), (600, 447), (617, 477), (632, 511),
    (642, 540), (643, 556),
    # 아래쪽은 이미 갈색이라 가로로 닫는다.
    (157, 556), (158, 540), (168, 511), (183, 479), (200, 447), (219, 420), (235, 397), (250, 394), (270, 392),
    (293, 389), (307, 386),
]
CAP_VIEW_TARGET = np.array([0.0, -0.02, 0.84])  # Blender 좌표(원점 정렬 후, 오브젝트의 월드 좌표)
CAP_VIEW_DIR = np.array([0.0, -0.45, 0.9]) / np.linalg.norm([0.0, -0.45, 0.9])
CAP_VIEW_SCALE = 0.62
CAP_FEATHER = 1.6  # 경계를 부드럽게 섞는 폭(투영 px)


def signed_distance(points, polygon):
    """다각형 안이 +, 밖이 -인 거리"""
    poly = np.array(polygon, np.float64)
    a, b = poly, np.roll(poly, -1, axis=0)
    inside = np.zeros(len(points), bool)
    best = np.full(len(points), np.inf)
    px, py = points[:, 0], points[:, 1]
    for (ax, ay), (bx, by) in zip(a, b):
        dx, dy = bx - ax, by - ay
        t = np.clip(((px - ax) * dx + (py - ay) * dy) / max(dx * dx + dy * dy, 1e-12), 0, 1)
        best = np.minimum(best, np.hypot(px - ax - t * dx, py - ay - t * dy))
        if ay != by:
            cross = ((ay > py) != (by > py)) & (px < ax + (py - ay) * dx / dy)
            inside ^= cross
    return np.where(inside, best, -best)


def cap_masks(obj, width, height):
    """앞머리를 칠할 비율(alpha)과, 색을 가져올 앞머리 아랫부분(sample)을 텍스처 좌표로 만든다."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    uv = mesh.uv_layers.active.data
    world = np.array(obj.matrix_world)
    right = np.array([1.0, 0.0, 0.0])
    up = np.cross(CAP_VIEW_DIR, right)
    alpha = np.zeros((height, width), np.float32)
    pad_alpha = np.zeros_like(alpha)
    covered = np.zeros((height, width), bool)
    sample = np.zeros((height, width), bool)
    for tri in mesh.loop_triangles:
        t = np.array([uv[i].uv[:] for i in tri.loops]) * (width, height) - 0.5
        lo = np.maximum(np.floor(t.min(0) - 2).astype(int), 0)
        hi = np.minimum(np.ceil(t.max(0) + 2).astype(int), (width - 1, height - 1))
        if np.any(hi < lo):
            continue
        e1, e2 = t[1] - t[0], t[2] - t[0]
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-9:
            continue
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        x, y = gx.ravel(), gy.ravel()
        rx, ry = x - t[0, 0], y - t[0, 1]
        w1 = (rx * e2[1] - ry * e2[0]) / det
        w2 = (e1[0] * ry - e1[1] * rx) / det
        w = np.stack([1 - w1 - w2, w1, w2], axis=1)
        # 삼각형에서 몇 px 밖인지: 꼭짓점 반대편 변까지의 거리로 환산한다.
        lengths = np.array([np.linalg.norm(t[2] - t[1]), np.linalg.norm(t[0] - t[2]), np.linalg.norm(t[1] - t[0])])
        outside = (-w * abs(det) / np.maximum(lengths, 1e-9)).max(axis=1)
        inner = outside <= 0.01
        near = outside <= 2.0
        if not near.any():
            continue
        covered[y[inner], x[inner]] = True

        corners = np.array([mesh.vertices[i].co[:] for i in tri.vertices])
        corners = corners @ world[:3, :3].T + world[:3, 3]
        normal = np.cross(corners[1] - corners[0], corners[2] - corners[0])
        normal /= max(np.linalg.norm(normal), 1e-12)
        if corners[:, 2].min() < 0.75 or normal @ CAP_VIEW_DIR < 0.15:
            continue
        position = np.clip(w[near], -0.2, 1.2) @ corners - CAP_VIEW_TARGET
        screen = np.stack(
            [400 + position @ right / CAP_VIEW_SCALE * 800, 400 - position @ up / CAP_VIEW_SCALE * 800], axis=1
        )
        if screen[:, 0].max() < 150 or screen[:, 0].min() > 650 or screen[:, 1].max() < 355 or screen[:, 1].min() > 610:
            continue
        a = np.clip(0.5 + signed_distance(screen, CAP_OUTLINE) / CAP_FEATHER, 0, 1).astype(np.float32)
        nx, ny, ni = x[near], y[near], inner[near]
        alpha[ny[ni], nx[ni]] = np.maximum(alpha[ny[ni], nx[ni]], a[ni])
        pad_alpha[ny[~ni], nx[~ni]] = np.maximum(pad_alpha[ny[~ni], nx[~ni]], a[~ni])
        band = ni & (screen[:, 1] > 562) & (screen[:, 1] < 600) & (screen[:, 0] > 300) & (screen[:, 0] < 500)
        sample[ny[band], nx[band]] = True
    # 텍스처 조각의 바깥 여백까지 칠해 이음선이 보이지 않게 한다. 다른 삼각형의 영역은 건드리지 않는다.
    return np.where(covered, alpha, pad_alpha), sample


def paint_cap(rgb, obj):
    height, width = rgb.shape[:2]
    alpha, sample = cap_masks(obj, width, height)
    color = np.median(rgb[sample], axis=0)
    print("cap", "painted texels", int((alpha > 0.5).sum()), "sample", int(sample.sum()), "color", (color * 255).round().astype(int).tolist())
    return (rgb * (1 - alpha[..., None]) + color * alpha[..., None]).astype(np.float32)


def base_color_node(part):
    mat = bpy.data.objects[part].data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    return bsdf.inputs["Base Color"].links[0].from_node


def read(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[:, :, :3].copy()


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    sources = {}
    for part in PARTS:
        node = base_color_node(part)
        # 원본 이미지 이름을 재질에 기록해 두고 항상 원본에서 시작한다.
        name = node.get("original_image", node.image.name)
        node["original_image"] = name
        img = bpy.data.images[name]
        img.use_fake_user = True
        sources[part] = (node, img, read(img))

    # 모든 파츠가 공유하는 기준색
    pool = {c: [] for c in CLASSES}
    for _, _, px in sources.values():
        step = max(1, px.shape[0] // 512)
        small = px[::step, ::step]
        weights = class_weights(small)
        for c in CLASSES:
            pool[c].append(small[weights[c] > 0.9])
    targets = {}
    for c in CLASSES:
        colors = np.concatenate(pool[c])
        lum = colors @ LUM
        lo, hi = np.percentile(lum, [TARGET_PERCENTILE - 5, TARGET_PERCENTILE + 5])
        targets[c] = np.median(colors[(lum >= lo) & (lum <= hi)], axis=0)
        print("target", c, (targets[c] * 255).round().astype(int).tolist())

    for part, (node, img, px) in sources.items():
        scale = px.shape[0] / 1024
        weights = class_weights(px)
        out = px.copy()
        delta = np.zeros_like(px)
        for c in CLASSES:
            w = weights[c]
            core = (w > 0.6).astype(np.float32)
            if core.sum() < 16:
                continue
            sigma = max(1.5, SIGMA[c] * scale)
            num = blur(px * core[..., None], sigma)
            den = blur(core, sigma)[..., None]
            local = np.where(den > 1e-4, num / np.maximum(den, 1e-4), targets[c])
            gain = np.clip(targets[c] / np.maximum(local, 0.05), 0.75, 2.2) ** STRENGTH
            delta += w[..., None] * (px * gain - px)
        out = match_reference(np.clip(out + delta, 0, 1), weights)
        if part == "head":
            out = paint_cap(out, bpy.data.objects[part])

        h, w_ = out.shape[:2]
        new_name = f"{part}_basecolor_ref"
        old = bpy.data.images.get(new_name)
        tmp = bpy.data.images.new(new_name + "_tmp", w_, h, alpha=False)
        tmp.pixels.foreach_set(np.dstack([out, np.ones((h, w_), np.float32)]).ravel())
        path = os.path.join(OUT_DIR, new_name + ".jpg")
        tmp.filepath_raw = path
        tmp.file_format = "JPEG"
        tmp.save(quality=95)
        bpy.data.images.remove(tmp)
        new = bpy.data.images.load(path, check_existing=False)
        new.pack()
        node.image = new
        if old:
            bpy.data.images.remove(old)
        new.name = new_name
        print(part, "done", w_, h)


main()
