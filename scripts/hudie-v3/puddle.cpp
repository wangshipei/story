// Screen projection of circular gravity-capillary packets and ballistic spray.
// No image displacement. Only the reflected sky and signal respond to surface
// slopes.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>
using namespace std;
constexpr int W = 1920, H = 804, N = W * H;
float smooth(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.f, 1.f);
  return t * t * (3 - 2 * t);
}
float gauss(float x) { return expf(-x * x); }
struct Drop {
  float x, y, t, s, p;
};
struct Splash {
  float x, y, t, vx, vy, life, w, brightness;
};
struct Pixel {
  float b[3], light, water, focus;
};
int main(int argc, char **argv) {
  if (argc != 3)
    return 2;
  const int shot = atoi(argv[1]), length = atoi(argv[2]);
  mt19937 gen(53461 + shot);
  uniform_real_distribution<float> U(0, 1);
  auto random = [&]() { return U(gen); };
  vector<unsigned char> base(3 * N), result(3 * N);
  if (fread(base.data(), 1, 3 * N, stdin) != 3 * N)
    return 1;
  vector<Pixel> plate(N);
  vector<Drop> drops;
  vector<Splash> spray;
  auto wave = [&](float x, float y, float t, float s, float p, int count) {
    drops.push_back({x, y, t, s, p});
    for (int i = 0; i < count; i++) {
      float v = s * (220 + 690 * random()), vx = (random() - .45f) * s * 780;
      spray.push_back({x, y, t + random() * .025f, vx, v, v / 3100.f / s,
                       s * (.8f + random() * 1.9f),
                       (.2f + .8f * random()) * (p > 2 ? 86 : 54)});
    }
  };
  for (int j = 0; j < 330; j++) {
    float y = random() * H, x = random() * W;
    float s = .4f + 1.1f * y / H;
    wave(x, y, random() * 6.3f - 1.2f, s, .24f + random() * .85f, 4);
  }
  if (shot == 10) {
    for (int j = 0; j < 14; j++)
      wave(953.f + random() * 88, 615 + random() * 40, .034f + random() * .08f,
           1.9f, 2.6, 8);
  }
  for (int i = 0; i < N; i++) {
    float x = i % W, y = i / W;
    Pixel &p = plate[i];
    auto *q = base.data() + 3 * i;
    float r = q[0], g = q[1], b = q[2];
    p.light = max(0.f, shot == 9 ? r - max(g, b) : g - max(r, .79f * b));
    // F2 carries a warm reflection. Dissolve it with the ripples, without a signal change.
    if (shot == 22)
      p.light = 0;
    p.light *= smooth(590, 940, x) * (1 - smooth(1280, 1650, x));
    p.b[0] = r - (shot == 9 ? p.light : 0);
    p.b[1] = g - (shot == 10 ? p.light : 0);
    p.b[2] = b - (shot == 10 ? .36f * p.light : 0);
    p.focus = .12f + .88f * gauss((y - 462) / 292);
    p.water = p.focus;
    if (shot == 10)
      p.water *= max(smooth(974, 1040, x), smooth(610, 666, y));
  }
  vector<float> slope(N), glint(N);
  for (int frame = 0; frame < length; frame++) {
    float time = frame / 24.f;
    float red = shot == 9 ? 1 - smooth(3.20f, 3.29f, time) : 0;
    float green = shot == 10 ? 1 : smooth(3.34f, 3.45f, time);
    float fade = shot == 22 ? smooth(.35f, 2.93f, time) : 0;
    fill(slope.begin(), slope.end(), 0);
    fill(glint.begin(), glint.end(), 0);
    for (auto d : drops) {
      float age = time - d.t;
      if (age < 0 || age > 1.03f)
        continue;
      float ratio = .15f + d.y * .00027f;
      float spread = 13 + age * 25;
      float radius = 215 * age;
      float extent = (radius + spread * 1.54f) * d.s;
      float amp = d.p * expf(-age * 3.25f);
      for (int y = max(0, (int)(d.y - extent * ratio));
           y < min(H, (int)(d.y + extent * ratio + 1)); y++) {
        float dy = (y - d.y) / ratio / d.s;
        for (int x = max(0, (int)(d.x - extent));
             x < min(W, (int)(d.x + extent + 1)); x++) {
          float dx = (x - d.x) / d.s, r = sqrtf(dx * dx + dy * dy);
          float q = (r - radius) / spread;
          if (abs(q) > 1.5f)
            continue;
          float w = amp * gauss(q * 1.35f) * cosf(q * 9.5f);
          slope[y * W + x] += w * (dy - .26f * dx) / (1 + r);
        }
      }
    }
    for (auto a : spray) {
      float dt = time - a.t;
      if (dt < 0 || dt > a.life)
        continue;
      for (int k = 0; k < 6; k++) {
        float t = dt - k * .002f;
        if (t < 0)
          continue;
        float x = a.x + a.vx * t, y = a.y - a.vy * t * (1 - t / a.life);
        for (int j = max(0, (int)y - 4); j < min(H, (int)y + 5); j++)
          for (int i = max(0, (int)x - 4); i < min(W, (int)x + 5); i++)
            glint[j * W + i] += a.brightness * .17f * gauss((i - x) / a.w) *
                                gauss((j - y) / a.w);
      }
    }
    for (int j = 0; j < 750; j++) {
      float x = random() * W, y = random() * H;
      float len = (32 + random() * 96),
            peak = (.4f + random() * random() * 18.f);
      for (int k = max(0, (int)(y - len)); k < min(H, (int)y); k++) {
        float a = (y - k) / len;
        float u = x + len * a * .03f;
        for (int l = max(0, (int)u - 1); l <= min(W - 1, (int)u + 1); l++)
          glint[k * W + l] += peak * min(1.f, min(a, 1 - a) * 7) *
                              max(0.f, 1 - abs(l - u) * .76f);
      }
    }
    for (int i = 0; i < N; i++) {
      Pixel &p = plate[i];
      float w = clamp(slope[i] * p.water, -1.3f, 1.3f);
      float light = p.light * (1 + clamp(w * 1.8f, -.84f, .4f));
      float sky =
          w * 28 + max(0.f, w - .15f) * 66 + glint[i] * (.47f + .53f * p.focus);
      const float rgb[3] = {red, green * .99f,
                            green * (shot == 9 ? .48f : .36f)};
      for (int c = 0; c < 3; c++) {
        float v =
            p.b[c] * (1 + w * .33f) + light * rgb[c] + sky * (.82f + .09f * c);
        if (shot == 22) {
          float gold = max(0.f, p.b[0] - p.b[2]);
          float scatter = clamp(fade * (.90f + .45f * w), 0.f, 1.f);
          v -= gold * scatter * (c == 0 ? 1.f : c == 1 ? .57f : 0.f);
        }
        result[3 * i + c] = clamp(v + .5f, 0.f, 255.f);
      }
    }
    if (fwrite(result.data(), 1, 3 * N, stdout) != 3 * N)
      return 3;
  }
}
