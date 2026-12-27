# 02 · 材质系统（定义表 + 编译期注入）

> **何时读我**：要新增材质、调整金属度/粗糙度，或者"金属和布料看着一样"时。

<!-- slice: overview -->
## 定位

材质 = 一张定义表 + 一个构建器。表里写"用哪套贴图、什么颜色、多粗糙多金属"，构建器负责把贴图绑到标准 PBR 材质上，再按需注入少量自定义片段。

<!-- slice: pipeline -->
## 流水线

```
材质定义（set / tint / color / rough / metal / wet / macro / normalScale）
  → 构建器：取贴图（01）→ new StandardMaterial
      map=albedo, normalMap=法线, roughnessMap/metalnessMap/aoMap=同一张 ORM
  → onBeforeCompile 注入（湿滑 / 宏观污渍 / 三平面 / 裁切）
  → 缓存（按材质名）→ 交给几何（03）
```

<!-- slice: implementation -->
## 关键实现

### 1. 一张 ORM 供三个槽位

```js
new MeshStandardMaterial({
  map: albedo,
  normalMap: normal,
  roughnessMap: orm,   // 读 G
  metalnessMap: orm,   // 读 B
  aoMap: orm,          // 读 R
  color: tint,
  roughness: baseRough,
  metalness: baseMetal,
});
```

`color` 与贴图是相乘关系：贴图给结构，颜色给色调。**同一套贴图配不同 tint 就能出一批不同材质**，这是控制贴图数量的主要手段。

### 2. PBR 数值必须符合物理直觉

| 材质类型 | metalness | roughness |
| --- | --- | --- |
| 抛光金属 | 1.0 | 0.1–0.3 |
| 镀锌 / 拉丝金属 | 0.8–1.0 | 0.3–0.6 |
| 漆面金属 | 0.0–0.2 | 0.3–0.5 |
| 石材 / 混凝土 | 0 | 0.7–0.95 |
| 木材 | 0 | 0.6–0.9 |
| 织物 / 帆布 | 0 | 0.85–1.0 |
| 橡胶 | 0 | 0.8–0.95 |
| 玻璃 | 0 | 0.02–0.1 |

填错的典型症状：金属填 0 → 看起来像塑料；布料填 0.8 → 看起来像金属。**"材质区分不开"十有八九是这张表填错，而不是贴图问题。**

### 3. 编译期注入

需要"同一套材质在不同状态下表现不同"（湿滑、脏污、裁切）时，用 `onBeforeCompile` 在标准着色器里插几行：

```js
mat.onBeforeCompile = (shader) => {
  shader.uniforms.uWet = { value: 0 };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uWet;')
    .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.35 * uWet;')
    .replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, uWet);');
};
mat.customProgramCacheKey = () => 'dl|' + name;   // 必须给，否则不同材质会共用同一份编译结果
```

三条纪律：

- 注入点用 `#include <xxx>` 锚定，不要按行号改字符串（three 版本一换就断）。
- 每个注入都要 `customProgramCacheKey`，否则程序缓存会串。
- 注入只做"形状固定、参数可变"的事；需要完全不同着色逻辑的，另写材质。

### 4. 计算着色器变体数量

每个不同的 shader 组合 = 一次编译 = 启动时几百毫秒。变体来源：`defines` 组合 × 注入开关。控制方法：

- 用 uniform 而不是 define 表达连续量（wet 0–1），减少变体；
- 只有"结构不同"（有/无三平面）才用 define；
- 启动时统计 `renderer.info.programs.length`，突增就是变体失控。

<!-- slice: pitfalls -->
## 常见坑

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| 金属全黑 | 没有环境贴图，纯金属没有漫反射可反射 | 先烘 PMREM 环境（09），或临时降 metalness |
| 材质看着一样 | metalness/roughness 填反或全填 0.5 | 对照 §2 的表逐个核 |
| 改了材质没生效 | 程序缓存键没变 | 给 `customProgramCacheKey` 加上区分字段 |
| 启动变慢 | 变体暴涨 | 数 `programs.length`，合并 define 组合 |

<!-- slice: acceptance -->
## 验收判据

1. 材质球阵列截图：金属有锐利高光带，布料是均匀漫反射，两者一眼能分。
2. `mats.stats()` 能报出：材质数、贴图集数、显存 MB、生成耗时。
3. 同一材质在 3 个不同光照位置截图，高光位置随光源变化（说明不是纯贴图假高光）。
