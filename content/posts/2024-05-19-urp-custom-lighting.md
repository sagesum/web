---
title: URP 下手写光照模型，主光方向为什么不起作用
date: 2024-05-19 20:05
published: false
tags: unity, render
---

把自定义水面 Shader 从内置管线迁到 URP 后，颜色和法线扰动都正常。把 Directional Light 转了一整圈，高光却还停在原处。

第一反应是法线算错了，或者是参数没传进来。查了一圈都不是。问题在于一个几乎所有老教程都在用的变量：`_WorldSpaceLightPos0`。

## 那个变量在 URP 里已经不可靠了

内置管线里取主光方向，标准写法是：

```hlsl
float3 lightDir = normalize(_WorldSpaceLightPos0.xyz);
```

旧变量在 URP 里仍能通过编译，也能在编辑器里运行，但读到的值可能已经和内置管线里不同。

`_WorldSpaceLightPos0` 的含义是"0 号灯的位置或方向"，具体是哪一个取决于灯的类型。方向光的 `w` 分量为 0，此时 `xyz` 是方向；点光源、聚光灯的 `w` 为 1，此时 `xyz` 是位置。老代码默认主光是方向光，所以直接取 `xyz` 用，一直没出过问题。

但 URP 里"主光"这个概念由 `UniversalRenderPipelineAsset` 管理，主光的判定跟渲染管线设置、光源的 `Render Mode`、甚至多相机场景下的 light 顺序都有关系。一旦主光不是你以为的那盏方向光，`_WorldSpaceLightPos0` 给的可能是某个点光源的位置，拿它当方向用，高光自然就不动了。

## URP 给了一个统一入口

`Lighting.hlsl` 里封装好了取光的方法：

```hlsl
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

Light mainLight = GetMainLight();
float3 lightDir = mainLight.direction;    // 已经归一化的世界空间方向
float3 lightColor = mainLight.color;      // 已乘强度
float shadowAtten = mainLight.shadowAttenuation;
```

`GetMainLight()` 不带参数时用的是当前片元的阴影坐标；需要在顶点着色器里算或者手动指定时，可以用那个带 `ShadowCoord` 参数的重载。返回结构里有四个字段：

| 字段 | 含义 | 空间 |
| --- | --- | --- |
| `direction` | 光照方向（从光源指向物体） | 世界空间 |
| `color` | 颜色 × 强度 | 线性空间 |
| `distanceAttenuation` | 距离衰减 | 标量 |
| `shadowAttenuation` | 阴影衰减 | 标量 |

换成 `GetMainLight()` 之后，高光就跟着太阳转了。这里读到的是渲染管线每帧填好的 `mainLight`，不用在 Shader 里根据场景里的灯再判断一次主光。

## 接下来是空间不匹配

换完之后出现第二个问题：模型一旋转，高光位置就飞了。

原因是两个向量不在同一个空间里。`GetMainLight().direction` 给的是**世界空间**方向，而顶点着色器里顺手算出来的法线往往是**对象空间**的——`v.normal` 直接来自网格数据，没有经过任何变换。

```hlsl
// 错误写法：世界空间的光照方向 点乘 对象空间的法线
float ndotl = dot(normalize(v.normal), lightDir);
```

这两个向量做点乘，结果没有物理意义。模型不转的时候碰巧对（对象空间等于世界空间），一旋转就全乱。

正确做法是在顶点着色器里把法线转到世界空间：

```hlsl
struct Attributes
{
    float4 positionOS : POSITION;
    float3 normalOS   : NORMAL;
};

struct Varyings
{
    float4 positionCS : SV_POSITION;
    float3 normalWS   : TEXCOORD0;
    float3 positionWS : TEXCOORD1;
};

Varyings vert(Attributes IN)
{
    Varyings OUT;
    VertexPositionInputs posInputs = GetVertexPositionInputs(IN.positionOS.xyz);
    OUT.positionCS = posInputs.positionCS;
    OUT.positionWS = posInputs.positionWS;

    // 关键这一行：对象空间法线 → 世界空间法线
    OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
    return OUT;
}
```

`TransformObjectToWorldNormal` 用的是法线矩阵（逆转置），不是普通的模型矩阵。这个区别在有非均匀缩放的物体上非常明显：一个被压扁的球，用普通矩阵变换法线会得到错误的方向，光照看起来像被拉歪了。

光照计算部分：

```hlsl
half4 frag(Varyings IN) : SV_Target
{
    float3 N = normalize(IN.normalWS);
    Light mainLight = GetMainLight();

    float ndotl = saturate(dot(N, mainLight.direction));
    float3 diffuse = mainLight.color * ndotl;

    // Blinn-Phong 高光
    float3 V = normalize(GetWorldSpaceViewDir(IN.positionWS));
    float3 H = normalize(mainLight.direction + V);
    float spec = pow(saturate(dot(N, H)), _Shininess);

    float3 color = _BaseColor.rgb * diffuse + spec * mainLight.color;
    return half4(color, 1);
}
```

注意 `GetWorldSpaceViewDir` 也是 URP 提供的，比手写 `normalize(_WorldSpaceCameraPos - positionWS)` 稳，它内部处理了正交相机的情况——正交相机下视线方向是常量，用减法算会得到完全错误的结果。

## 阴影是第三个坑

内置管线那套 `UNITY_SHADOW_COORDS` / `SHADOW_COORDS` / `TRANSFER_SHADOW` 宏在 URP 里不通用。照抄过来能编译，但阴影坐标算错，表现为阴影整块偏移或者完全不出现。

URP 的写法：

```hlsl
// 顶点阶段：准备阴影坐标
OUT.shadowCoord = TransformWorldToShadowCoord(posInputs.positionWS);

// 片元阶段：取阴影衰减
Light mainLight = GetMainLight(IN.shadowCoord);
float shadow = mainLight.shadowAttenuation;
diffuse *= shadow;
```

`TransformWorldToShadowCoord` 会处理级联阴影的层级选择、阴影贴图的 UV 转换。如果你自己算这套变换，基本上一定会漏掉某个平台的坐标翻转。

还有一个容易漏的点：**阴影衰减要乘在漫反射上，不要乘在环境光上**。乘错地方的表现是"阴影里的物体变成了纯黑"，看起来很假。正确的顺序是先算直接光（含阴影），再加上环境光：

```hlsl
float3 ambient = SampleSH(N);                  // 用球谐采环境光
float3 direct = mainLight.color * ndotl * shadow;
float3 final = _BaseColor.rgb * (direct + ambient);
```

## 附加光要自己循环

URP 默认只把主光放进 `mainLight` 这个 uniform，其他灯要靠循环取：

```hlsl
uint count = GetAdditionalLightsCount();
for (uint i = 0; i < count; i++)
{
    Light light = GetAdditionalLight(i, IN.positionWS);
    float ndotl = saturate(dot(N, light.direction));
    direct += light.color * ndotl * light.distanceAttenuation * light.shadowAttenuation;
}
```

两个代价要清楚：

- 附加光的数量上限由 URP Asset 里 `Additional Lights` 的 `Per Object Limit` 决定，超出的灯根本不会进入这个循环
- 每个附加光都要读一次阴影贴图，移动端上开销明显，这个循环通常要放在 `#ifdef _ADDITIONAL_LIGHTS` 里，按需开启

## 一张对照表

从内置管线迁过来，容易踩的几处：

| 内置管线 | URP | 注意 |
| --- | --- | --- |
| `_WorldSpaceLightPos0` | `GetMainLight().direction` | 前者语义随灯类型变，不要再用 |
| `_LightColor0` | `mainLight.color` | URP 里已乘强度 |
| `UNITY_LIGHT_ATTENUATION` | `shadowAttenuation` × `distanceAttenuation` | 两者是分开的 |
| `UNITY_SHADOW_COORDS` | `TransformWorldToShadowCoord` | 宏不通用 |
| `ShadeSH9(half4(N,1))` | `SampleSH(N)` | 参数形式变了 |
| `_WorldSpaceCameraPos` 手算视线 | `GetWorldSpaceViewDir(posWS)` | 正交相机下必须用后者 |

## 检查清单

- 所有光照方向来自 `GetMainLight()`，代码里不再出现 `_WorldSpaceLightPos0`
- 法线进片元前必须 `TransformObjectToWorldNormal`，别直接传对象空间法线
- 视线方向用 `GetWorldSpaceViewDir`，正交相机才正确
- 阴影坐标用 `TransformWorldToShadowCoord` 在顶点算，片元里用重载传进去
- 阴影只乘直接光，环境光单独加
- 附加光循环记得用 `_ADDITIONAL_LIGHTS` 包起来，移动端能关就关

迁移时，先检查 Shader 还在读哪些内置管线的全局变量。像 `_WorldSpaceLightPos0` 这样的旧变量可能照样编译，却在某些场景里读到错误的值。用 URP 的光照结构体取数据之后，再实际转一下主光，看看高光和阴影有没有跟着变。
