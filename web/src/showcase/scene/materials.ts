/* Материалы сцены: стены с PBR-текстурами, обрамление, стекло, окна-ячейки с индивидуальным свечением. */
import * as THREE from 'three';
import { MATERIALS, type MaterialKey } from '../../lib/layout';
import { applyPhoto, TILE_M, wallTextures } from '../../lib/textures';

export function wallMaterial(key: MaterialKey, color: number | null | undefined): THREE.MeshStandardMaterial {
  const m = MATERIALS[key] ?? MATERIALS.glass;
  const tex = wallTextures(key);
  const mat = new THREE.MeshStandardMaterial({
    color: color ?? m.core,
    roughness: m.rough,
    metalness: m.metal,
    map: tex.map,
    bumpMap: tex.bump,
    bumpScale: key === 'glass' ? 0.4 : key === 'acp' ? 0.6 : key === 'granite' ? 0.3 : key === 'plaster' ? 2.2 : 1.6,
    envMapIntensity: key === 'glass' ? 1.4 : key === 'acp' ? 1.1 : key === 'granite' ? 0.9 : 0.55,
  });
  // фото-текстура (CC0) умножается на оттенок lerp(белый, цвет, 0.4); до загрузки и при ?tex=0 — процедурная
  const photo = PHOTO_OF[key];
  return photo ? applyPhoto(mat, photo, { uvMeters: TILE_M, tint: 0.4 }) : mat;
}

const PHOTO_OF: Partial<Record<MaterialKey, string>> = { brick: 'brick-red', clinker: 'brick-dark', stone: 'stone-masonry', concrete: 'concrete-smooth' };

export function trimMaterial(key: MaterialKey): THREE.MeshStandardMaterial {
  const m = MATERIALS[key] ?? MATERIALS.glass;
  return new THREE.MeshStandardMaterial({ color: m.trim, roughness: 0.55, metalness: m.metal + 0.1, envMapIntensity: 0.6 });
}

export function glassMaterial(key: MaterialKey, opacity = 0.5): THREE.MeshStandardMaterial {
  const m = MATERIALS[key] ?? MATERIALS.glass;
  return new THREE.MeshStandardMaterial({ color: m.glass, transparent: true, opacity, roughness: 0.08, metalness: 0.3, envMapIntensity: 1.3, depthWrite: false });
}

/** Окна-ячейки: цвет — instanceColor, свечение — атрибут aEmit (rgb уже умножен на силу). */
export function windowMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.45, envMapIntensity: 1.5 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aEmit;\nvarying vec3 vEmit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmit = aEmit;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEmit;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmit;');
  };
  m.customProgramCacheKey = () => 'zhk-window';
  return m;
}

/** Атрибут свечения для InstancedMesh окон. */
export function emitAttribute(count: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
}

/** Облицовка первого этажа и цоколя (контракт 1.6): groundMaterial; null или совпадает с материалом корпуса — старый вид (цвет фасада с обрамлением, камень). */
export function groundCladding(b: { material: MaterialKey; groundMaterial?: MaterialKey | null; color?: number | null }, tint?: THREE.Color): THREE.MeshStandardMaterial {
  const gm = b.groundMaterial;
  if (!gm || gm === b.material) {
    const m = MATERIALS[b.material] ?? MATERIALS.glass;
    const col = new THREE.Color(b.color ?? m.core).lerp(new THREE.Color(m.trim), 0.5);
    return applyPhoto(new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }), 'stone-masonry', { uvMeters: TILE_M, tint: 0.4 });
  }
  void tint;
  // собственный цвет материала облицовки: клинкер темнее камня, гранит — тёмно-серый
  return wallMaterial(gm, MATERIALS[gm].core);
}
