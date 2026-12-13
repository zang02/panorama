/* Справочники статусов и категорий объектов (общие для витрины и админки). Цвета — как токены status-* в styles.css. */
import type { Unit } from '../api/client';

export type UnitStatus = Unit['status'];
export type UnitCategory = Unit['category'];

export const STATUS: Record<UnitStatus, { label: string; plural: string; color: string; hex: number }> = {
  free: { label: 'Свободно', plural: 'Свободные', color: '#10b981', hex: 0x10b981 },
  reserved: { label: 'Бронь', plural: 'Бронь', color: '#f59e0b', hex: 0xf59e0b },
  sold: { label: 'Продано', plural: 'Проданные', color: '#64748b', hex: 0x64748b },
};

export const STATUS_ORDER: UnitStatus[] = ['free', 'reserved', 'sold'];

export const CATEGORY: Record<UnitCategory, { label: string; plural: string }> = {
  apartment: { label: 'Квартира', plural: 'Квартиры' },
  commercial: { label: 'Коммерция', plural: 'Коммерция' },
  parking: { label: 'Паркинг', plural: 'Паркинг' },
  storage: { label: 'Кладовая', plural: 'Кладовые' },
};

export const CATEGORY_ORDER: UnitCategory[] = ['apartment', 'commercial', 'parking', 'storage'];

/** Подсветка выбранного объекта (indigo из темы). */
export const SELECT_COLOR = '#818cf8';
