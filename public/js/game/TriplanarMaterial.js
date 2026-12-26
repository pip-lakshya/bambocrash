/**
 * Triplanar texture mapping patch for Three.js MeshStandardMaterial.
 * Projects grainy rock & bamboo textures from X, Y, and Z world axes
 * blended by world-space normal so cliffs, eroded ridges, and tall stalks
 * never stretch or smear UVs.
 */
export function applyTriplanarMapping(material, options = {}) {
    const scale = options.scale ?? 0.075;
    const sharpness = options.sharpness ?? 4.0;

    material.customProgramCacheKey = () => `triplanar_${scale}_${sharpness}`;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTriScale = { value: scale };
        shader.uniforms.uTriSharp = { value: sharpness };

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `
                #include <common>
                varying vec3 vTriWorldPos;
                varying vec3 vTriWorldNormal;
                `
            )
            .replace(
                '#include <worldpos_vertex>',
                /* glsl */ `
                #include <worldpos_vertex>
                vTriWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
                vTriWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
                `
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                /* glsl */ `
                #include <common>
                uniform float uTriScale;
                uniform float uTriSharp;
                varying vec3 vTriWorldPos;
                varying vec3 vTriWorldNormal;

                vec4 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wn, float sc, float sharp) {
                    vec3 blend = pow(max(abs(wn), vec3(0.0001)), vec3(sharp));
                    blend /= (blend.x + blend.y + blend.z);
                    vec4 tx = texture2D(tex, wp.zy * sc);
                    vec4 ty = texture2D(tex, wp.xz * sc);
                    vec4 tz = texture2D(tex, wp.xy * sc);
                    return tx * blend.x + ty * blend.y + tz * blend.z;
                }
                `
            )
            .replace(
                '#include <map_fragment>',
                /* glsl */ `
                #ifdef USE_MAP
                    vec4 sampledDiffuseColor = sampleTriplanar(map, vTriWorldPos, vTriWorldNormal, uTriScale, uTriSharp);
                    diffuseColor *= sampledDiffuseColor;
                #endif
                `
            );
    };

    material.needsUpdate = true;
    return material;
}
