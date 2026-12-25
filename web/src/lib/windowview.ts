/* «Вид из окна» и технические данные помещения (этап 16): общие модули прототипа ZHK3D.windowView и ZHK3D.tech. */
import type { PerspectiveCamera } from 'three';
import type { Building, Unit } from '../api/client';
import './interior';
import './market';
import '@shared/windowview.js';

export interface WindowItem { room: string; title: string; side: string; az: number; pos: [number, number, number]; n: [number, number] }
export interface WindowViewHandle { list: WindowItem[]; state: { i: number; yaw: number; pitch: number; fov: number }; element: HTMLElement; set(i: number): void; close(): void }
interface Api {
  windows(u: Unit, b: Building, geo: unknown, baseY: number, buildings: Building[]): WindowItem[];
  open(o: { unit: Unit; building: Building; buildings: Building[]; geo: unknown; label: string; camera: PerspectiveCamera; baseY: number; invalidate?: () => void; onClose?: () => void }): WindowViewHandle | null;
  current(): WindowViewHandle | null;
}
export const windowView = (): Api => (globalThis as unknown as { ZHK3D: { windowView: Api } }).ZHK3D.windowView;
